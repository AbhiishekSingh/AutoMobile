"""PBA follow-up ratio: of the follow-ups that fell due, how many did the PBA actually do?

A follow-up "slot" is a date the PBA promised to call the customer again: the next_followup_at set on a follow-up (or on a lead
that has none yet). The slot is DONE when a later follow-up is logged on the same lead; it is DONE ON TIME when that follow-up
was logged on or before the due day. With no later follow-up it is OVERDUE (due day already past) or PENDING (still to come).
Ratio = done / (done + overdue). Pending slots are not counted against the PBA. CRE calls are not the PBA's follow-ups.
"""
from collections import defaultdict
from datetime import date, timedelta

from app.core.database import now_ist
from app.modules.leads.models import Customer, Disposition, Lead, LeadFollowup, OpportunityStatus
from app.modules.owner import service as svc
from app.modules.users.models import AppUser, Branch, Role

ST_DONE, ST_LATE, ST_OVER, ST_PEND = "DONE_ON_TIME", "DONE_LATE", "OVERDUE", "PENDING"


def _slots(db, start, end, branch_id=None, user_id=None):
    s, e = svc._dt(start), svc._dt(end)
    q = db.query(Lead.lead_id).filter(Lead.assigned_user_id.isnot(None))
    if branch_id: q = q.filter(Lead.branch_id == branch_id)
    if user_id: q = q.filter(Lead.assigned_user_id == user_id)
    return slots_for(db, q, s, e)


def slots_for(db, lead_id_query, s, e):
    """Follow-up slots whose due time is in [s, e) for the leads in `lead_id_query` (a query of Lead.lead_id)."""
    today = now_ist().date()
    cre = {u for (u,) in db.query(AppUser.user_id).filter(AppUser.role == Role.CRE).all()}
    q = lead_id_query
    from_fu = {lid for (lid,) in q.join(LeadFollowup, LeadFollowup.lead_id == Lead.lead_id)
               .filter(LeadFollowup.next_followup_at >= s, LeadFollowup.next_followup_at < e).all()}
    from_lead = {lid for (lid,) in q.filter(Lead.next_followup_at >= s, Lead.next_followup_at < e).all()}
    ids = list(from_fu | from_lead)
    if not ids: return []
    leads = {l.lead_id: l for l in db.query(Lead).filter(Lead.lead_id.in_(ids)).all()}
    fus = defaultdict(list)
    for f in db.query(LeadFollowup).filter(LeadFollowup.lead_id.in_(ids)).order_by(LeadFollowup.created_at.asc(), LeadFollowup.id.asc()).all():
        if f.user_id not in cre: fus[f.lead_id].append(f)
    out = []
    for lid in ids:
        lead, fl = leads[lid], fus.get(lid, [])
        slots = [(f.next_followup_at, i) for i, f in enumerate(fl) if f.next_followup_at and s <= f.next_followup_at < e]
        if not fl and lead.next_followup_at and s <= lead.next_followup_at < e:
            slots.append((lead.next_followup_at, -1))
        for due_dt, i in slots:
            due = due_dt.date()
            nxt = fl[i + 1] if i + 1 < len(fl) else None
            if nxt:
                st = ST_DONE if nxt.created_at.date() <= due else ST_LATE
            else:
                st = ST_OVER if due < today else ST_PEND
            out.append({"lead": lead, "pba_id": lead.assigned_user_id, "due": due, "status": st, "done": nxt,
                        "setter": fl[i] if i >= 0 else None})
    return out


def _tally(slots):
    t = {"due": 0, "done": 0, "on_time": 0, "late": 0, "overdue": 0, "pending": 0}
    for x in slots:
        k = x["status"]
        if k == ST_DONE: t["done"] += 1; t["on_time"] += 1
        elif k == ST_LATE: t["done"] += 1; t["late"] += 1
        elif k == ST_OVER: t["overdue"] += 1
        else: t["pending"] += 1
    t["due"] = t["done"] + t["overdue"]
    t["ratio"] = round(100 * t["done"] / t["due"]) if t["due"] else None
    t["on_time_pct"] = round(100 * t["on_time"] / t["due"]) if t["due"] else None
    return t


def ratio(db, period, anchor, branch_id=None):
    start, end, label = svc.window(period, anchor)
    slots = _slots(db, start, end, branch_id)
    by = defaultdict(list)
    for x in slots: by[x["pba_id"]].append(x)
    users = {u.user_id: u for u in db.query(AppUser).filter(AppUser.user_id.in_(list(by) or [-1])).all()}
    bn = {b.branch_id: b.name for b in db.query(Branch).all()}
    rows = []
    for uid, xs in by.items():
        u = users.get(uid)
        if not u or u.role != Role.PBA: continue
        t = _tally(xs)
        if not t["due"] and not t["pending"]: continue
        rows.append({"user_id": uid, "name": u.full_name, "branch": bn.get(u.branch_id), "branch_id": u.branch_id, **t})
    rows.sort(key=lambda r: (r["ratio"] is None, r["ratio"] if r["ratio"] is not None else 0, r["name"]))
    tot = _tally(slots)
    return {"label": label, "average": tot["ratio"], "due": tot["due"], "done": tot["done"], "rows": rows}


def history(db, user_id, period, anchor, status=None, page=1, size=8, branch_id=None):
    start, end, label = svc.window(period, anchor)
    slots = _slots(db, start, end, branch_id, user_id)
    u = db.get(AppUser, user_id)
    tally = _tally(slots)
    # ratio per week (by the day the follow-up was due)
    wk = defaultdict(list)
    for x in slots: wk[x["due"] - timedelta(days=x["due"].weekday())].append(x)
    weeks = []
    for d in sorted(wk)[-8:]:
        t = _tally(wk[d])
        weeks.append({"label": d.strftime("%d %b"), "ratio": t["ratio"], "due": t["due"]})
    counts = {"ALL": len(slots), ST_DONE: tally["on_time"], ST_LATE: tally["late"], ST_OVER: tally["overdue"], ST_PEND: tally["pending"]}
    if status and status != "ALL": slots = [x for x in slots if x["status"] == status]
    slots.sort(key=lambda x: x["due"], reverse=True)
    total = len(slots)
    page = max(1, page); part = slots[(page - 1) * size: page * size]
    opp = {o.id: o.name for o in db.query(OpportunityStatus).all()}
    disp = {d.id: d.name for d in db.query(Disposition).all()}
    cust = {c.customer_id: c for c in db.query(Customer).filter(Customer.customer_id.in_([x["lead"].customer_id for x in part] or [-1])).all()}
    rows = []
    for x in part:
        l, f = x["lead"], x["done"]
        rows.append({"lead_id": l.lead_id, "customer": cust[l.customer_id].full_name if l.customer_id in cust else "",
                     "model": l.model.name if l.model else None, "opportunity": opp.get(l.opportunity_status_id),
                     "due": x["due"].isoformat(), "status": x["status"],
                     "done_at": f.created_at.isoformat() if f else None,
                     "outcome": ((disp.get(f.disposition_id) + " · " if f and f.disposition_id in disp else "") + ((f.remark or "")[:80] if f else "")).strip(" ·") or None,
                     "next": f.next_followup_at.isoformat() if f and f.next_followup_at else None})
    return {"label": label, "user": {"user_id": user_id, "name": u.full_name if u else "", "branch": u.branch.name if u and u.branch else None},
            "summary": tally, "weeks": weeks, "counts": counts, "total": total, "page": page, "size": size, "rows": rows}

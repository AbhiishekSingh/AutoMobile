"""Owner / GM Reports: the layered report page (landing -> topic -> table -> preview).

Everything here READS existing data (stage history, bookings, payments, insurance, RTO, owner approvals) and reuses the
numbers of the Owner report / KPI view (app.modules.owner), so both always agree. Nothing is written.

Colour rule (Good / Average / Low): a figure is green when it reaches 90% of its target, amber from 60%, red below.
The targets below are the first defaults (decided with the client); they are plain constants so they are easy to move into Settings.
"""
from collections import defaultdict
from decimal import Decimal

from sqlalchemy import func

from app.core.database import now_ist
from app.modules.cre_reports import service as cre_svc
from app.modules.documents.models import CustomerDocument
from app.modules.handoffs.models import AtwApproval, InsuranceCase, InvoiceDetail, RtoCase
from app.modules.leads.models import EnquiryStage as S, Lead, LeadFollowup, LeadSource, LostReason, StageHistory
from app.modules.owner import kpi as kpi_svc
from app.modules.owner import service as owner_svc
from app.modules.owner import status as status_svc
from app.modules.owner_flow.models import OwnerStageApproval
from app.modules.payments.models import Booking, Payment
from app.modules.quotations.models import Quotation
from app.modules.users.models import AppUser

TARGET = {"contacted": 90, "testride": 30, "on_time": 90}          # percent
HOP_DAYS = {"insurance": 3, "rto": 5, "delivery": 3}               # days allowed for each hand-over
J_TARGET = {"insurance": 3, "rto": 5, "invoicing": 1, "delivery": 3}   # days a customer should wait at each step
STUCK_DAYS = 7


def tone(value, target):
    if value is None or not target:
        return None
    r = value / target
    return "green" if r >= 0.9 else "amber" if r >= 0.6 else "red"


def _overall(tones):
    t = [x for x in tones if x]
    if not t:
        return None
    return "green" if t.count("green") >= max(1, round(len(t) * 2 / 3)) else "red" if t.count("red") >= 2 else "amber"


def _pct(a, b):
    return round(100 * a / b) if b else None


def _inr(v):
    s = f"{int(round(abs(v))):d}"
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:]); head = head[:-2]
        if head:
            parts.insert(0, head)
        s = ",".join(parts + [tail])
    return "₹" + s


def _branch(q, branch_id):
    return q.filter(Lead.branch_id == branch_id) if branch_id else q


# ---------------------------------------------------------------- hand-over speed per branch
HOPS = (("insurance", "INVOICED", "INSURANCE_DONE"), ("rto", "INSURANCE_DONE", "RTO_DONE"), ("delivery", "RTO_DONE", "DELIVERED"))


def _hops(db, start, end, branch_id):
    stages = {"INVOICED", "INSURANCE_DONE", "RTO_DONE", "DELIVERED"}
    q = db.query(StageHistory.lead_id, StageHistory.to_stage, func.min(StageHistory.changed_at), Lead.branch_id) \
        .join(Lead, Lead.lead_id == StageHistory.lead_id).filter(StageHistory.to_stage.in_(stages))
    q = _branch(q, branch_id)
    t, br = defaultdict(dict), {}
    for lid, stg, at, bid in q.group_by(StageHistory.lead_id, StageHistory.to_stage, Lead.branch_id).all():
        t[lid][stg] = at
        br[lid] = bid
    s, e = owner_svc._dt(start), owner_svc._dt(end)
    out = defaultdict(lambda: {k: [0, 0] for k, _, _ in HOPS})
    for lid, times in t.items():
        for key, a, b in HOPS:
            if a in times and b in times and s <= times[b] < e:
                days = (times[b] - times[a]).total_seconds() / 86400
                o = out[br[lid]][key]
                o[0] += 1
                o[1] += 1 if days <= HOP_DAYS[key] else 0
    return out


# ---------------------------------------------------------------- customers waiting (the delivery journey)
def journey_cards(db, branch_id=None):
    now = now_ist()
    out = []
    for key, label, hint in status_svc.GROUPS:
        leads = status_svc._query(db, key, branch_id).all()
        since = status_svc._since(db, key, leads) if key != "cancelled" else {}
        waits = [(now - v).total_seconds() / 86400 for v in since.values() if v]
        oldest = round(max(waits), 1) if waits else None
        avg = round(sum(waits) / len(waits), 1) if waits else None
        tgt = J_TARGET.get(key)
        if key == "cancelled":
            tn = "grey"
        elif tgt and avg is not None:
            tn = "green" if avg <= tgt else "amber" if avg <= tgt * 1.3 else "red"
        elif oldest is not None:
            tn = "red" if oldest >= STUCK_DAYS else "amber" if oldest >= 3 else "green"
        else:
            tn = "green"
        out.append({"key": key, "label": label, "hint": hint, "count": len(leads), "oldest_days": oldest, "avg_days": avg,
                    "over3": sum(1 for w in waits if w >= 3), "over7": sum(1 for w in waits if w >= STUCK_DAYS),
                    "target_days": tgt, "tone": tn})
    return out


def _reasons(db, step, rows):
    """Why a customer is waiting, worked out from what is still missing on his file."""
    ids = [r["lead_id"] for r in rows]
    if not ids:
        return {}
    ins = {c.lead_id: c for c in db.query(InsuranceCase).filter(InsuranceCase.lead_id.in_(ids)).all()}
    rto = {c.lead_id: c for c in db.query(RtoCase).filter(RtoCase.lead_id.in_(ids)).all()}
    inv = {c.lead_id for c in db.query(InvoiceDetail.lead_id).filter(InvoiceDetail.lead_id.in_(ids)).all()}
    out = {}
    for r in rows:
        lid = r["lead_id"]
        bal = (r.get("total") or 0) - (r.get("paid") or 0)
        balance = f"Balance {_inr(bal)} pending" if r.get("total") and bal > 0 else None
        if step == "payment":
            txt = balance or "Payment pending"
        elif step == "insurance":
            c = ins.get(lid)
            txt = ("Insurance not started" if not c else "Documents not verified" if not c.docs_verified_at
                   else "Policy not uploaded" if not c.pdf_stored_path else "Insurance in progress")
        elif step == "rto":
            c = rto.get(lid)
            txt = "RTO not started" if (not c or c.status == "PENDING") else "In process at the RTO office"
        elif step == "invoicing":
            txt = "Invoice not made yet" if lid not in inv else "Invoice entered"
        elif step == "delivery":
            txt = balance or "Ready for handover"
        else:
            txt = ("Cancelled at " + r["cancelled_from"]) if r.get("cancelled_from") else "Cancelled"
        out[lid] = txt
    return out


def _group(rows, key):
    g = defaultdict(list)
    for r in rows:
        g[r.get(key) or "—"].append(r)
    return sorted(({"name": k, "count": len(v), "over7": sum(1 for r in v if (r["days"] or 0) >= STUCK_DAYS),
                    "avg_days": round(sum(r["days"] or 0 for r in v) / len(v), 1), "oldest_days": max((r["days"] or 0) for r in v)}
                   for k, v in g.items()), key=lambda x: (-x["count"], x["name"]))


def journey(db, branch_id=None, step=None, pba_id=None, q=None, limit=500):
    res = {"cards": journey_cards(db, branch_id), "step": step, "rows": None, "groups": None, "total": 0}
    if not step:
        return res
    if step not in [g[0] for g in status_svc.GROUPS]:
        raise ValueError("Unknown step")
    now = now_ist()
    data = status_svc._list(db, step, branch_id, limit, now)
    ids = [r["lead_id"] for r in data["rows"]] or [0]
    assigned = dict(db.query(Lead.lead_id, Lead.assigned_user_id).filter(Lead.lead_id.in_(ids)).all())
    reasons = _reasons(db, step, data["rows"])
    rows = []
    for r in data["rows"]:
        days = round(r["waiting_hours"] / 24, 1) if r.get("waiting_hours") is not None else None
        rows.append({"lead_id": r["lead_id"], "enquiry_no": r["enquiry_no"], "customer": r["customer"], "mobile": r["mobile"], "model": r["model"],
                     "branch": r["branch"], "pba": r["pba"], "pba_id": assigned.get(r["lead_id"]), "days": days,
                     "tone": None if days is None else "red" if days >= STUCK_DAYS else "amber" if days >= 3 else "blue",
                     "reason": reasons.get(r["lead_id"]), "paid": r["paid"], "total": r["total"]})
    if pba_id:
        rows = [r for r in rows if r["pba_id"] == pba_id]
    if q:
        k = q.strip().lower()
        rows = [r for r in rows if k in (r["customer"] or "").lower() or k in (r["mobile"] or "") or k in (r["enquiry_no"] or "").lower()]
    res.update({"rows": rows, "total": len(rows), "label": data["label"],
                "groups": {"pba": _group(rows, "pba"), "branch": _group(rows, "branch"), "model": _group(rows, "model")},
                "pba_options": sorted({(r["pba_id"], r["pba"]) for r in rows if r["pba_id"]}, key=lambda x: x[1] or "")})
    res["pba_options"] = [{"id": a, "name": b} for a, b in res["pba_options"]]
    return res


# ---------------------------------------------------------------- leads and sales (the funnel, walk-ins, lost leads, response time)
def _lead_rows(db, leads):
    ids = list({l.assigned_user_id for l in leads if l.assigned_user_id}) or [0]
    names = {u.user_id: u.full_name for u in db.query(AppUser).filter(AppUser.user_id.in_(ids)).all()}
    return [{"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "mobile": l.customer.phone,
             "model": l.model.name if l.model else None, "branch": l.branch.name if l.branch else None, "pba": names.get(l.assigned_user_id),
             "enquiry_at": l.enquiry_at, "stage": getattr(l.enquiry_stage, "value", l.enquiry_stage),
             "lost_reason": l.lost_reason.name if l.lost_reason else None} for l in leads]


def funnel_page(db, period, anchor, branch_id=None, step=None, limit=500):
    start, end, label = owner_svc.window(period, anchor)
    fun = kpi_svc.funnel(db, start, end, branch_id)
    base = [Lead.enquiry_at >= owner_svc._dt(start), Lead.enquiry_at < owner_svc._dt(end)]
    if branch_id:
        base.append(Lead.branch_id == branch_id)
    walk = db.query(func.count(Lead.lead_id)).filter(*base, Lead.source == LeadSource.WALKIN).scalar() or 0
    lost = db.query(func.count(Lead.lead_id)).filter(*base, Lead.lost_reason_id.isnot(None)).scalar() or 0
    cards = [{"key": s["key"], "label": s["label"], "count": s["count"], "pct": s["pct_of_enquiries"]} for s in fun["steps"]]
    cards += [{"key": "walkin", "label": "Walk-ins", "count": walk, "pct": _pct(walk, cards[0]["count"])},
              {"key": "lost", "label": "Lost leads", "count": lost, "pct": _pct(lost, cards[0]["count"])}]
    reasons = db.query(LostReason.name, func.count(Lead.lead_id)).join(Lead, Lead.lost_reason_id == LostReason.id).filter(*base) \
        .group_by(LostReason.name).order_by(func.count(Lead.lead_id).desc()).all()
    hours = [(fc - en).total_seconds() / 3600 for en, fc in db.query(Lead.enquiry_at, Lead.first_contact_at).filter(*base, Lead.first_contact_at.isnot(None)).all()
             if en and fc and fc >= en]
    buckets = [("Under 1 hour", sum(1 for h in hours if h < 1)), ("1 to 3 hours", sum(1 for h in hours if 1 <= h < 3)),
               ("3 to 6 hours", sum(1 for h in hours if 3 <= h < 6)), ("Over 6 hours", sum(1 for h in hours if h >= 6))]
    res = {"period": period, "label": label, "step": step, "cards": cards, "lost_reasons": [{"name": n, "count": c} for n, c in reasons],
           "response": {"average_hours": round(sum(hours) / len(hours), 1) if hours else None, "within_3h_pct": _pct(sum(1 for h in hours if h < 3), len(hours)),
                        "buckets": [{"label": a, "count": b} for a, b in buckets]},
           "branches": fun["branches"], "rows": None, "total": 0}
    if step:
        if step in ("walkin", "lost"):
            f = list(base) + [Lead.source == LeadSource.WALKIN if step == "walkin" else Lead.lost_reason_id.isnot(None)]
            q = db.query(Lead).filter(*f)
            res["total"] = q.count()
            res["rows"] = _lead_rows(db, q.order_by(Lead.enquiry_at.desc()).limit(limit).all())
        else:
            d = kpi_svc.customers(db, period, anchor, branch_id, step, False, limit)
            res["total"], res["rows"] = d["total"], [{**r, "lost_reason": None} for r in d["rows"]]
    return res


# ---------------------------------------------------------------- people
def _stuck_by_pba(db, branch_id):
    now, out = now_ist(), defaultdict(int)
    for key, _, _ in status_svc.GROUPS:
        if key in ("cancelled", "payment"):
            continue
        leads = status_svc._query(db, key, branch_id).all()
        since = status_svc._since(db, key, leads)
        for l in leads:
            v = since.get(l.lead_id)
            if v and (now - v).total_seconds() / 86400 >= STUCK_DAYS:
                out[l.assigned_user_id] += 1
    return out


_ORD = {"red": 0, "amber": 1, None: 2, "green": 3}


def people(db, kind, period, anchor, branch_id=None):
    start, end, label = owner_svc.window(period, anchor)
    d = owner_svc.dashboard(db, period, anchor, branch_id)
    stuck = _stuck_by_pba(db, branch_id)
    pba = []
    for r in d["pba"]:
        tn = tone(r["achievement_pct"], 100)
        pba.append({**r, "id": r["user_id"], "tone": tn, "stuck": stuck.get(r["user_id"], 0)})
    pba.sort(key=lambda r: (_ORD[r["tone"]], r["achievement_pct"] if r["achievement_pct"] is not None else 999, r["name"]))
    cre = []
    rep = cre_svc.report(db, start, end - __import__("datetime").timedelta(days=1), cre_id=None, branch_id=branch_id,
                         f={"source": None, "opportunity_status_id": None, "disposition_id": None})
    for r in rep["rows"]:
        cp = _pct(r.get("contacted", 0), r.get("total", 0))
        cre.append({**r, "id": r.get("cre_id"), "branches": ", ".join(r.get("branches") or []), "contacted_pct": cp,
                    "tone": tone(cp, TARGET["contacted"])})
    cre.sort(key=lambda r: (_ORD[r["tone"]], r["contacted_pct"] if r["contacted_pct"] is not None else 999, r["name"]))
    head = {c["key"]: c["current"] for c in d["headline"]}
    tgt = d["target_total"]
    ach = _pct(head.get("bookings", 0), tgt) if tgt else None
    fp = funnel_page(db, period, anchor, branch_id)
    jc = {c["key"]: c for c in journey_cards(db, branch_id)}
    stuck_total = sum(c["over7"] for k, c in jc.items() if k not in ("cancelled", "payment"))
    diff = sum(1 for i in d["stock"]["items"] if i.get("count_diff"))
    gm = [
        {"label": "Booking target achieved", "now": None if ach is None else f"{ach}%", "target": "90%", "tone": tone(ach, 90), "note": f"{head.get('bookings', 0)} of {tgt} bookings" if tgt else "No target set"},
        {"label": "Leads called within 3 hours", "now": None if fp["response"]["within_3h_pct"] is None else f"{fp['response']['within_3h_pct']}%", "target": "90%",
         "tone": tone(fp["response"]["within_3h_pct"], 90), "note": "Follow-up SLA (3 hour rule)"},
        {"label": "Customers stuck over 7 days", "now": str(stuck_total), "target": "under 5", "tone": "green" if stuck_total < 5 else "amber" if stuck_total < 10 else "red", "note": "Insurance, RTO, invoice and delivery"},
        {"label": "Customers waiting for delivery", "now": str(jc["delivery"]["count"]), "target": "under 8", "tone": "green" if jc["delivery"]["count"] < 8 else "amber", "note": f"Oldest {jc['delivery']['oldest_days'] or 0} days"},
        {"label": "Cancelled bookings", "now": str(d["accounting"]["cancelled"]), "target": "under 4", "tone": "green" if d["accounting"]["cancelled"] < 4 else "amber", "note": f"{_inr(d['accounting']['cancelled_amount'])} involved"},
        {"label": "Stock count differences", "now": str(diff), "target": "0", "tone": "green" if diff == 0 else "amber", "note": "Items whose counted stock does not match"},
    ]
    need = lambda rows: sum(1 for r in rows if r["tone"] in ("red",))
    return {"period": period, "label": label, "kind": kind, "pba": pba, "cre": cre, "gm": gm,
            "cards": {"pba": {"count": len(pba), "need": need(pba), "weakest": pba[0]["name"] if pba and pba[0]["tone"] == "red" else None},
                      "cre": {"count": len(cre), "need": need(cre), "weakest": cre[0]["name"] if cre and cre[0]["tone"] == "red" else None},
                      "gm": {"tone": _overall([g["tone"] for g in gm]), "target_pct": ach, "sla_pct": fp["response"]["within_3h_pct"]},
                      "lost": next((c["count"] for c in fp["cards"] if c["key"] == "lost"), 0)}}


# ---------------------------------------------------------------- landing
def landing(db, period, anchor, branch_id=None):
    start, end, label = owner_svc.window(period, anchor)
    d = owner_svc.dashboard(db, period, anchor, branch_id)
    fun = kpi_svc.funnel(db, start, end, branch_id)
    steps = {s["key"]: s for s in fun["steps"]}
    byb = {r["branch_id"]: r for r in fun["branches"]}
    hops = _hops(db, start, end, branch_id)
    board = []
    for b in d["branches"]:
        f, h = byb.get(b["branch_id"], {}), hops.get(b["branch_id"], {})
        enq = f.get("enquiry", 0)

        def cell(v, target, detail):
            return {"value": v, "tone": tone(v, target), "detail": detail}

        def hop(key):
            n, ok = h.get(key, [0, 0])
            return cell(_pct(ok, n), TARGET["on_time"], f"{ok} of {n} on time")
        cells = {"contacted": cell(_pct(f.get("followup", 0), enq), TARGET["contacted"], f"{f.get('followup', 0)} of {enq} leads"),
                 "testride": cell(_pct(f.get("testride", 0), enq), TARGET["testride"], f"{f.get('testride', 0)} of {enq} leads"),
                 "bookings": {"value": b["bookings"], "tone": tone(b["achievement_pct"], 100),
                              "detail": f"target {b['target']}" if b["target"] else "no target set"},
                 "insurance": hop("insurance"), "rto": hop("rto"), "delivery": hop("delivery")}
        overall = _overall([c["tone"] for c in cells.values()])        # (the cancelled box below is not part of "overall")
        nc = b.get("cancelled") or 0
        cells["cancelled"] = {"value": nc, "tone": "red" if nc >= 2 else "amber" if nc == 1 else None,
                              "detail": (f"{nc} cancelled · {_inr(b.get('cancelled_amount') or 0)} paid" if nc else "none cancelled")}
        board.append({"branch_id": b["branch_id"], "name": b["name"], "cells": cells, "overall": overall})
    head = {c["key"]: c for c in d["headline"]}
    tgt = d["target_total"]
    bookings = head["bookings"]["current"]
    ach = _pct(bookings, tgt) if tgt else None
    walk = db.query(func.count(Lead.lead_id)).filter(Lead.enquiry_at >= owner_svc._dt(start), Lead.enquiry_at < owner_svc._dt(end),
                                                     Lead.source == LeadSource.WALKIN, *([Lead.branch_id == branch_id] if branch_id else [])).scalar() or 0
    tr = steps["testride"]["pct_of_enquiries"]
    jc = journey_cards(db, branch_id)
    live = [c for c in jc if c["key"] not in ("cancelled",)]
    over3 = sum(c["over3"] for c in live)
    over7 = sum(c["over7"] for c in live)
    slow = max((c for c in live if c["target_days"] and c["avg_days"]), key=lambda c: c["avg_days"] / c["target_days"], default=None)
    pbas_low = sum(1 for r in d["pba"] if r["achievement_pct"] is not None and r["achievement_pct"] < 60)
    acct = d["accounting"]
    ratio = _pct(acct["outstanding"], acct["booked_value"]) if acct["booked_value"] else None
    from app.modules.vstock.models import StockUnit
    veh = db.query(func.count(StockUnit.id)).filter(StockUnit.status == "IN_STOCK").scalar() or 0
    cards = {
        "sales": {"bookings": bookings, "target": tgt, "pct": ach, "leads": head["leads"]["current"], "walkins": walk, "tone": tone(ach, 100)},
        "testrides": {"pct": tr, "rides": steps["testride"]["count"], "target": TARGET["testride"], "tone": tone(tr, TARGET["testride"])},
        "delivery": {"over3": over3, "over7": over7, "slowest": slow["label"] if slow else None,
                     "tone": "red" if over7 >= 5 else "amber" if over3 else "green"},
        "people": {"need": pbas_low, "tone": None if not any(r["target"] for r in d["pba"]) else "red" if pbas_low >= 2 else "amber" if pbas_low else "green"},
        "money": {"outstanding": acct["outstanding"], "collected": acct["collection"], "tone": None if ratio is None else "green" if ratio <= 10 else "amber" if ratio <= 25 else "red"},
        "cancel": {"count": sum(r.get("cancelled") or 0 for r in d["branches"]), "amount": sum(r.get("cancelled_amount") or 0 for r in d["branches"]),
                   "pct": _pct(sum(r.get("cancelled") or 0 for r in d["branches"]), bookings) if bookings else None,
                   "tone": (lambda n: "green" if not n else "amber" if n == 1 else "red")(sum(r.get("cancelled") or 0 for r in d["branches"]))},
        "stock": {"vehicles": veh, "out_of_stock": len(d["stock"]["out_of_stock"]), "tone": "green" if not d["stock"]["out_of_stock"] else "amber"},
    }
    return {"period": period, "label": label, "previous_label": d["previous_label"], "branch_id": branch_id, "cards": cards, "board": board,
            "overall": _overall([r["overall"] for r in board]), "branch_options": d["branch_options"], "start": d["start"], "end": d["end"]}


# ---------------------------------------------------------------- money
def money(db, period, anchor, branch_id=None):
    d = owner_svc.dashboard(db, period, anchor, branch_id)
    keep = ("branch_id", "name", "code", "booked_value", "booking_amount", "outstanding", "pay_paid", "pay_partial", "pay_pending", "invoiced", "cancelled", "cancelled_amount")
    return {"period": period, "label": d["label"], "accounting": d["accounting"], "branches": [{k: r.get(k) for k in keep} for r in d["branches"]],
            "branch_options": d["branch_options"]}


# ---------------------------------------------------------------- one lead, end to end
def _dur(a, b):
    h = (b - a).total_seconds() / 3600
    return f"{round(h * 60)} min" if h < 1 else f"{round(h, 1)} h" if h < 48 else f"{round(h / 24, 1)} d"


def lead_journey(db, lead_id):
    l = db.get(Lead, lead_id)
    if not l:
        return None
    now = now_ist()
    users = {u.user_id: u.full_name for u in db.query(AppUser).all()}
    first, hist = {}, db.query(StageHistory).filter(StageHistory.lead_id == lead_id).order_by(StageHistory.changed_at).all()
    for h in hist:
        first.setdefault(h.to_stage, h.changed_at)
    book = db.query(Booking).filter(Booking.lead_id == lead_id).first()
    quo = db.query(Quotation).filter(Quotation.lead_id == lead_id).order_by(Quotation.quotation_id.desc()).first()
    paid = Decimal(db.query(func.coalesce(func.sum(Payment.amount), 0)).filter(Payment.lead_id == lead_id).scalar() or 0)
    cost = Decimal(quo.on_road_price) if quo else None
    bal = (cost - paid) if cost is not None else None
    osa = {o.stage: o for o in db.query(OwnerStageApproval).filter(OwnerStageApproval.lead_id == lead_id).all()}
    ins = db.query(InsuranceCase).filter(InsuranceCase.lead_id == lead_id).first()
    rto = db.query(RtoCase).filter(RtoCase.lead_id == lead_id).first()
    inv = db.query(InvoiceDetail).filter(InvoiceDetail.lead_id == lead_id).first()
    atw = db.query(AtwApproval).filter(AtwApproval.lead_id == lead_id).first()
    closed = l.enquiry_stage == S.CLOSED
    stage = getattr(l.enquiry_stage, "value", l.enquiry_stage)
    rides = list(l.test_rides)
    pba = users.get(l.assigned_user_id)

    steps = []   # key, title, done(bool), when, meta, note, flag(tone,text), extra target days
    def add(key, title, done, when=None, meta="", note="", flag=None, target=None, state=None):
        steps.append({"key": key, "title": title, "done": bool(done), "when": when, "meta": meta, "note": note, "flag": flag, "target": target, "state": state})

    add("enquiry", "Enquiry received", True, l.enquiry_at, ("Walk-in" if l.source == LeadSource.WALKIN else "LeadSquared") + (f" · assigned to {pba}" if pba else ""))
    if l.first_contact_at:
        hrs = (l.first_contact_at - l.enquiry_at).total_seconds() / 3600
        add("call", "First call", True, l.first_contact_at, f"{_dur(l.enquiry_at, l.first_contact_at)} after the enquiry",
            "Inside the 3 hour rule" if hrs <= 3 else "Later than the 3 hour rule", ("green", "On time") if hrs <= 3 else ("amber" if hrs <= 24 else "red", "Called late"),
            state="done" if hrs <= 3 else "late")
    else:
        hrs = (now - l.enquiry_at).total_seconds() / 3600
        add("call", "First call", False, None, "Not called yet", "", ("red", f"{round(hrs, 1)} h without a call") if hrs > 3 and not book else None)
    done_r = [r for r in rides if r.completed]
    add("ride", "Test ride", bool(done_r), (done_r[0].scheduled_at or done_r[0].created_at) if done_r else None,
        (f"{getattr(done_r[0].status, 'value', done_r[0].status).title()} · {done_r[0].model.name if done_r[0].model else ''}".strip(" ·") if done_r
         else (f"Scheduled {rides[0].scheduled_at:%d %b}" if rides and rides[0].scheduled_at else "No test ride")))
    add("quote", "Quotation", bool(quo), quo.created_at if quo else None, f"On-road price {_inr(cost)}" if quo else "", "")
    ini = osa.get("INITIAL")
    flag = None
    if ini and ini.decided_at:
        flag = ("green" if (ini.decided_at - ini.requested_at).total_seconds() < 86400 else "amber", f"Owner decided in {_dur(ini.requested_at, ini.decided_at)}")
    add("booked", "Booked and paid", bool(book), book.created_at if book else None,
        (f"{book.booking_no} · paid {_inr(paid)}" if book else ""), (f"Balance {_inr(bal)} pending" if book and bal is not None and bal > 0 else ""), flag)
    add("invoice", "Invoice", "INVOICED" in first, first.get("INVOICED"), (f"Invoice {inv.invoice_no}" if inv and inv.invoice_no else ""), "", target=1)
    ins_ok = bool(ins and ins.completed_at) or "INSURANCE_DONE" in first
    ins_when = (ins.completed_at if ins and ins.completed_at else first.get("INSURANCE_DONE"))
    ref = first.get("INVOICED") or (ini.decided_at if ini and ini.decided_at else (book.created_at if book else None))
    add("insurance", "Insurance", ins_ok, ins_when, "Done" if ins_ok else "", "",
        (("green" if (ins_when - ref).total_seconds() / 86400 <= HOP_DAYS["insurance"] else "amber", f"Took {_dur(ref, ins_when)}") if ins_ok and ref else None),
        target=HOP_DAYS["insurance"])
    fin = osa.get("FINAL")
    add("final", "Final owner approval", bool(fin and fin.status == "APPROVED"), fin.decided_at if fin else None,
        (f"{fin.status.title()}" if fin else ""), (fin.remark or "") if fin and fin.status == "REJECTED" else "", None, target=1)
    rto_ok = bool(rto and rto.status == "REGISTERED") or "RTO_DONE" in first
    add("rto", "RTO", rto_ok, first.get("RTO_DONE"), (f"Registration {rto.registration_no}" if rto and rto.registration_no else ("Done" if rto_ok else "")), "", target=HOP_DAYS["rto"])
    add("delivery", "Delivery", "DELIVERED" in first, first.get("DELIVERED"), ("Delivered" if "DELIVERED" in first else
        (f"Promised {rto.delivery_date:%d %b}" if rto and rto.delivery_date else "")), "", target=HOP_DAYS["delivery"])

    # a step is done if a LATER step is already done (an old file may miss the earlier record)
    if book:
        post = [s for s in steps if s["key"] in ("invoice", "insurance", "final", "rto", "delivery")]
        last = max((i for i, s in enumerate(post) if s["done"]), default=-1)
        for s in (post[:last] if last >= 0 else []):
            if not s["done"]:
                s["done"], s["meta"] = True, s["meta"] or "Done"

    # the step the customer is at now
    cur = None
    if not closed and "DELIVERED" not in first:
        order = ["call", "quote", "booked"] if not book else ["insurance", "final", "rto", "invoice", "delivery"]
        cur = next((s for s in steps if s["key"] in order and not s["done"]), None)
    prev_time = l.enquiry_at
    waiting_days = None
    for s in steps:
        if s["done"] and s["when"]:
            prev_time = max(prev_time, s["when"]) if s["key"] != "ride" else prev_time
        if s is cur:
            waiting_days = round((now - prev_time).total_seconds() / 86400, 1)
    for s in steps:
        if s["state"]:
            continue
        s["state"] = "done" if s["done"] else "cur" if s is cur else "todo"
    issues, next_action = [], None
    key_map = {"booked": "payment", "insurance": "insurance", "rto": "rto", "invoice": "invoicing", "delivery": "delivery"}
    who = {"call": "PBA", "quote": "PBA", "booked": "PBA (collect payment)", "insurance": "Insurance team", "final": "Owner", "rto": "RTO person",
           "invoice": "Accounts / PBA", "delivery": "PBA (handover)"}
    reason = None
    if cur:
        if cur["key"] in key_map:
            reason = _reasons(db, key_map[cur["key"]], [{"lead_id": lead_id, "paid": float(paid), "total": float(cost) if cost is not None else None}]).get(lead_id)
        tgt = cur["target"]
        over = (waiting_days - tgt) if (tgt and waiting_days is not None) else None
        if over is not None and over > 0:
            cur["flag"] = ("red" if over >= 3 else "amber", f"{round(over, 1)} days over target of {tgt}")
        cur["note"] = reason or cur["note"]
        cur["meta"] = f"Waiting {waiting_days} days" if waiting_days is not None else cur["meta"]
        next_action = {"who": who.get(cur["key"], "PBA"), "step": cur["title"]}
        if over is not None and over > 0:
            issues.append({"tone": "red" if over >= 3 else "amber", "title": f"{cur['title']} is {round(over, 1)} days over target", "detail": f"Target is {tgt} days" + (f" · {reason}" if reason else "")})
        elif reason and cur["key"] != "booked" and not reason.startswith("Balance"):
            issues.append({"tone": "amber", "title": reason, "detail": f"Waiting at {cur['title']}"})
        if cur["key"] == "call" and cur["flag"]:
            issues.append({"tone": "red", "title": "Lead not called yet", "detail": cur["flag"][1]})
    if book and bal is not None and bal > 0:
        issues.append({"tone": "amber", "title": f"Balance {_inr(bal)} pending", "detail": f"Customer has paid {_inr(paid)} of {_inr(cost)}"})
    if book and not done_r:
        issues.append({"tone": "grey", "title": "Booked without a test ride", "detail": "No completed test ride on record"})
    if ini and ini.quoted_price and ini.discounted_price and ini.discounted_price < ini.quoted_price:
        issues.append({"tone": "grey", "title": f"Discount of {_inr(ini.quoted_price - ini.discounted_price)} approved", "detail": "Owner approved the lower price"})
    if fin and fin.status == "PENDING" and (now - fin.requested_at).total_seconds() > 86400:
        issues.append({"tone": "amber", "title": "Final approval waiting with the Owner", "detail": f"Since {_dur(fin.requested_at, now)}"})
    if atw and atw.status == "PENDING":
        issues.append({"tone": "amber", "title": "ATW approval waiting for the Owner", "detail": f"Since {_dur(atw.requested_at, now)}" if atw.requested_at else ""})
    if closed:
        issues.insert(0, {"tone": "grey", "title": "Lead is closed", "detail": l.lost_reason.name if l.lost_reason else "Closed or cancelled"})
    issues.sort(key=lambda i: {"red": 0, "amber": 1, "grey": 2}.get(i["tone"], 3))

    docs = {d.doc_type for d in db.query(CustomerDocument.doc_type).filter(CustomerDocument.lead_id == lead_id).all()}
    docs = {x[0] if isinstance(x, tuple) else x for x in docs}
    has = lambda *t: any(x in docs for x in t)
    documents = [{"label": "Aadhaar", "ok": has("AADHAAR", "AADHAAR_FB")}, {"label": "PAN", "ok": has("PAN")},
                 {"label": "Address proof", "ok": has("ELECTRICITY_BILL", "RENT_AGREEMENT", "REGISTERED_RENT_AGREEMENT", "NOTARIZED_RENT_AGREEMENT")},
                 {"label": "Photo", "ok": has("PHOTO")}, {"label": "Insurance policy", "ok": bool(ins and ins.pdf_stored_path)},
                 {"label": "Invoice", "ok": bool(inv)}]
    acts = [{"who": users.get(f.user_id) or "Team", "text": (f.remark or f.call_outcome or "Follow-up call").strip(), "at": f.created_at} for f in
            db.query(LeadFollowup).filter(LeadFollowup.lead_id == lead_id).order_by(LeadFollowup.created_at.desc()).limit(6).all()]
    acts += [{"who": users.get(h.changed_by_user_id) or "System", "text": "moved to " + h.to_stage.replace("_", " ").title(), "at": h.changed_at} for h in hist[-6:]]
    acts.sort(key=lambda a: a["at"] or now, reverse=True)
    if "DELIVERED" in first:
        banner = {"tone": "green", "title": "Delivered", "text": f"Delivered on {first['DELIVERED']:%d %b %Y} · {_dur(l.enquiry_at, first['DELIVERED'])} after the enquiry"}
    elif closed:
        banner = {"tone": "grey", "title": "Closed", "text": l.lost_reason.name if l.lost_reason else "This lead is closed"}
    elif cur:
        over = (waiting_days - cur["target"]) if (cur["target"] and waiting_days is not None) else None
        banner = {"tone": "red" if (over or 0) >= 3 else "amber" if (over or 0) > 0 else "green",
                  "title": f"At {cur['title']} for {waiting_days} days" if waiting_days is not None else f"At {cur['title']}",
                  "text": reason or cur["note"] or "", "next": f"Next action: {next_action['who']}"}
    else:
        banner = {"tone": "green", "title": "On track", "text": ""}
    for s in steps:
        s["when"] = s["when"].isoformat() if s["when"] else None
    return {"lead_id": lead_id, "customer": l.customer.full_name, "mobile": l.customer.phone, "enquiry_no": l.enquiry_no, "stage": stage,
            "branch": l.branch.name if l.branch else None, "model": " · ".join(x for x in [l.model.name if l.model else None, l.color] if x),
            "pba": pba, "source": "Walk-in" if l.source == LeadSource.WALKIN else "LeadSquared", "days_since": (now - l.enquiry_at).days,
            "banner": banner, "steps": steps, "issues": issues, "next_action": next_action,
            "money": {"on_road": float(cost) if cost is not None else None, "paid": float(paid), "balance": float(bal) if bal is not None else None,
                      "discount": float(ini.quoted_price - ini.discounted_price) if ini and ini.quoted_price and ini.discounted_price and ini.discounted_price < ini.quoted_price else None},
            "documents": documents, "activity": [{**a, "at": a["at"].isoformat() if a["at"] else None} for a in acts[:8]]}


# ---------------------------------------------------------------- cancelled bookings of the period (the Reports pop-up)
def cancellations(db, period, anchor, branch_id=None):
    """Bookings that were cancelled (closed before delivery) inside the chosen period: who, where it stopped, what was paid, why."""
    from app.modules.leads.stages import CANCELLABLE_STAGES
    start, end, label = owner_svc.window(period, anchor)
    s, e = owner_svc._dt(start), owner_svc._dt(end)
    hist = (db.query(StageHistory.lead_id, StageHistory.from_stage, StageHistory.changed_at)
            .filter(StageHistory.to_stage == S.CLOSED.value, StageHistory.from_stage.in_([x.value for x in CANCELLABLE_STAGES]),
                    StageHistory.changed_at >= s, StageHistory.changed_at < e).order_by(StageHistory.changed_at).all())
    when = {}
    for lid, fs, at in hist:
        when[lid] = (fs, at)                      # the last cancellation inside the period
    books = {b.lead_id: b for b in db.query(Booking).filter(Booking.lead_id.in_(list(when) or [0])).all()}
    leads = [l for l in db.query(Lead).filter(Lead.lead_id.in_(list(books) or [0])).all() if not branch_id or l.branch_id == branch_id]
    ids = [l.lead_id for l in leads] or [0]
    paid = dict(db.query(Payment.lead_id, func.sum(Payment.amount)).filter(Payment.lead_id.in_(ids)).group_by(Payment.lead_id).all())
    names = {u.user_id: u.full_name for u in db.query(AppUser).all()}
    rows = []
    for l in sorted(leads, key=lambda x: when[x.lead_id][1], reverse=True):
        fs, at = when[l.lead_id]
        rows.append({"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "mobile": l.customer.phone,
                     "booking_no": books[l.lead_id].booking_no, "branch": l.branch.name if l.branch else None, "pba": names.get(l.assigned_user_id),
                     "model": l.model.name if l.model else None, "reached": (fs or "").replace("_", " ").title() or None,
                     "paid": float(paid.get(l.lead_id) or 0), "reason": l.lost_reason.name if l.lost_reason else None, "date": at})
    reasons = defaultdict(int)
    for r in rows:
        reasons[r["reason"] or "No reason noted"] += 1
    d = owner_svc.dashboard(db, period, anchor, branch_id)
    bookings = {c["key"]: c for c in d["headline"]}["bookings"]["current"]
    order = ["Booked", "Insurance Done", "Rto Done", "Invoiced"]
    far = max((r["reached"] for r in rows if r["reached"]), key=lambda x: order.index(x) if x in order else -1, default=None)
    return {"label": label, "total": len(rows), "paid": sum(r["paid"] for r in rows), "bookings": bookings,
            "pct": _pct(len(rows), bookings) if bookings else None, "furthest": far,
            "reasons": [{"reason": k, "count": v} for k, v in sorted(reasons.items(), key=lambda x: -x[1])], "rows": rows}

"""Lead reports: ONE report for PBA and CRE, because both work the same lead.

A lead's PBA is the user it is assigned to. A lead's CRE is the CRE who logged the most calls on it; if nobody has called yet and the
branch has exactly one CRE, that CRE; otherwise none. Everything here only READS data.

build() works out, for the leads enquired in the date range, every card (a set of leads, optionally weighted by number of events).
The landing, the section tables, the customer lists and the Excel export are all cut from that same result, so they always agree.
"""
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta

from sqlalchemy import func

from app.core.database import now_ist
from app.modules.cre_reports import service as cre_svc
from app.modules.final_review.models import FinalReview
from app.modules.leads.models import (BikeModel, EnquiryStage as S, Lead, LeadFollowup, LeadSource, OpportunityStatus, TestRide,
                                      TestRideStatus)
from app.modules.leads.stages import cancelled_booking_condition, delivered_condition, invoiced_condition, sold_condition
from app.modules.owner import service as owner_svc
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.reports import service as rep_svc
from app.modules.users.models import AppUser, Branch, Role

GROUPS = [
    {"id": 1, "title": "Leads & contact"},
    {"id": 2, "title": "Follow-ups & calls"},
    {"id": 3, "title": "Test rides"},
    {"id": 4, "title": "Quotations, bookings & delivery"},
    {"id": 5, "title": "After delivery & outcome"},
]
VIEWS = ("pba", "cre", "pba_cre", "branch", "model")


def _inr(v):
    n = int(round(float(v or 0))); s = str(abs(n))
    if len(s) > 3: s = ",".join([(s[:-3][::-1][i:i + 2])[::-1] for i in range(0, len(s[:-3]), 2)][::-1]) + "," + s[-3:]
    return ("-" if n < 0 else "") + "₹" + s


def _ids(q):
    return {r[0] for r in q.with_entities(Lead.lead_id).all()}


def build(db, date_from=None, date_to=None, branch_id=None, pba_id=None, cre_id=None, model_id=None, only_branches=None):
    start, end, d1, d2 = cre_svc.window(date_from, date_to)
    now = datetime.now()
    q = db.query(Lead).filter(Lead.enquiry_at >= start, Lead.enquiry_at < end)
    if branch_id: q = q.filter(Lead.branch_id == branch_id)
    if pba_id: q = q.filter(Lead.assigned_user_id == pba_id)
    if model_id: q = q.filter(Lead.model_id == model_id)
    if only_branches is not None: q = q.filter(Lead.branch_id.in_(only_branches or [-1]))

    users = {u.user_id: u for u in db.query(AppUser).all()}
    bnames = {b.branch_id: b.name for b in db.query(Branch).all()}
    models = {m.id: m.name for m in db.query(BikeModel).all()}
    role_of = lambda uid: (users[uid].role.value if uid in users else None)

    # ---- who is the CRE of each lead
    cre_list = cre_svc.cres(db)
    branch_cres = defaultdict(list)
    for c in cre_list:
        for b in c.branch_ids: branch_cres[b].append(c.user_id)
    leads = q.all()
    ids = {l.lead_id for l in leads}
    idl = list(ids) or [-1]
    fus = db.query(LeadFollowup).filter(LeadFollowup.lead_id.in_(idl)).order_by(LeadFollowup.created_at.asc(), LeadFollowup.id.asc()).all()
    calls = defaultdict(Counter)
    last_fu = {}
    for f in fus:
        last_fu[f.lead_id] = f
        if f.user_id and role_of(f.user_id) == "CRE": calls[f.lead_id][f.user_id] += 1
    cre_of = {}
    for l in leads:
        if calls[l.lead_id]: cre_of[l.lead_id] = calls[l.lead_id].most_common(1)[0][0]
        elif len(branch_cres.get(l.branch_id, [])) == 1: cre_of[l.lead_id] = branch_cres[l.branch_id][0]
    if cre_id:
        leads = [l for l in leads if cre_of.get(l.lead_id) == cre_id]
        ids = {l.lead_id for l in leads}
        idl = list(ids) or [-1]
    by_id = {l.lead_id: l for l in leads}
    base = db.query(Lead).filter(Lead.lead_id.in_(idl))

    booked = _ids(base.filter(sold_condition(db)))
    invoiced = _ids(base.filter(invoiced_condition(db)))
    delivered = _ids(base.filter(delivered_condition(db)))
    cancelled = _ids(base.filter(cancelled_booking_condition(db)))
    lost = {l.lead_id for l in leads if l.enquiry_stage == S.CLOSED} - booked - cancelled
    snap = {r["lead"].lead_id: r for r in owner_svc.sales_snapshot(db, branch_id) if r["lead"].lead_id in ids}
    open_stage = set(owner_svc.ACTIVE)
    open_bk = {i for i in snap if i not in invoiced and by_id[i].enquiry_stage in open_stage}
    pay_pend = {i for i in open_bk if str(snap[i]["pay_status"]).upper() not in ("PAID", "FULLY_PAID", "COMPLETED")}
    ins_pend = {i for i in snap if by_id[i].enquiry_stage in open_stage and snap[i]["insurance"] != "COMPLETED"}
    rto_pend = {i for i in snap if by_id[i].enquiry_stage in owner_svc.RTO_OPEN and snap[i]["rto"] != "REGISTERED"}
    quo = {r[0] for r in db.query(Quotation.lead_id).filter(Quotation.lead_id.in_(idl), Quotation.status != QuotationStatus.DRAFT).all()}

    # ---- contact
    contacted = {l.lead_id for l in leads if l.first_contact_at}
    in3h = {l.lead_id for l in leads if l.first_contact_at and (l.first_contact_at - l.enquiry_at) <= timedelta(hours=3)}
    not_contacted = {l.lead_id for l in leads if not l.first_contact_at and l.enquiry_stage == S.OPEN}
    oldest = max(((now - by_id[i].enquiry_at).days for i in not_contacted), default=0)
    walkin = sum(1 for l in leads if l.source == LeadSource.WALKIN)

    # ---- follow-ups & calls
    d0 = datetime.combine(date.today(), time.min)
    open_fu = {l.lead_id for l in leads if l.enquiry_stage == S.OPEN and l.next_followup_at}
    due_today = {i for i in open_fu if d0 <= by_id[i].next_followup_at < d0 + timedelta(days=1)}
    overdue = {i for i in open_fu if by_id[i].next_followup_at < now}
    over_days = max(((now - by_id[i].next_followup_at).days for i in overdue), default=0)
    in_range = [f for f in fus if start <= f.created_at < end]
    call_w, remark_w, call_actor = Counter(), Counter(), Counter()
    for f in in_range:
        call_w[f.lead_id] += 1
        call_actor[role_of(f.user_id)] += 1
        if f.contacted and not (f.remark or "").strip(): remark_w[f.lead_id] += 1
    actor_of = lambda i: role_of(last_fu[i].user_id) if i in last_fu else "CRE"

    # ---- test rides
    rides = db.query(TestRide).filter(TestRide.lead_id.in_(idl)).all()
    tr_all = Counter(r.lead_id for r in rides)
    tr_done_w = Counter(r.lead_id for r in rides if r.status == TestRideStatus.COMPLETED)
    tr_miss_w = Counter(r.lead_id for r in rides if r.status == TestRideStatus.CANCELLED or
                        (r.status in (TestRideStatus.BOOKED, TestRideStatus.RESCHEDULED) and r.scheduled_at and r.scheduled_at < now))
    soon = sum(1 for r in rides if r.status in (TestRideStatus.BOOKED, TestRideStatus.RESCHEDULED) and r.scheduled_at and now <= r.scheduled_at < now + timedelta(days=7))
    tr_to_book = set(tr_done_w) & booked

    # ---- after delivery
    reviews = {r.lead_id: r for r in db.query(FinalReview).filter(FinalReview.lead_id.in_(idl)).all()}
    rev_due = {i for i in delivered if i not in reviews or reviews[i].status != "COMPLETED"}
    rated = [r for i, r in reviews.items() if i in delivered or True]
    avg = (sum((r.product_satisfaction + r.customer_experience) / 2 for r in rated) / len(rated)) if rated else None
    disp = Counter(l.current_disposition.name for l in leads if l.lead_id in lost and l.current_disposition)
    top_reason = Counter(l.lost_reason.name for l in leads if l.lead_id in lost and l.lost_reason)
    future = {l.lead_id for l in leads if l.opportunity and any(w in (l.opportunity.name or "").upper() for w in ("FUTURE", "HOLD", "NEXT MONTH"))}

    n = len(ids)
    pct = lambda a, b: round(a * 100 / b) if b else 0
    CARDS = []

    def card(key, group, title, ids_, value=None, sub="", tone="indigo", owner="both", weight=None):
        ids_ = set(ids_)
        w = weight or {}
        total = sum(w.get(i, 1) for i in ids_)
        pb = cr = None
        if owner == "pba": pb = total
        elif owner == "cre": cr = total
        elif owner == "both":
            pb = sum(w.get(i, 1) for i in ids_ if by_id[i].assigned_user_id)
            cr = sum(w.get(i, 1) for i in ids_ if i in cre_of)
        else:   # "events": split by who did the work
            pb = sum(w.get(i, 1) for i in ids_ if actor_of(i) == "PBA")
            cr = total - pb
        CARDS.append({"key": key, "group": group, "title": title, "value": value if value is not None else total, "n": total, "sub": sub,
                      "tone": tone, "who": {"pba": pb, "cre": cr}, "ids": ids_, "w": w})

    # 1 · leads & contact
    card("all", 1, "All leads", ids, sub=f"LeadSquared {n - walkin} · walk-ins {walkin}", tone="indigo")
    card("c3h", 1, "Contacted in 3 h", in3h, value=f"{pct(len(in3h), n)}%", sub=f"{len(in3h)} of {n} leads", tone="green", owner="cre")
    card("nocall", 1, "Not contacted yet", not_contacted, sub=f"oldest waiting {oldest} days" if not_contacted else "everyone has been called", tone="red", owner="cre")
    card("conv", 1, "Conversion", booked, value=f"{pct(len(booked), n)}%", sub=f"{len(booked)} booked of {n}", tone="amber", owner="pba")
    # 2 · follow-ups & calls
    card("fudue", 2, "Follow-ups due today", due_today, sub=f"{len(overdue)} already overdue", tone="violet", owner="events")
    card("calls", 2, "Calls made", set(call_w), value=sum(call_w.values()), sub="in this period", tone="blue", owner="none", weight=call_w)
    CARDS[-1]["who"] = {"pba": call_actor.get("PBA", 0), "cre": call_actor.get("CRE", 0)}
    card("overdue", 2, "Overdue follow-ups", overdue, sub=f"oldest {over_days} days" if overdue else "nothing overdue", tone="red", owner="events")
    card("remarks", 2, "Remarks pending", set(remark_w), value=sum(remark_w.values()), sub="call done, no remark", tone="amber", owner="events", weight=remark_w)
    # 3 · test rides
    card("trs", 3, "Scheduled", set(tr_all), value=sum(tr_all.values()), sub=f"next 7 days · {soon}", tone="indigo", owner="pba", weight=tr_all)
    card("trd", 3, "Completed", set(tr_done_w), value=sum(tr_done_w.values()), sub=f"{pct(sum(tr_done_w.values()), sum(tr_all.values()))}% of scheduled", tone="green", owner="pba", weight=tr_done_w)
    card("trm", 3, "No-show / cancelled", set(tr_miss_w), value=sum(tr_miss_w.values()), sub=f"{pct(sum(tr_miss_w.values()), sum(tr_all.values()))}% of scheduled", tone="red", owner="pba", weight=tr_miss_w)
    card("trb", 3, "Test ride → booking", tr_to_book, value=f"{pct(len(tr_to_book), len(tr_done_w))}%", sub=f"{len(tr_to_book)} of {len(tr_done_w)} riders booked", tone="amber", owner="pba")
    # 4 · quotations, bookings & delivery
    card("quo", 4, "Quotations given", quo, sub=f"{len(quo & booked)} booked", tone="indigo", owner="pba")
    card("obk", 4, "Open bookings", open_bk, sub=f"payment pending {len(pay_pend)}", tone="amber", owner="pba")
    card("insrto", 4, "Insurance / RTO pending", ins_pend | rto_pend, sub=f"insurance {len(ins_pend)} · RTO {len(rto_pend)}", tone="red", owner="pba")
    card("dlv", 4, "Delivered", delivered, sub=f"{pct(len(delivered), len(booked))}% of bookings", tone="green", owner="pba")
    # 5 · after delivery & outcome
    card("revdue", 5, "Delivery reviews due", rev_due, sub="delivered, review not done", tone="violet", owner="cre")
    card("fb", 5, "Feedback score", set(reviews), value=(f"{avg:.1f} ★" if avg is not None else "—"), sub=f"from {len(rated)} reviews", tone="green", owner="cre")
    card("lost", 5, "Lost leads", lost, sub=("top reason: " + (top_reason or disp).most_common(1)[0][0].title()) if (top_reason or disp) else "no reasons recorded", tone="red")
    card("future", 5, "Future / on hold", future, sub="follow up later", tone="amber")

    rows = {l.lead_id: {"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "phone": l.customer.phone,
                        "branch": bnames.get(l.branch_id), "branch_id": l.branch_id, "model": models.get(l.model_id) or "-", "model_id": l.model_id,
                        "pba": users[l.assigned_user_id].full_name if l.assigned_user_id in users else None, "pba_id": l.assigned_user_id,
                        "cre": users[cre_of[l.lead_id]].full_name if l.lead_id in cre_of else None, "cre_id": cre_of.get(l.lead_id),
                        "stage": l.enquiry_stage.value.replace("_", " ").title(), "days": (now - l.enquiry_at).days,
                        "next_followup_at": l.next_followup_at.isoformat() if l.next_followup_at else None} for l in leads}
    return {"from": d1, "to": d2, "total": n, "cards": CARDS, "rows": rows,
            "options": {"branches": [{"id": k, "name": v} for k, v in bnames.items()],
                        "pbas": [{"id": u.user_id, "name": u.full_name} for u in users.values() if u.role == Role.PBA and u.is_active],
                        "cres": [{"id": u.user_id, "name": u.full_name} for u in cre_list],
                        "models": [{"id": k, "name": v} for k, v in models.items()]}}


def _public(c):
    return {k: c[k] for k in ("key", "group", "title", "value", "n", "sub", "tone", "who")}


def landing(data):
    return {"from": data["from"], "to": data["to"], "total": data["total"], "groups": GROUPS, "cards": [_public(c) for c in data["cards"]], "options": data["options"]}


def _rowkey(r, view):
    p, c, b, m = r["pba_id"], r["cre_id"], r["branch_id"], r["model_id"]
    return {"pba": (f"p:{p or 'none'}", r["pba"] or "No PBA"), "cre": (f"c:{c or 'none'}", r["cre"] or "No CRE yet"),
            "pba_cre": (f"pc:{p or 'none'}:{c or 'none'}", r["pba"] or "No PBA"), "branch": (f"b:{b}", r["branch"] or "-"),
            "model": (f"m:{m or 'none'}", r["model"])}[view]


def section(data, group, view="pba_cre"):
    if view not in VIEWS: view = "pba_cre"
    cards = [c for c in data["cards"] if c["group"] == group]
    table = {}
    for c in cards:
        for i in c["ids"]:
            r = data["rows"][i]
            k, name = _rowkey(r, view)
            t = table.setdefault(k, {"key": k, "name": name, "cre": r["cre"] if view == "pba_cre" else None, "cells": {}})
            t["cells"][c["key"]] = t["cells"].get(c["key"], 0) + c["w"].get(i, 1)
    out = sorted((t for t in table.values() if any(t["cells"].values())), key=lambda t: (-sum(t["cells"].values()), t["name"]))
    for t in out:
        t["cells"] = {c["key"]: t["cells"].get(c["key"], 0) for c in cards}
    tot = {c["key"]: c["n"] for c in cards}
    g = next(x for x in GROUPS if x["id"] == group)
    return {"group": g, "view": view, "from": data["from"], "to": data["to"], "cards": [_public(c) for c in cards],
            "columns": [{"key": c["key"], "label": c["title"]} for c in cards], "rows": out, "totals": tot}


def leads(data, card_key, row=None):
    c = next((x for x in data["cards"] if x["key"] == card_key), None)
    if not c: return None
    out = []
    for i in c["ids"]:
        r = data["rows"][i]
        if row and row != "all":
            parts = row.split(":")
            same = lambda v, x: str(v or "none") == x
            ok = {"p": lambda: same(r["pba_id"], parts[1]), "c": lambda: same(r["cre_id"], parts[1]), "b": lambda: same(r["branch_id"], parts[1]),
                  "m": lambda: same(r["model_id"], parts[1]), "pc": lambda: same(r["pba_id"], parts[1]) and same(r["cre_id"], parts[2])}.get(parts[0])
            if not ok or not ok(): continue
        out.append({**r, "count": c["w"].get(i, 1)})
    out.sort(key=lambda r: (r["next_followup_at"] is None, r["next_followup_at"] or "", -r["lead_id"]))
    return {"card": _public(c), "rows": out[:500], "total": len(out)}


# ------------------------------------------------------------------ one lead, both people
def timeline(db, lead_id):
    j = rep_svc.lead_journey(db, lead_id)
    if not j: return None
    l = db.get(Lead, lead_id)
    users = {u.user_id: u for u in db.query(AppUser).all()}
    role = lambda uid: (users[uid].role.value if uid in users else None)
    name = lambda uid: (users[uid].full_name if uid in users else None)
    pba = name(l.assigned_user_id)
    fus = db.query(LeadFollowup).filter(LeadFollowup.lead_id == lead_id).order_by(LeadFollowup.created_at.asc(), LeadFollowup.id.asc()).all()
    cnt = Counter(f.user_id for f in fus if role(f.user_id) == "CRE")
    cre_id = cnt.most_common(1)[0][0] if cnt else None
    if not cre_id:
        c = [x.user_id for x in cre_svc.cres(db) if l.branch_id in x.branch_ids]
        cre_id = c[0] if len(c) == 1 else None
    cre = name(cre_id)
    ev = []
    iso = lambda d: d.isoformat() if d else None
    E = lambda key, title, when, who=None, actor=None, detail="", meta="", state="done", flag=None: ev.append(
        {"key": key, "title": title, "when": iso(when), "role": who, "actor": actor, "detail": detail, "meta": meta, "state": state, "flag": flag})
    E("enquiry", "Enquiry received", l.enquiry_at, None, None, f"PBA {pba} assigned" + (f" · CRE {cre}" if cre else "") if pba else "", ("Walk-in" if l.source == LeadSource.WALKIN else "LeadSquared"))
    for k, f in enumerate(fus):
        r = role(f.user_id)
        bits = [x for x in [(f.call_outcome or "").replace("_", " ").title(), (f.remark or "").strip(), (f.customer_feedback or "").strip()] if x]
        if f.next_followup_at: bits.append("next call " + f.next_followup_at.strftime("%d %b"))
        E("call", "First call" if k == 0 else "Follow-up call", f.created_at, r if r in ("PBA", "CRE") else None, name(f.user_id), " · ".join(bits),
          "" if f.contacted else "Not reached")
    for r in db.query(TestRide).filter(TestRide.lead_id == lead_id).order_by(TestRide.created_at).all():
        st = r.status.value
        done = st == "COMPLETED"
        E("ride", "Test ride " + ("completed" if done else st.lower()), r.scheduled_at or r.created_at, "PBA", pba,
          " · ".join(x for x in [r.model.name if r.model else None, r.preferred_location, r.slot] if x), "",
          "done" if done else ("cur" if st in ("BOOKED", "RESCHEDULED") else "late"))
    qs = db.query(Quotation).filter(Quotation.lead_id == lead_id, Quotation.status != QuotationStatus.DRAFT).order_by(Quotation.created_at).all()
    for x in qs[-1:]:
        E("quote", "Quotation given", x.created_at, "PBA", name(x.created_by_user_id) or pba, "On-road " + _inr(x.on_road_price))
    steps = {s["key"]: s for s in j["steps"]}
    b = steps.get("booked")
    if b and b["done"]: E("booked", "Booked and paid", datetime.fromisoformat(b["when"]) if b["when"] else None, "PBA", pba, b["meta"], b["note"] or "")
    delivered_ = bool(steps.get("delivery", {}).get("done"))
    for key, title in (("insurance", "Insurance"), ("rto", "RTO"), ("invoice", "Invoice"), ("delivery", "Delivery")):
        s = steps.get(key)
        if not s: continue
        when = datetime.fromisoformat(s["when"]) if s["when"] else None
        E(key, title, when, None, None, s["meta"] or "", "", s["state"], s["flag"][1] if s["flag"] else None)
    rv = db.query(FinalReview).filter(FinalReview.lead_id == lead_id).first()
    if rv:
        E("review", "After-delivery review", rv.closed_at or rv.created_at, "CRE", name(rv.reviewed_by_user_id) or cre,
          f"Product {rv.product_satisfaction}/5 · experience {rv.customer_experience}/5 · “{rv.customer_feedback}”", rv.status.replace("_", " ").title(),
          "done" if rv.status == "COMPLETED" else "cur")
    else:
        E("review", "After-delivery review", None, "CRE", cre, "CRE will call the customer after delivery", "Due after delivery" if not delivered_ else "Due now", "cur" if delivered_ else "todo")
    floor = next((e["when"] for e in ev if e["key"] == "booked"), None) or ev[0]["when"]

    def sortkey(e):      # hand-over steps never sort before the booking, the enquiry always comes first
        if e["key"] == "enquiry": return ""
        return max(e["when"], floor) if e["key"] in ("insurance", "rto", "invoice", "delivery") else e["when"]
    done = sorted([e for e in ev if e["when"] and e["state"] in ("done", "late")], key=sortkey)
    rest = [e for e in ev if not (e["when"] and e["state"] in ("done", "late"))]
    order = {"ride": 0, "quote": 1, "booked": 2, "insurance": 3, "rto": 4, "invoice": 5, "delivery": 6, "review": 7}
    rest.sort(key=lambda e: order.get(e["key"], 9))
    seq = done + rest
    # the first not-done step is "where it is now"
    stuck = j["banner"]
    # the quick facts shown on top of the pop-up
    from app.modules.payments.models import Payment
    paid = db.query(func.coalesce(func.sum(Payment.amount), 0)).filter(Payment.lead_id == lead_id).scalar() or 0
    lastf = fus[-1] if fus else None
    stage_now = getattr(l.enquiry_stage, "value", l.enquiry_stage)
    facts = {"opportunity": l.opportunity.name if l.opportunity else None, "paid": float(paid) if paid else None,
             "last_call": iso(lastf.created_at) if lastf else None, "last_call_by": name(lastf.user_id) if lastf else None,
             "next_followup": iso(l.next_followup_at) if (l.next_followup_at and stage_now not in ("CLOSED", "DELIVERED")) else None}
    return {"lead_id": lead_id, "customer": j["customer"], "mobile": j["mobile"], "enquiry_no": j["enquiry_no"], "stage": j["stage"], "branch": j["branch"],
            "model": j["model"], "days_since": j["days_since"], "pba": pba, "cre": cre, "banner": stuck, "next_action": j.get("next_action"), "facts": facts, "events": seq}

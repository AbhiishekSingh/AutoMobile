"""GM 'PBA Reports' and 'CRE Reports': every heading of the GM requirement as a section with real numbers
(summary tables) or customer lists, built from one structure so the screen, Excel and PDF always match.

section = {"key", "title", "kind": "summary" | "customers", "columns": [{"key","label","num"?}], "rows": [...], "count"}
Cohort = leads enquired in the date range (after the filters), same as the GM dashboard."""
from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func, or_

from app.modules.cre_reports import service as cre_svc
from app.modules.final_review.models import FinalReview
from app.modules.gm import service as gm_svc
from app.modules.handoffs.models import InsuranceCase, RtoCase
from app.modules.leads import sla
from app.modules.leads.models import BikeModel, EnquiryStage as S, Lead, LeadFollowup, TestRide, TestRideStatus
from app.modules.leads.stages import cancelled_booking_condition, delivered_condition, invoiced_condition, sold_condition
from app.modules.owner import service as owner_svc
from app.modules.payments.models import Booking
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.targets.models import SalesTarget
from app.modules.users.models import AppUser, Branch, Role

_pct = gm_svc._pct
C = lambda key, label, num=False: {"key": key, "label": label, "num": num}
fmt = lambda d: d.strftime("%d-%m-%Y %H:%M") if isinstance(d, datetime) else (d.strftime("%d-%m-%Y") if d else "")
nice = lambda s: (s or "").replace("_", " ").title() if s else "-"


def section(key, title, kind, columns, rows, note=None, drill=None, view=None):
    """drill = {"scope": "pba|branch|model|cre", "cols": [column keys whose numbers open the customer list]}"""
    return {"key": key, "title": title, "kind": kind, "columns": columns, "rows": rows, "count": len(rows), "note": note, "drill": drill, "view": view}


def _total_row(label, rows, cols):
    t = {"name": label}
    for c in cols:
        t[c] = sum((r.get(c) or 0) for r in rows)
    return t


def _prices(db, ids):
    """Latest on-road price quoted to each lead (rejected / expired quotations ignored)."""
    out = {}
    if not ids: return out
    for lid, price in (db.query(Quotation.lead_id, Quotation.on_road_price)
                       .filter(Quotation.lead_id.in_(list(ids)), Quotation.status.notin_([QuotationStatus.REJECTED, QuotationStatus.EXPIRED]))
                       .order_by(Quotation.created_at.asc(), Quotation.quotation_id.asc()).all()):
        out[lid] = round(float(price))
    return out


V_DEFAULT = ["customer", "model", "price", "pba", "stage"]
V_PAY = ["customer", "model", "price", "paid", "outstanding"]
V_INS = ["customer", "model", "pba", "insurance"]
V_RTO = ["customer", "model", "pba", "rto"]
DRILL_VIEW = {"ins_pending": V_INS, "rto_pending": V_RTO}


# ============================== PBA REPORT ==============================
CUST_COLS = [C("enquiry_no", "Enquiry"), C("customer", "Customer"), C("phone", "Phone"), C("branch", "Branch"), C("pba", "PBA"), C("model", "Model"),
             C("price", "Bike price (Rs)", True), C("stage", "Stage"), C("booked_on", "Booked on"), C("payment", "Payment"), C("paid", "Paid (Rs)", True), C("outstanding", "Outstanding (Rs)", True),
             C("insurance", "Insurance"), C("rto", "RTO"), C("delivery", "Delivery")]


def pba_report(db, date_from, date_to, branch_id=None, pba_id=None, model_id=None, source=None,
               insurance_status=None, rto_status=None, delivery_status=None, drill=None):
    start, end, d1, d2 = cre_svc.window(date_from, date_to)
    perf = gm_svc.performance(db, d1, d2, branch_id, pba_id, None, model_id, source)
    base = gm_svc.cohort(db, start, end, branch_id, pba_id, model_id, source)
    leads = base.all()
    ids = {l.lead_id for l in leads}
    users = {u.user_id: u.full_name for u in db.query(AppUser).all()}
    bnames = {b.branch_id: b.name for b in db.query(Branch).all()}
    models = {m.id: m.name for m in db.query(BikeModel).all()}
    snap = {r["lead"].lead_id: r for r in owner_svc.sales_snapshot(db, branch_id) if r["lead"].lead_id in ids}
    booked = set(snap)
    invoiced = gm_svc._ids(base.filter(invoiced_condition(db)))
    delivered = gm_svc._ids(base.filter(delivered_condition(db)))
    cancelled = gm_svc._ids(base.filter(cancelled_booking_condition(db)))
    quo = {r[0] for r in db.query(Quotation.lead_id).filter(Quotation.lead_id.in_(ids or [-1]), Quotation.status != QuotationStatus.DRAFT).all()}
    tr = db.query(TestRide.lead_id, TestRide.status).filter(TestRide.lead_id.in_(ids or [-1])).all()
    tr_any, tr_done = {l for l, _ in tr}, {l for l, s in tr if s == TestRideStatus.COMPLETED}
    by_id = {l.lead_id: l for l in leads}
    prices = _prices(db, ids)

    def cust(l, booked_row=None):
        r = booked_row
        stage = l.enquiry_stage.value
        d = "DELIVERED" if l.lead_id in delivered else "PENDING"
        return {"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "phone": l.customer.phone,
                "branch": bnames.get(l.branch_id), "pba": users.get(l.assigned_user_id), "model": models.get(l.model_id), "price": (round(float(r["cost"])) if r and r.get("cost") is not None else prices.get(l.lead_id)), "stage": nice(stage),
                "booked_on": fmt(r["booking"].created_at) if r else "", "payment": nice(r["pay_status"]) if r else "-",
                "paid": round(float(r["paid"])) if r else 0, "outstanding": round(float(r["outstanding"] or 0)) if r else 0,
                "insurance": nice(r["insurance"]) if r else "-", "rto": nice(r["rto"]) if r else "-", "delivery": nice(d) if r else "-",
                "_ins": r["insurance"] if r else None, "_rto": r["rto"] if r else None, "_del": d if r else None}

    rows_b = [cust(by_id[i], snap[i]) for i in snap]
    # the requirement's filters on insurance / RTO / delivery apply to the customer lists
    def keep(r):
        return ((not insurance_status or r["_ins"] == insurance_status) and (not rto_status or r["_rto"] == rto_status)
                and (not delivery_status or r["_del"] == delivery_status))
    f = lambda rows: [{k: v for k, v in r.items() if not k.startswith("_")} for r in rows if keep(r)]
    booked_rows = {r["lead_id"]: r for r in rows_b}
    pick = lambda idset: f([booked_rows[i] for i in sorted(idset) if i in booked_rows])
    open_stage = set(owner_svc.ACTIVE)
    open_bk = {i for i in booked if i not in invoiced and by_id[i].enquiry_stage in open_stage}
    pend_del = {i for i in booked if by_id[i].enquiry_stage in open_stage}
    ins_pend = {i for i in pend_del if snap[i]["insurance"] != "COMPLETED"}
    ins_done = {i for i in booked if snap[i]["insurance"] == "COMPLETED"}
    rto_pend = {i for i in booked if by_id[i].enquiry_stage in owner_svc.RTO_OPEN and snap[i]["rto"] != "REGISTERED"}
    rto_done = {i for i in booked if snap[i]["rto"] == "REGISTERED"}
    plain = lambda idset: [{k: v for k, v in cust(by_id[i], snap.get(i)).items() if not k.startswith("_")} for i in sorted(idset)]
    if drill:
        scope, ident, metric = drill
        now0 = datetime.now()
        def inscope(l):
            if ident == "all": return True
            if scope == "pba": return l.assigned_user_id == (None if ident == "none" else int(ident))
            if scope == "branch": return l.branch_id == int(ident)
            if scope == "model": return l.model_id == (None if ident == "none" else int(ident))
            return True
        mine = {l.lead_id for l in leads if inscope(l)}
        pools = {"leads": mine, "contacted": {i for i in mine if by_id[i].first_contact_at}, "not_contacted": {i for i in mine if not by_id[i].first_contact_at},
                 "quotations": quo, "test_rides": tr_any, "test_rides_done": tr_done, "booked": booked, "invoiced": invoiced, "delivered": delivered,
                 "cancelled": cancelled, "ins_pending": ins_pend, "rto_pending": rto_pend,
                 "scheduled": {i for i in mine if by_id[i].enquiry_stage == S.OPEN and by_id[i].next_followup_at},
                 "overdue": {i for i in mine if by_id[i].enquiry_stage == S.OPEN and by_id[i].next_followup_at and by_id[i].next_followup_at < now0}}
        if metric not in pools: return {"title": "", "columns": CUST_COLS, "view": V_DEFAULT, "rows": []}
        return {"columns": CUST_COLS, "view": DRILL_VIEW.get(metric, V_PAY if metric == "payment" else V_DEFAULT), "rows": plain(pools[metric] & mine)}

    sections = []

    # 1. PBA-wise total leads
    pc = [C("name", "PBA"), C("branch", "Branch"), C("leads", "Total leads", True), C("contacted", "Contacted", True), C("sla_pct", "Contacted in 3 hrs %", True),
          C("quotations", "Quotations", True), C("test_rides", "Test rides", True), C("booked", "Booked", True), C("invoiced", "Invoiced", True),
          C("delivered", "Delivered", True), C("cancelled", "Cancelled", True), C("conversion_pct", "Conversion %", True)]
    tot = _total_row("TOTAL", perf["pba"], [c["key"] for c in pc[2:] if c["key"] not in ("sla_pct", "conversion_pct")])
    tot["branch"] = ""; tot["conversion_pct"] = _pct(tot["booked"], tot["leads"]); tot["sla_pct"] = _pct(sum(r["sla_green"] for r in perf["pba"]), tot["leads"])
    sections.append(section("pba_leads", "PBA-wise Total Leads", "summary", pc, [{**r, "_id": r["user_id"] if r["user_id"] is not None else "none"} for r in perf["pba"]] + [{**tot, "_id": "all"}],
                            drill={"scope": "pba", "cols": ["leads", "contacted", "quotations", "test_rides", "booked", "invoiced", "delivered", "cancelled"]}))

    # 2. Branch-wise
    br = defaultdict(lambda: defaultdict(int))
    for l in leads:
        b = br[bnames.get(l.branch_id, "-")]; b["leads"] += 1
        i = l.lead_id
        b["quotations"] += i in quo; b["booked"] += i in booked; b["invoiced"] += i in invoiced; b["delivered"] += i in delivered; b["cancelled"] += i in cancelled
        b["ins_pending"] += i in ins_pend; b["rto_pending"] += i in rto_pend
    brr = [{"name": k, **v, "conversion_pct": _pct(v["booked"], v["leads"])} for k, v in sorted(br.items())]
    bc = [C("name", "Branch"), C("leads", "Total leads", True), C("quotations", "Quotations", True), C("booked", "Booked", True), C("invoiced", "Invoiced", True),
          C("delivered", "Delivered", True), C("cancelled", "Cancelled", True), C("ins_pending", "Insurance pending", True), C("rto_pending", "RTO pending", True),
          C("conversion_pct", "Conversion %", True)]
    brt = _total_row("TOTAL", brr, [c["key"] for c in bc[1:-1]]); brt["conversion_pct"] = _pct(brt["booked"], brt["leads"])
    bid_by_name = {v: k for k, v in bnames.items()}
    sections.append(section("branch", "BRANCH WISE REPORT", "summary", bc, [{**r, "_id": bid_by_name.get(r["name"], 0)} for r in brr] + [{**brt, "_id": "all"}],
                            drill={"scope": "branch", "cols": ["leads", "quotations", "booked", "invoiced", "delivered", "cancelled", "ins_pending", "rto_pending"]}))

    # 3. Booking target vs achievement (monthly targets that fall in the range)
    m0, m1 = d1.replace(day=1), d2.replace(day=1)
    tq = db.query(SalesTarget.user_id, func.sum(SalesTarget.qty)).filter(SalesTarget.month >= m0, SalesTarget.month <= m1).group_by(SalesTarget.user_id).all()
    target = {u: int(q) for u, q in tq}
    ach = defaultdict(int)
    for (u, m), c in __import__("app.modules.targets.service", fromlist=["x"]).achieved(db, start, end).items():
        if (not pba_id or u == pba_id) and (not model_id or m == model_id):
            ach[u] += c
    pbas = [u for u in db.query(AppUser).filter(AppUser.role == Role.PBA, AppUser.is_active.is_(True)).order_by(AppUser.full_name).all()
            if (not pba_id or u.user_id == pba_id) and (not branch_id or u.branch_id == branch_id)]
    tr_rows = [{"name": u.full_name, "branch": bnames.get(u.branch_id), "target": target.get(u.user_id, 0), "achieved": ach.get(u.user_id, 0),
                "balance": max(target.get(u.user_id, 0) - ach.get(u.user_id, 0), 0),
                "pct": _pct(ach.get(u.user_id, 0), target.get(u.user_id, 0)) if target.get(u.user_id) else None} for u in pbas]
    tt = {"name": "TOTAL", "branch": "", "target": sum(r["target"] for r in tr_rows), "achieved": sum(r["achieved"] for r in tr_rows)}
    tt["balance"] = max(tt["target"] - tt["achieved"], 0); tt["pct"] = _pct(tt["achieved"], tt["target"]) if tt["target"] else None
    sections.append(section("target", "Booking Target vs Achievement", "summary",
                            [C("name", "PBA"), C("branch", "Branch"), C("target", "Target (bikes)", True), C("achieved", "Achieved (bookings)", True),
                             C("balance", "Balance", True), C("pct", "Achievement %", True)], tr_rows + [tt],
                            "Targets are the monthly targets set for the months in the date range; achievement counts bookings made in the range."))

    # 4. customer lists
    sections += [
        section("open_bookings", "Open Bookings", "customers", CUST_COLS, pick(open_bk), "Booked, invoice not yet raised, not delivered.", view=V_DEFAULT),
        section("booked", "Booked Vehicles", "customers", CUST_COLS, pick(booked), view=V_DEFAULT),
        section("invoiced", "Invoiced Vehicles", "customers", CUST_COLS, pick(invoiced & booked), view=V_DEFAULT),
        section("delivered", "Delivered Vehicles", "customers", CUST_COLS, pick(delivered & booked), view=V_DEFAULT),
        section("payment", "Booking Amount & Payment Status", "customers", CUST_COLS, pick(booked), "Paid and outstanding amount for every booked customer.", view=V_PAY),
        section("ins_pending", "Insurance Pending", "customers", CUST_COLS, pick(ins_pend), view=V_INS),
        section("ins_done", "Insurance Completed", "customers", CUST_COLS, pick(ins_done), view=V_INS),
        section("rto_pending", "RTO Pending", "customers", CUST_COLS, pick(rto_pend), view=V_RTO),
        section("rto_done", "RTO Completed", "customers", CUST_COLS, pick(rto_done), view=V_RTO),
        section("tr_sched", "Test Ride Scheduled", "customers", CUST_COLS, plain(tr_any), view=V_DEFAULT),
        section("tr_done", "Test Ride Completed", "customers", CUST_COLS, plain(tr_done), view=V_DEFAULT),
        section("quotations", "Quotations Shared", "customers", CUST_COLS, plain(quo), view=V_DEFAULT),
    ]

    # 5. follow-up calls and compliance per PBA
    now = datetime.now()
    calls = defaultdict(lambda: [0, 0])
    for uid, contacted in db.query(LeadFollowup.user_id, LeadFollowup.contacted).filter(
            LeadFollowup.lead_id.in_(ids or [-1]), LeadFollowup.created_at >= start, LeadFollowup.created_at < end).all():
        calls[uid][0] += 1; calls[uid][1] += 1 if contacted else 0
    fu = defaultdict(lambda: [0, 0])
    for l in leads:
        if l.enquiry_stage == S.OPEN and l.next_followup_at:
            fu[l.assigned_user_id][0] += 1
            fu[l.assigned_user_id][1] += 1 if l.next_followup_at < now else 0
    fr = []
    for uid in sorted(set(calls) | set(fu) | {r["user_id"] for r in perf["pba"]}, key=lambda u: users.get(u, "")):
        sched, over = fu[uid]
        fr.append({"_id": uid if uid is not None else "none", "name": users.get(uid, "Unassigned"), "calls": calls[uid][0], "connected": calls[uid][1], "scheduled": sched,
                   "overdue": over, "compliance": _pct(sched - over, sched) if sched else 100})
    sections.append(section("followups", "Follow-up Calls & Follow-up Compliance", "summary",
                            [C("name", "PBA"), C("calls", "Calls made", True), C("connected", "Calls connected", True), C("scheduled", "Open follow-ups scheduled", True),
                             C("overdue", "Overdue", True), C("compliance", "Follow-up compliance %", True)], fr,
                            "Compliance = open follow-ups that are not overdue / open follow-ups scheduled.", drill={"scope": "pba", "cols": ["scheduled", "overdue"]}))
    sections.append(section("cancelled", "Cancelled Bookings", "customers", CUST_COLS, plain(cancelled), view=V_DEFAULT))

    # 6. model-wise
    mw = defaultdict(lambda: defaultdict(int))
    for l in leads:
        m = mw[models.get(l.model_id, "Not selected")]; m["leads"] += 1
        m["booked"] += l.lead_id in booked; m["invoiced"] += l.lead_id in invoiced; m["delivered"] += l.lead_id in delivered; m["cancelled"] += l.lead_id in cancelled
    mt = {r[0]: int(r[1]) for r in db.query(BikeModel.name, func.sum(SalesTarget.qty)).join(SalesTarget, SalesTarget.model_id == BikeModel.id)
          .filter(SalesTarget.month >= m0, SalesTarget.month <= m1).group_by(BikeModel.name).all()}
    mr = [{"name": k, **v, "target": mt.get(k, 0), "pct": _pct(v["booked"], mt[k]) if mt.get(k) else None} for k, v in sorted(mw.items(), key=lambda x: -x[1]["booked"])]
    sections.append(section("model_wise", "Vehicle Model-wise Sales Achievement", "summary",
                            [C("name", "Model"), C("leads", "Enquiries", True), C("booked", "Booked", True), C("invoiced", "Invoiced", True), C("delivered", "Delivered", True),
                             C("cancelled", "Cancelled", True), C("target", "Target", True), C("pct", "Booked vs target %", True)],
                            [{**r, "_id": next((k for k, v in models.items() if v == r["name"]), "none")} for r in mr],
                            drill={"scope": "model", "cols": ["leads", "booked", "invoiced", "delivered", "cancelled"]}))
    sections.append(section("customer_status", "Customer-wise Booking Status", "customers", CUST_COLS, pick(booked), "Every booked customer with payment, insurance, RTO and delivery.", view=V_DEFAULT))
    sections.append(section("pending_delivery", "Pending Customer Deliveries", "customers", CUST_COLS, pick(pend_del), "Booked customers whose bike is not delivered yet.", view=V_DEFAULT))
    return {"kind": "pba", "title": "PBA Reports", "from": d1, "to": d2, "sections": sections,
            "options": {"branches": [{"id": k, "name": v} for k, v in bnames.items()], "pbas": perf["pba_options"], "models": perf["model_options"]}}


# ============================== CRE REPORT ==============================
LEAD_COLS = [C("enquiry_no", "Enquiry"), C("customer", "Customer"), C("mobile", "Mobile"), C("branch", "Branch"), C("pba", "PBA"), C("model", "Model"),
             C("price", "Bike price (Rs)", True), C("stage", "Stage"),
             C("opportunity", "Opportunity status"), C("disposition", "Disposition"), C("next_followup_at", "Next follow-up"), C("enquiry_at", "Enquiry date")]


V_LEAD = ["customer", "model", "price", "pba", "opportunity"]


def cre_report(db, date_from, date_to, branch_id=None, cre_id=None, source=None, opportunity_status_id=None, disposition_id=None, drill=None):
    start, end, d1, d2 = cre_svc.window(date_from, date_to)
    f = {"source": source, "opportunity_status_id": opportunity_status_id, "disposition_id": disposition_id}
    rep = cre_svc.report(db, d1, d2, cre_id=cre_id, branch_id=branch_id, f=f)
    rows = rep["rows"]
    users = {u.user_id: u.full_name for u in db.query(AppUser).all()}
    bnames = {b.branch_id: b.name for b in db.query(Branch).all()}
    bids = set()
    for c in cre_svc.cres(db):
        if not cre_id or c.user_id == cre_id:
            bids |= {b for b in c.branch_ids if not branch_id or b == branch_id}
    bids = list(bids)
    base = cre_svc.lead_query(db, bids, start, end, f)
    now = datetime.now()

    mnames = {m.id: m.name for m in db.query(BikeModel).all()}

    def enrich(rs):
        pr = _prices(db, [r["lead_id"] for r in rs])
        mid = dict(db.query(Lead.lead_id, Lead.model_id).filter(Lead.lead_id.in_([r["lead_id"] for r in rs] or [-1])).all())
        for r in rs:
            r["model"] = mnames.get(mid.get(r["lead_id"]), "-"); r["price"] = pr.get(r["lead_id"])
        return rs

    def lrows(q, limit=1000):
        return enrich([{"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "mobile": l.customer.phone, "branch": bnames.get(l.branch_id),
                 "pba": users.get(l.assigned_user_id), "stage": nice(l.enquiry_stage.value), "opportunity": l.opportunity.name if l.opportunity else "-",
                 "disposition": l.current_disposition.name if l.current_disposition else "-", "next_followup_at": fmt(l.next_followup_at), "enquiry_at": fmt(l.enquiry_at)}
                for l in q.order_by(Lead.next_followup_at.asc().nullslast(), Lead.lead_id.desc()).limit(limit).all()])
    kind = lambda k: enrich([{**r, "stage": nice(r["stage"]), "opportunity": r["opportunity"] or "-", "disposition": r["disposition"] or "-",
                       "mobile": r["mobile"], "next_followup_at": fmt(r["next_followup_at"]), "enquiry_at": fmt(r["enquiry_at"])}
                      for r in cre_svc.lead_list(db, k, bids, start, end, f, 1000)])
    tot = lambda keys, label="TOTAL": _total_row(label, rows, keys)
    if drill:
        _scope, ident, metric = drill
        if ident != "all":
            bids = [b for c in cre_svc.cres(db) if c.user_id == int(ident) for b in c.branch_ids if not branch_id or b == branch_id]
            cre_ids_d = [int(ident)]
        else:
            cre_ids_d = [r["cre_id"] for r in rows]
        base = cre_svc.lead_query(db, bids, start, end, f)
        leads_d = base.all(); idl = [l.lead_id for l in leads_d]; byid = {l.lead_id: l for l in leads_d}
        allids = set(idl)
        tr = db.query(TestRide.lead_id, TestRide.status).filter(TestRide.lead_id.in_(idl or [-1])).all()
        quo = {r[0] for r in db.query(Quotation.lead_id).filter(Quotation.lead_id.in_(idl or [-1]), Quotation.status != QuotationStatus.DRAFT).all()}
        booked = cre_svc._ids(base.filter(sold_condition(db))); delivered = cre_svc._ids(base.filter(delivered_condition(db)))
        contacted = {i for i in allids if byid[i].first_contact_at}
        interest = cre_svc._ids(base.filter(or_(Lead.showroom_visit.in_(("YES", "PLANNED")), Lead.test_ride_interest.in_(("YES", "PLANNED")))))
        tr_leads = {l for l, _ in tr}
        called = db.query(LeadFollowup.lead_id, LeadFollowup.contacted).filter(LeadFollowup.user_id.in_(cre_ids_d or [-1]), LeadFollowup.lead_id.in_(idl or [-1]),
                                                                              LeadFollowup.created_at >= start, LeadFollowup.created_at < end).all()
        openf = {i for i in allids if byid[i].enquiry_stage == S.OPEN and byid[i].next_followup_at}
        pools = {"total": allids, "contacted": contacted, "not_contacted": allids - contacted,
                 "qualified": (contacted & (interest | tr_leads | quo)) | (contacted & booked), "tr_booked": tr_leads,
                 "tr_completed": {l for l, s_ in tr if s_ == TestRideStatus.COMPLETED}, "quotations": quo, "booked": booked, "delivered": delivered,
                 "lost": cre_svc._ids(base.filter(Lead.enquiry_stage == S.CLOSED, ~sold_condition(db), ~cancelled_booking_condition(db))),
                 "pending": openf, "overdue": {i for i in openf if byid[i].next_followup_at < now},
                 "calls": {l for l, _ in called}, "calls_connected": {l for l, c_ in called if c_}, "customers_contacted": {l for l, c_ in called if c_}}
        pools["not_connected"] = pools["calls"] - pools["calls_connected"]
        return {"columns": LEAD_COLS, "view": V_LEAD, "rows": lrows(base.filter(Lead.lead_id.in_(list(pools.get(metric, set())) or [-1])))}
    sections = []

    c1 = [C("name", "CRE"), C("branches", "Branches"), C("total", "Total leads", True), C("contacted", "Contacted", True), C("qualified", "Qualified", True),
          C("tr_booked", "Test ride booked", True), C("quotations", "Quotations", True), C("booked", "Booked", True), C("delivered", "Delivered", True),
          C("lost", "Lost", True), C("conversion_pct", "Conversion %", True)]
    flat = [{**r, "branches": ", ".join(r["branches"]), "_id": r["cre_id"]} for r in rows]
    t = tot([c["key"] for c in c1[2:-1]]); t["branches"] = ""; t["conversion_pct"] = _pct(t["booked"], t["total"])
    t["_id"] = "all"
    sections.append(section("cre_leads", "CRE-wise Total Leads", "summary", c1, flat + [t], drill={"scope": "cre", "cols": ["total", "contacted", "qualified", "tr_booked", "quotations", "booked", "delivered", "lost"]}))

    c2 = [C("name", "CRE"), C("calls", "Calls made", True), C("calls_connected", "Calls completed (connected)", True), C("customers_contacted", "Customers contacted", True),
          C("pending", "Follow-up pending", True), C("overdue", "Overdue", True), C("followup_completion_pct", "Follow-up completion %", True)]
    t = tot([c["key"] for c in c2[1:-1]]); t["_id"] = "all"; t["followup_completion_pct"] = _pct(t["calls_connected"], t["calls_connected"] + t["pending"])
    sections.append(section("followup_report", "Customer Follow-up Reports", "summary", c2, flat + [t],
                            "Completion % = connected calls / (connected calls + follow-ups still pending).",
                            drill={"scope": "cre", "cols": ["calls", "calls_connected", "customers_contacted", "pending", "overdue"]}))
    c3 = [C("name", "CRE"), C("calls", "Calls made", True), C("calls_connected", "Calls completed", True), C("not_connected", "Not connected", True)]
    r3 = [{**r, "not_connected": r["calls"] - r["calls_connected"]} for r in flat]
    sections.append(section("calls", "Calls Completed", "summary", c3, r3 + [{**_total_row("TOTAL", r3, ["calls", "calls_connected", "not_connected"]), "_id": "all"}],
                            drill={"scope": "cre", "cols": ["calls", "calls_connected", "not_connected"]}))
    sections.append(section("pending", "Follow-up Pending", "customers", LEAD_COLS, kind("pending"), view=V_LEAD))
    sections.append(section("overdue", "Overdue Follow-ups", "customers", LEAD_COLS, kind("overdue"), view=V_LEAD))
    c4 = [C("name", "CRE"), C("total", "Total leads", True), C("contacted", "Contacted", True), C("not_contacted", "Not contacted yet", True), C("contacted_pct", "Contacted %", True)]
    r4 = [{**r, "not_contacted": r["total"] - r["contacted"], "contacted_pct": _pct(r["contacted"], r["total"])} for r in flat]
    t = _total_row("TOTAL", r4, ["total", "contacted", "not_contacted"]); t["contacted_pct"] = _pct(t["contacted"], t["total"])
    t["_id"] = "all"
    sections.append(section("contacted", "Customer Contacted Status", "summary", c4, r4 + [t], drill={"scope": "cre", "cols": ["total", "contacted", "not_contacted"]}))

    # remarks & dispositions: the calls CREs logged in the range
    cre_ids = [r["cre_id"] for r in rows]
    fl = (db.query(LeadFollowup).join(Lead, Lead.lead_id == LeadFollowup.lead_id)
          .filter(LeadFollowup.user_id.in_(cre_ids or [-1]), LeadFollowup.created_at >= start, LeadFollowup.created_at < end, Lead.branch_id.in_(bids or [-1]))
          .order_by(LeadFollowup.created_at.desc()).limit(1000).all())
    rem = [{"lead_id": x.lead_id, "when": fmt(x.created_at), "enquiry_no": x.lead.enquiry_no, "customer": x.lead.customer.full_name, "cre": users.get(x.user_id),
            "contacted": "Yes" if x.contacted else "No", "disposition": x.disposition.name if x.disposition else "-",
            "opportunity": x.opportunity.name if x.opportunity else "-", "remark": x.remark or "", "next": fmt(x.next_followup_at)} for x in fl]
    sections.append(section("remarks", "Customer Remarks & Dispositions", "customers",
                            [C("when", "Date"), C("enquiry_no", "Enquiry"), C("customer", "Customer"), C("cre", "CRE"), C("contacted", "Contacted"), C("disposition", "Disposition"),
                             C("opportunity", "Opportunity status"), C("remark", "Remark"), C("next", "Next follow-up")], rem,
                            view=["when", "customer", "cre", "disposition", "remark"]))
    trk = ([{"group": "Opportunity status", "name": o["name"], "count": o["count"]} for o in rep["opportunity"]]
           + [{"group": "Disposition", "name": o["name"], "count": o["count"]} for o in rep["disposition"]])
    sections.append(section("tracking", "Customer Status Tracking", "summary", [C("group", "Type"), C("name", "Status"), C("count", "Customers", True)], trk,
                            "How the leads in this range are spread over opportunity status and disposition."))
    sections.append(section("tr_sched", "Test Ride Follow-up — Scheduled", "customers", LEAD_COLS, kind("tr_scheduled"), view=V_LEAD))
    sections.append(section("tr_done", "Test Ride Follow-up — Completed", "customers", LEAD_COLS, kind("tr_completed"), view=V_LEAD))
    fb = [{"lead_id": x.lead_id, "when": fmt(x.created_at), "enquiry_no": x.lead.enquiry_no, "customer": x.lead.customer.full_name, "cre": users.get(x.user_id),
           "source": "Follow-up call", "feedback": x.customer_feedback} for x in fl if x.customer_feedback]
    try:
        for r in (db.query(FinalReview).join(Lead, Lead.lead_id == FinalReview.lead_id)
                  .filter(Lead.branch_id.in_(bids or [-1]), FinalReview.created_at >= start, FinalReview.created_at < end).limit(500).all()):
            fb.append({"lead_id": r.lead_id, "when": fmt(r.created_at), "enquiry_no": r.lead.enquiry_no, "customer": r.lead.customer.full_name,
                       "cre": users.get(getattr(r, "reviewed_by_user_id", None)), "source": "Final review", "feedback": r.customer_feedback})
    except Exception:
        pass
    sections.append(section("feedback", "Customer Satisfaction / Feedback", "customers",
                            [C("when", "Date"), C("enquiry_no", "Enquiry"), C("customer", "Customer"), C("cre", "CRE"), C("source", "Source"), C("feedback", "Customer feedback")], fb))
    closed = base.filter(Lead.enquiry_stage == S.CLOSED)
    sections.append(section("closed", "Closed Leads", "customers", LEAD_COLS, lrows(closed), "All leads closed in this range (sold-and-closed, cancelled and lost).", view=V_LEAD))
    sections.append(section("lost", "Lost Leads", "customers", LEAD_COLS, kind("lost"), view=V_LEAD))
    fut = [o.id for o in db.query(__import__("app.modules.leads.models", fromlist=["x"]).OpportunityStatus).all() if "FUTURE" in (o.name or "").upper()]
    fq = base.filter(Lead.enquiry_stage == S.OPEN, or_(Lead.opportunity_status_id.in_(fut or [-1]), Lead.next_followup_at > now + timedelta(days=7)))
    sections.append(section("future", "Future Leads", "customers", LEAD_COLS, lrows(fq), "Open leads marked 'Future' or with the next follow-up more than 7 days away.", view=V_LEAD))
    c5 = [C("name", "CRE"), C("total", "Total leads", True), C("tr_completed", "Test ride done", True), C("quotations", "Quotations", True), C("booked", "Booked", True),
          C("delivered", "Delivered", True), C("conversion_pct", "Lead conversion %", True), C("tr_completion_pct", "Test ride completion %", True)]
    t = tot([c["key"] for c in c5[1:6]]); t["conversion_pct"] = _pct(t["booked"], t["total"]); t["tr_completion_pct"] = _pct(t["tr_completed"], sum(r["tr_scheduled"] for r in rows))
    t["_id"] = "all"
    sections.append(section("conversion", "Lead Conversion Ratio", "summary", c5, flat + [t], drill={"scope": "cre", "cols": ["total", "tr_completed", "quotations", "booked", "delivered"]}))
    return {"kind": "cre", "title": "CRE Reports", "from": d1, "to": d2, "sections": sections,
            "options": {**rep["options"]}}


# ============================== GM RTO / ATW lists ==============================
def rto_list(db, status=None):
    q = db.query(RtoCase)
    if status in ("PENDING", "IN_PROCESS", "REGISTERED"):
        q = q.filter(RtoCase.status == status)
    out = []
    for r in q.order_by(RtoCase.updated_at.desc()).all():
        l = db.get(Lead, r.lead_id)
        if not l: continue
        out.append({"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "branch": l.branch.name if l.branch else None,
                    "status": r.status, "registration_type": r.registration_type, "registration_no": r.registration_no,
                    "registration_date": r.registration_date.isoformat() if r.registration_date else None,
                    "delivery_date": r.delivery_date.isoformat() if r.delivery_date else None, "since": r.created_at})
    return out


def atw_list(db, status=None):
    from app.modules.handoffs.models import AtwApproval
    q = db.query(AtwApproval)
    if status in ("PENDING", "APPROVED", "REJECTED"):
        q = q.filter(AtwApproval.status == status)
    out = []
    for a in q.order_by(AtwApproval.requested_at.desc()).all():
        l = db.get(Lead, a.lead_id)
        if not l: continue
        out.append({"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "branch": l.branch.name if l.branch else None,
                    "status": a.status, "model_name": a.model_name, "chassis_no": a.chassis_no,
                    "requested_by": a.requested_by.full_name if a.requested_by else None, "requested_at": a.requested_at,
                    "decided_by": a.decided_by.full_name if a.decided_by else None, "decided_at": a.decided_at, "note": a.decision_note})
    return out

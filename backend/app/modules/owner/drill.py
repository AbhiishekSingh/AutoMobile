"""The customers behind a dashboard number: card, chart slice or bar.

One list shape for everything: [{lead_id, enquiry_no, customer, phone, branch, pba, cre, stage, model, detail, since}].
Every metric uses the SAME rule as the number on the dashboard, so a card that says 11 always opens 11 customers.
Stock cards are vehicles, not customers, so they still open the Stock page.
"""
from collections import Counter, defaultdict
from datetime import datetime, time, timedelta

from sqlalchemy import func

from app.core.database import now_ist
from app.modules.handoffs.models import AtwApproval, InsuranceCase, RtoCase
from app.modules.leads.models import BikeModel, EnquiryStage as S, Lead, LeadFollowup, TestRide, TestRideStatus
from app.modules.leads.stages import sold_condition
from app.modules.owner import home as home_svc
from app.modules.owner import service as svc
from app.modules.payments.models import Booking, Payment
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.users.models import AppUser, Branch, Role

TR = {"tr_all": None, "tr_completed": TestRideStatus.COMPLETED, "tr_booked": TestRideStatus.BOOKED,
      "tr_rescheduled": TestRideStatus.RESCHEDULED, "tr_cancelled": TestRideStatus.CANCELLED}
TITLES = {"tr_all": "Test rides", "tr_completed": "Test rides — Completed", "tr_booked": "Test rides — Booked", "tr_rescheduled": "Test rides — Rescheduled",
          "tr_cancelled": "Test rides — Cancelled", "tr_riders": "Enquiries that got a test ride", "tr_converted": "Test ride done, then booked",
          "enquiries": "Enquiries", "ins_pending": "Insurance — pending", "ins_done": "Insurance — completed", "ins_expiring": "Insurance — policies expiring in 30 days",
          "rto_pending": "RTO — pending", "rto_done": "RTO — registered", "atw_pending": "ATW — waiting for the Owner", "atw_approved": "ATW — approved",
          "acc_dues": "Accounts — outstanding", "acc_collected": "Accounts — collected", "cancelled": "Cancelled bookings",
          "followups": "Follow-ups due today", "quotes": "Quotations shared today", "booked": "Booked", "invoiced": "Invoiced", "delivered": "Delivered", "open": "Open bookings"}
METRICS = set(TITLES)


def _cre_map(db, ids):
    """Lead -> the CRE who called it most (same rule as Lead Reports)."""
    if not ids: return {}
    cre = {u.user_id: u.full_name for u in db.query(AppUser).filter(AppUser.role == Role.CRE).all()}
    c = defaultdict(Counter)
    for lid, uid in db.query(LeadFollowup.lead_id, LeadFollowup.user_id).filter(LeadFollowup.lead_id.in_(list(ids))).all():
        if uid in cre: c[lid][uid] += 1
    return {lid: cre[k.most_common(1)[0][0]] for lid, k in c.items()}


def drill(db, metric, period, anchor, branch_id=None, model=None, limit=500):
    if metric not in METRICS:
        raise ValueError("Unknown metric")
    start, end, _ = svc.window(period, anchor)
    s, e = svc._dt(start), svc._dt(end)
    names = {u.user_id: u.full_name for u in db.query(AppUser).all()}
    bnames = {b.branch_id: b.name for b in db.query(Branch).all()}
    out = []          # (Lead, detail, since)
    fmt = lambda d: d.strftime("%d %b") if d else ""
    bf = lambda q: q.filter(Lead.branch_id == branch_id) if branch_id else q

    if metric in ("booked", "invoiced", "delivered", "open"):
        r = home_svc.customers(db, metric, period, anchor, branch_id, limit)
        leads = {l.lead_id: l for l in db.query(Lead).filter(Lead.lead_id.in_([x["lead_id"] for x in r["rows"]] or [-1])).all()}
        if model: r["rows"] = [x for x in r["rows"] if (x.get("model") or "") == model]
        return _finish(db, metric, r["rows"], model)

    if metric == "tr_riders":      # same rule as the card: enquiries IN THE PERIOD that got any test ride
        q = bf(db.query(Lead).filter(Lead.enquiry_at >= s, Lead.enquiry_at < e, Lead.lead_id.in_(db.query(TestRide.lead_id))))
        if model: q = q.filter(Lead.lead_id.in_(db.query(TestRide.lead_id).join(BikeModel, BikeModel.id == TestRide.model_id).filter(BikeModel.name == model)))
        out = [(l, f"Enquiry {fmt(l.enquiry_at)} · {len(l.test_rides)} test ride{'s' if len(l.test_rides) != 1 else ''}", l.enquiry_at) for l in q.order_by(Lead.enquiry_at.desc()).all()]
    elif metric in TR or metric == "tr_converted":
        when = func.coalesce(TestRide.scheduled_at, TestRide.created_at)
        q = bf(db.query(Lead, TestRide).join(TestRide, TestRide.lead_id == Lead.lead_id).filter(when >= s, when < e))
        if metric == "tr_converted":
            q = q.filter(TestRide.status == TestRideStatus.COMPLETED, Lead.lead_id.in_(db.query(Booking.lead_id)))
        elif TR.get(metric):
            q = q.filter(TestRide.status == TR[metric])
        if model: q = q.join(BikeModel, BikeModel.id == TestRide.model_id).filter(BikeModel.name == model)
        seen = set()
        for l, t in q.order_by(when.desc()).all():
            if metric == "tr_converted":
                if l.lead_id in seen: continue
                seen.add(l.lead_id)
            out.append((l, f"{t.status.value.title()} · {fmt(t.scheduled_at or t.created_at)}" + (f" · {t.model.name}" if t.model else ""), t.scheduled_at or t.created_at))
    elif metric == "enquiries":
        q = bf(db.query(Lead).filter(Lead.enquiry_at >= s, Lead.enquiry_at < e))
        if model: q = q.join(BikeModel, BikeModel.id == Lead.model_id).filter(BikeModel.name == model)
        out = [(l, f"Enquiry on {fmt(l.enquiry_at)}", l.enquiry_at) for l in q.order_by(Lead.enquiry_at.desc()).all()]
    elif metric in ("ins_pending", "rto_pending", "acc_dues"):
        snap = svc.sales_snapshot(db, branch_id)
        for r in snap:
            l, st = r["lead"], r["stage"]
            if metric == "ins_pending" and st in svc.ACTIVE and r["insurance"] != "COMPLETED":
                out.append((l, f"Insurance {str(r['insurance']).title()} · booked {fmt(r['booking'].created_at)}", r["booking"].created_at))
            elif metric == "rto_pending" and st in svc.RTO_OPEN and r["rto"] != "REGISTERED":
                out.append((l, f"RTO {str(r['rto']).title()} · booked {fmt(r['booking'].created_at)}", r["booking"].created_at))
            elif metric == "acc_dues" and r["pay_status"] != "PAID" and (r["outstanding"] or 0) > 0:
                out.append((l, f"Balance ₹{round(float(r['outstanding'])):,} of ₹{round(float(r['cost'] or 0)):,}", r["booking"].created_at))
        out.sort(key=lambda x: x[2] or datetime.max)
    elif metric == "ins_done":
        q = bf(db.query(Lead, InsuranceCase).join(InsuranceCase, InsuranceCase.lead_id == Lead.lead_id).filter(InsuranceCase.completed_at >= s, InsuranceCase.completed_at < e))
        out = [(l, f"Insurance completed {fmt(c.completed_at)}", c.completed_at) for l, c in q.order_by(InsuranceCase.completed_at.desc()).all()]
    elif metric == "ins_expiring":
        today = now_ist().date()
        q = bf(db.query(Lead, InsuranceCase).join(InsuranceCase, InsuranceCase.lead_id == Lead.lead_id).filter(
            InsuranceCase.policy_expiry >= today, InsuranceCase.policy_expiry <= today + timedelta(days=30), InsuranceCase.policy_status == "ACTIVE"))
        out = [(l, f"Policy expires {fmt(c.policy_expiry)}", None) for l, c in q.order_by(InsuranceCase.policy_expiry).all()]
    elif metric == "rto_done":
        q = bf(db.query(Lead, RtoCase).join(RtoCase, RtoCase.lead_id == Lead.lead_id).filter(RtoCase.status == "REGISTERED", RtoCase.registration_date >= start, RtoCase.registration_date < end))
        out = [(l, f"Registered {fmt(c.registration_date)}" + (f" · {c.registration_no}" if c.registration_no else ""), None) for l, c in q.order_by(RtoCase.registration_date.desc()).all()]
    elif metric in ("atw_pending", "atw_approved"):
        q = bf(db.query(Lead, AtwApproval).join(AtwApproval, AtwApproval.lead_id == Lead.lead_id))
        if metric == "atw_pending": q = q.filter(AtwApproval.status == "PENDING")
        else: q = q.filter(AtwApproval.status == "APPROVED", AtwApproval.decided_at >= s, AtwApproval.decided_at < e)
        out = [(l, (f"Waiting since {fmt(a.requested_at)}" if metric == "atw_pending" else f"Approved {fmt(a.decided_at)}") + (f" · {a.model_name}" if a.model_name else ""), a.requested_at) for l, a in q.all()]
    elif metric == "acc_collected":
        q = bf(db.query(Lead, func.sum(Payment.amount)).join(Payment, Payment.lead_id == Lead.lead_id).filter(Payment.payment_date >= start, Payment.payment_date < end).group_by(Lead.lead_id))
        out = [(l, f"Collected ₹{round(float(a or 0)):,} in this period", None) for l, a in q.all()]
    elif metric == "cancelled":
        q = bf(db.query(Lead, Booking).join(Booking, Booking.lead_id == Lead.lead_id).filter(~sold_condition(db), Booking.created_at >= s, Booking.created_at < e))
        out = [(l, f"Booking {b.booking_no} cancelled", b.created_at) for l, b in q.all()]
    elif metric == "followups":
        t0 = datetime.combine(now_ist().date(), time.min)
        q = bf(db.query(Lead).filter(Lead.next_followup_at >= t0, Lead.next_followup_at < t0 + timedelta(days=1), Lead.enquiry_stage == S.OPEN))
        out = [(l, f"Follow-up at {l.next_followup_at:%I:%M %p}", l.next_followup_at) for l in q.order_by(Lead.next_followup_at).all()]
    elif metric == "quotes":
        t0 = datetime.combine(now_ist().date(), time.min)
        q = bf(db.query(Lead, Quotation).join(Quotation, Quotation.lead_id == Lead.lead_id).filter(
            Quotation.status.in_([QuotationStatus.SHARED, QuotationStatus.ACCEPTED]), Quotation.updated_at >= t0, Quotation.updated_at < t0 + timedelta(days=1)))
        out = [(l, f"Quotation ₹{round(float(x.on_road_price)):,}", x.updated_at) for l, x in q.all()]

    rows = []
    for l, detail, since in out[:limit]:
        r = svc._row(l, names, bnames, detail, since)
        r["model"] = l.model.name if l.model else None
        rows.append(r)
    return _finish(db, metric, rows, model, len(out))


def _finish(db, metric, rows, model, total=None):
    cre = _cre_map(db, [r["lead_id"] for r in rows])
    for r in rows:
        r["cre"] = cre.get(r["lead_id"])
    title = TITLES[metric] + (f" — {model}" if model else "")
    return {"metric": metric, "label": title, "total": total if total is not None else len(rows), "rows": rows}

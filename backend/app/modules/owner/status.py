"""Owner: complete customer status tracking (live, all branches).

Journey: BOOKED -> PAYMENT + INVOICE DETAILS -> INSURANCE -> RTO -> DELIVERED.
Groups the Owner can identify (a customer sits in the group for the step he is waiting at):
  payment    open booking with less paid than the on-road price (can overlap with the others)
  invoicing  stage BOOKED          (invoice details not entered yet)
  insurance  stage INVOICED        (insurance not done yet)
  rto        stage INSURANCE_DONE  (RTO not done yet)
  delivery   stage RTO_DONE        (bike not delivered yet)
  cancelled  booking cancelled (closed after booking, never delivered)
"""
from decimal import Decimal

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.database import now_ist
from app.modules.leads import stages as st
from app.modules.leads.models import EnquiryStage as S, Lead, StageHistory
from app.modules.payments.models import Booking, Payment
from app.modules.quotations.models import Quotation
from app.modules.users.models import AppUser

GROUPS = [("payment", "Pending payment", "Booked, but the full amount is not paid"),
          ("invoicing", "Pending invoicing", "Booked, invoice details not entered yet"),
          ("insurance", "Pending insurance", "Invoiced, insurance not done yet"),
          ("rto", "Pending RTO", "Insurance done, RTO not done yet"),
          ("delivery", "Pending delivery", "RTO done, bike not delivered yet"),
          ("cancelled", "Cancelled bookings", "Booking cancelled before delivery")]
STAGE_OF = {"invoicing": S.BOOKED, "insurance": S.INVOICED, "rto": S.INSURANCE_DONE, "delivery": S.RTO_DONE}
# the stage a customer entered when he started waiting in each group
ENTERED = {"invoicing": S.BOOKED.value, "insurance": S.INVOICED.value, "rto": S.INSURANCE_DONE.value,
           "delivery": S.RTO_DONE.value, "cancelled": S.CLOSED.value}
IDX = {S.BOOKED: 0, S.INVOICED: 1, S.INSURANCE_DONE: 2, S.RTO_DONE: 3, S.DELIVERED: 4}


def _paid_sq(db):
    return db.query(Payment.lead_id.label("lead_id"), func.coalesce(func.sum(Payment.amount), 0).label("paid")).group_by(Payment.lead_id).subquery()


def _query(db: Session, key: str, branch_id=None):
    q = db.query(Lead)
    if branch_id:
        q = q.filter(Lead.branch_id == branch_id)
    if key == "payment":
        paid = _paid_sq(db)
        return (q.filter(Lead.enquiry_stage.in_(st.OPEN_BOOKING_STAGES))
                .join(Booking, Booking.lead_id == Lead.lead_id)
                .outerjoin(Quotation, Quotation.quotation_id == Booking.quotation_id)
                .outerjoin(paid, paid.c.lead_id == Lead.lead_id)
                .filter(or_(Quotation.on_road_price.is_(None), func.coalesce(paid.c.paid, 0) < Quotation.on_road_price)))
    if key == "cancelled":
        return q.filter(st.cancelled_booking_condition(db))
    return q.filter(Lead.enquiry_stage == STAGE_OF[key])


def _entered(db, stage_value, lead_ids):
    if not lead_ids:
        return {}
    return dict(db.query(StageHistory.lead_id, func.max(StageHistory.changed_at))
                .filter(StageHistory.to_stage == stage_value, StageHistory.lead_id.in_(lead_ids)).group_by(StageHistory.lead_id).all())


def _since(db, key, leads):
    ids = [l.lead_id for l in leads]
    if key == "payment":
        return dict(db.query(Booking.lead_id, Booking.created_at).filter(Booking.lead_id.in_(ids or [0])).all())
    return _entered(db, ENTERED[key], ids)


def _tone(hours):
    return "red" if hours >= 72 else "orange" if hours >= 24 else "green"


def _hrs(since, now):
    return round((now - since).total_seconds() / 3600, 1) if since else None


def tracking(db: Session, branch_id=None, group=None, limit=500):
    now = now_ist()
    out = []
    for key, label, hint in GROUPS:
        q = _query(db, key, branch_id)
        count = q.count()
        oldest = None
        if key != "cancelled" and count:
            ids = [r[0] for r in q.with_entities(Lead.lead_id).all()]
            since = (dict(db.query(Booking.lead_id, Booking.created_at).filter(Booking.lead_id.in_(ids)).all()) if key == "payment"
                     else _entered(db, ENTERED[key], ids))
            hs = [_hrs(v, now) for v in since.values() if v]
            oldest = max(hs) if hs else None
        people = [l.customer.full_name for l in q.order_by(Lead.lead_id.desc()).limit(3).all()] if count else []
        out.append({"key": key, "label": label, "hint": hint, "count": count, "oldest_hours": oldest, "people": people,
                    "tone": "grey" if key == "cancelled" else (_tone(oldest) if oldest is not None else "green")})
    res = {"groups": out, "as_of": now, "list": None}
    if group:
        if group not in [g[0] for g in GROUPS]:
            raise ValueError("Unknown group")
        res["list"] = _list(db, group, branch_id, limit, now)
    return res


def _list(db, key, branch_id, limit, now):
    q = _query(db, key, branch_id)
    total = q.count()
    leads = q.order_by(Lead.lead_id.desc()).limit(limit).all()
    ids = [l.lead_id for l in leads] or [0]
    since = _since(db, key, leads)
    book = {b.lead_id: b for b in db.query(Booking).filter(Booking.lead_id.in_(ids)).all()}
    paid = dict(db.query(Payment.lead_id, func.sum(Payment.amount)).filter(Payment.lead_id.in_(ids)).group_by(Payment.lead_id).all())
    cost = {}
    for b in book.values():
        qt = db.get(Quotation, b.quotation_id) if b.quotation_id else None
        cost[b.lead_id] = Decimal(qt.on_road_price) if qt else None
    pids = list({l.assigned_user_id for l in leads if l.assigned_user_id}) or [0]
    names = {u.user_id: u.full_name for u in db.query(AppUser).filter(AppUser.user_id.in_(pids)).all()}
    from_stage = {}
    if key == "cancelled":
        for lid, fs in db.query(StageHistory.lead_id, StageHistory.from_stage).filter(StageHistory.lead_id.in_(ids), StageHistory.to_stage == S.CLOSED.value) \
                .order_by(StageHistory.changed_at).all():
            from_stage[lid] = fs
    rows = []
    for l in leads:
        b = book.get(l.lead_id)
        p, c = Decimal(paid.get(l.lead_id) or 0), cost.get(l.lead_id)
        i = IDX.get(l.enquiry_stage, -1)
        pay_done = c is not None and p >= c
        tracker = [{"key": "booked", "label": "Booked", "state": "done"},
                   {"key": "payment", "label": "Payment", "state": "done" if pay_done else "current"},
                   {"key": "invoiced", "label": "Invoiced", "state": "done" if i >= 1 else "current" if i == 0 else "todo"},
                   {"key": "insurance", "label": "Insurance", "state": "done" if i >= 2 else "current" if i == 1 else "todo"},
                   {"key": "rto", "label": "RTO", "state": "done" if i >= 3 else "current" if i == 2 else "todo"},
                   {"key": "delivered", "label": "Delivered", "state": "done" if i >= 4 else "current" if i == 3 else "todo"}]
        sv = since.get(l.lead_id)
        rows.append({"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer": l.customer.full_name, "mobile": l.customer.phone,
                     "model": l.model.name if l.model else None, "branch": l.branch.name if l.branch else None,
                     "pba": names.get(l.assigned_user_id), "booked_at": b.created_at if b else None,
                     "since": sv, "waiting_hours": _hrs(sv, now), "paid": float(p), "total": float(c) if c is not None else None,
                     "tracker": None if key == "cancelled" else tracker,
                     "cancelled_from": (from_stage.get(l.lead_id) or "").replace("_", " ").title() or None})
    rows.sort(key=lambda r: -(r["waiting_hours"] or 0))
    g = next(x for x in GROUPS if x[0] == key)
    return {"key": key, "label": g[1], "hint": g[2], "total": total, "rows": rows}

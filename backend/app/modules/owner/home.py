"""Home dashboard for the Owner, Admin and GM: a summary of every page in their sidebar.

  tracker   Open bookings (live, not yet delivered), Booked / Invoiced / Delivered (events inside the chosen period)
  today     follow-ups due today, quotations shared today
  targets   model-wise target vs achieved, the sales donut and the year line (Owner / Admin)
  approvals pending Initial / Final / Special case, approved today, longest waiting (Owner / Admin)
  cards     one small summary per sidebar page (Owner / Admin: all, GM: the lighter set)
  admin     Users, Sync failures, Activity log (Admin only)

Every section is built on its own and wrapped in _safe(): if one section fails the others still load and the page
simply leaves that card out (the error goes to the server log).
"""
import logging
from datetime import date, datetime, time, timedelta

from sqlalchemy import exists, extract, func
from sqlalchemy.orm import Session

from app.core.database import now_ist
from app.modules.audit.models import AuditLog
from app.modules.handoffs.models import AtwApproval, InsuranceCase, OwnerApproval, RtoCase
from app.modules.leads.models import BikeModel, EnquiryStage as S, Lead, StageHistory, TestRide, TestRideStatus
from app.modules.leads.stages import CANCELLABLE_STAGES, sold_condition
from app.modules.owner import kpi as kpi_svc
from app.modules.owner import service as svc
from app.modules.owner_flow.models import OwnerStageApproval
from app.modules.payments.models import Booking
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.sync_log.models import SyncFailure
from app.modules.targets import service as tg_svc
from app.modules.targets.models import SalesTarget
from app.modules.users.models import AppUser, Branch, Role
from app.modules.vstock import service as vstock_svc

log = logging.getLogger(__name__)
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
METRICS = {"booked": "Booked", "invoiced": "Invoiced", "delivered": "Delivered", "open": "Open bookings"}


def _safe(name, fn, *args):
    try:
        return fn(*args)
    except Exception:  # noqa: BLE001 - one broken card must not blank the whole dashboard
        log.exception("home dashboard section '%s' failed", name)
        return None


def _b(q, branch_id):
    """Limit a query that already joins / selects Lead to one showroom."""
    return q.filter(Lead.branch_id == branch_id) if branch_id else q


def _sum(cur, key):
    return sum(v[key] for v in cur["branch"].values())


# ---------- tracker + today ----------
def _tracker(snap, cur):
    return {"open_bookings": sum(1 for r in snap if r["stage"] in svc.ACTIVE),
            "booked": _sum(cur, "bookings"), "invoiced": _sum(cur, "invoiced"),
            "delivered": _sum(cur, "delivered"), "cancelled": _sum(cur, "cancelled")}


def _today(db, branch_id):
    t0 = datetime.combine(now_ist().date(), time.min)
    t1 = t0 + timedelta(days=1)
    follow = _b(db.query(func.count(Lead.lead_id)).filter(
        Lead.next_followup_at >= t0, Lead.next_followup_at < t1, Lead.enquiry_stage == S.OPEN), branch_id).scalar() or 0
    quo = _b(db.query(func.count(Quotation.quotation_id)).join(Lead, Lead.lead_id == Quotation.lead_id).filter(
        Quotation.status.in_([QuotationStatus.SHARED, QuotationStatus.ACCEPTED]),
        Quotation.updated_at >= t0, Quotation.updated_at < t1), branch_id).scalar() or 0
    return {"followups_due": follow, "quotations_shared": quo}


# ---------- targets ----------
def _targets(db, user, period, start, end, branch_id, tracker):
    if period not in ("month", "quarter", "year"):
        return None
    q = (db.query(BikeModel.name, func.sum(SalesTarget.qty)).join(SalesTarget, SalesTarget.model_id == BikeModel.id)
         .filter(SalesTarget.month >= date(start.year, start.month, 1), SalesTarget.month < end))
    if branch_id:
        q = q.join(AppUser, AppUser.user_id == SalesTarget.user_id).filter(AppUser.branch_id == branch_id)
    tgt = {n: int(s) for n, s in q.group_by(BikeModel.name).all() if s}
    got = tg_svc.booked_by_model(db, user, branch_id, svc._dt(start), svc._dt(end))
    rows = []
    for m in set(tgt) | set(got):
        t, a = tgt.get(m), got.get(m, 0)
        rows.append({"model": m, "target": t, "achieved": a, "pct": round(a * 100 / t) if t else None})
    rows.sort(key=lambda r: (-(r["target"] or 0), -r["achieved"], r["model"]))
    total = sum(tgt.values()) or None
    done = tracker["booked"]
    return {"models": rows[:8], "target_total": total, "achieved": done, "cancelled": tracker["cancelled"],
            "to_achieve": max(total - done, 0) if total else None,
            "pct": round(done * 100 / total) if total else None}


def _sales_year(db, anchor, branch_id):
    y = anchor.year
    bq = (db.query(extract("month", Booking.created_at), func.count(Booking.booking_id))
          .join(Lead, Lead.lead_id == Booking.lead_id)
          .filter(Booking.created_at >= datetime(y, 1, 1), Booking.created_at < datetime(y + 1, 1, 1), sold_condition(db)))
    got = {int(m): int(c) for m, c in _b(bq, branch_id).group_by(extract("month", Booking.created_at)).all()}
    tq = (db.query(extract("month", SalesTarget.month), func.sum(SalesTarget.qty))
          .filter(SalesTarget.month >= date(y, 1, 1), SalesTarget.month < date(y + 1, 1, 1)))
    if branch_id:
        tq = tq.join(AppUser, AppUser.user_id == SalesTarget.user_id).filter(AppUser.branch_id == branch_id)
    tgt = {int(m): int(c) for m, c in tq.group_by(extract("month", SalesTarget.month)).all() if c}
    now = now_ist().date()
    last = now.month if now.year == y else (12 if now.year > y else 0)
    out, a, t = [], 0, 0
    for i in range(1, 13):
        a += got.get(i, 0)
        t += tgt.get(i, 0)
        out.append({"month": MONTHS[i - 1], "achieved": a if i <= last else None, "target": t if tgt else None})
    return out


# ---------- approvals ----------
def _approvals(db, branch_id):
    now = now_ist()
    t0 = datetime.combine(now.date(), time.min)
    OSA = OwnerStageApproval

    def cnt(q):
        return _b(q, branch_id).scalar() or 0

    def stage_q(stage):
        return db.query(func.count(OSA.id)).join(Lead, Lead.lead_id == OSA.lead_id).filter(OSA.stage == stage, OSA.status == "PENDING")

    special_q = db.query(func.count(OwnerApproval.id)).join(Lead, Lead.lead_id == OwnerApproval.lead_id).filter(OwnerApproval.status == "PENDING")
    today = (cnt(db.query(func.count(OSA.id)).join(Lead, Lead.lead_id == OSA.lead_id).filter(OSA.status == "APPROVED", OSA.decided_at >= t0))
             + cnt(db.query(func.count(OwnerApproval.id)).join(Lead, Lead.lead_id == OwnerApproval.lead_id)
                   .filter(OwnerApproval.status == "APPROVED", OwnerApproval.decided_at >= t0)))
    waits = []
    for q, col in ((db.query(Lead, OSA.requested_at).join(OSA, OSA.lead_id == Lead.lead_id).filter(OSA.status == "PENDING"), OSA.requested_at),
                   (db.query(Lead, OwnerApproval.requested_at).join(OwnerApproval, OwnerApproval.lead_id == Lead.lead_id)
                    .filter(OwnerApproval.status == "PENDING"), OwnerApproval.requested_at)):
        r = _b(q, branch_id).order_by(col.asc()).first()
        if r and r[1]:
            waits.append(r)
    longest = min(waits, key=lambda r: r[1]) if waits else None
    return {"initial": cnt(stage_q("INITIAL")), "final": cnt(stage_q("FINAL")), "special": cnt(special_q), "approved_today": today,
            "longest_hours": round((now - longest[1]).total_seconds() / 3600, 1) if longest else None,
            "longest_customer": longest[0].customer.full_name if longest else None,
            "longest_lead_id": longest[0].lead_id if longest else None}


# ---------- page cards ----------
def _insurance(db, snap, waiting, start, end, branch_id):
    pending = sum(1 for r in snap if r["stage"] in svc.ACTIVE and r["insurance"] != "COMPLETED")
    q = db.query(func.count(InsuranceCase.id)).join(Lead, Lead.lead_id == InsuranceCase.lead_id)
    done = _b(q.filter(InsuranceCase.completed_at >= svc._dt(start), InsuranceCase.completed_at < svc._dt(end)), branch_id).scalar() or 0
    today = now_ist().date()
    expiring = _b(q.filter(InsuranceCase.policy_expiry >= today, InsuranceCase.policy_expiry <= today + timedelta(days=30),
                           InsuranceCase.policy_status == "ACTIVE"), branch_id).scalar() or 0
    hrs = [r["waiting_hours"] for r in waiting if r["department"] == "Insurance"]
    return {"pending": pending, "completed": done, "expiring": expiring, "longest_hours": max(hrs) if hrs else None}


def _rto(db, snap, waiting, start, end, branch_id):
    pending = sum(1 for r in snap if r["stage"] in svc.RTO_OPEN and r["rto"] != "REGISTERED")
    q = db.query(func.count(RtoCase.id)).join(Lead, Lead.lead_id == RtoCase.lead_id).filter(
        RtoCase.status == "REGISTERED", RtoCase.registration_date >= start, RtoCase.registration_date < end)
    hrs = [r["waiting_hours"] for r in waiting if r["department"] == "RTO"]
    return {"pending": pending, "registered": _b(q, branch_id).scalar() or 0, "longest_hours": max(hrs) if hrs else None}


def _atw(db, start, end, branch_id):
    base = db.query(func.count(AtwApproval.id)).join(Lead, Lead.lead_id == AtwApproval.lead_id)
    pend = _b(base.filter(AtwApproval.status == "PENDING"), branch_id).scalar() or 0
    ok = _b(base.filter(AtwApproval.status == "APPROVED", AtwApproval.decided_at >= svc._dt(start), AtwApproval.decided_at < svc._dt(end)),
            branch_id).scalar() or 0
    return {"pending": pend, "approved": ok}


def _deal(waiting):
    return {"stuck": sum(1 for r in waiting if r["waiting_hours"] >= 72), "in_workflow": len(waiting),
            "longest_step": waiting[0]["step"] if waiting else None, "longest_hours": waiting[0]["waiting_hours"] if waiting else None,
            "longest_customer": waiting[0]["customer"] if waiting else None, "longest_lead_id": waiting[0]["lead_id"] if waiting else None}


def _accounts(snap, cur):
    dues = [r for r in snap if r["pay_status"] != "PAID" and (r["outstanding"] or 0) > 0]
    return {"collected": round(sum(v["collection_amt"] for v in cur["branch"].values())),
            "outstanding": round(sum(float(r["outstanding"] or 0) for r in snap)), "with_dues": len(dues)}


def _stock(db, start, end, branch_id):
    t = vstock_svc.summary(db, [branch_id] if branch_id else None)["totals"]
    rep = svc.stock_report(db, start, end, branch_id)
    acc = [r for r in rep["items"] if r["kind"] != "VEHICLE"]
    return {"bikes": t["all"], "warehouse": t["warehouse"], "showrooms": t["showrooms"],
            "accessories_out": sum(1 for r in acc if r["closing"] <= 0), "accessory_items": len(acc)}


def _kpi(db, start, end, branch_id):
    steps = {s["key"]: s for s in kpi_svc.funnel(db, start, end, branch_id)["steps"]}
    return {"enquiries": steps["enquiry"]["count"], "booked": steps["booking"]["count"], "delivered": steps["delivered"]["count"],
            "booked_pct": steps["booking"]["pct_of_enquiries"], "delivered_pct": steps["delivered"]["pct_of_enquiries"]}


def _pba(db, cur):
    names = {u.user_id: u.full_name for u in db.query(AppUser).filter(AppUser.role == Role.PBA).all()}
    rows = sorted(((uid, c) for uid, c in cur["pba"].items() if uid in names), key=lambda x: -x[1]["bookings"])
    leads, books = _sum(cur, "leads"), _sum(cur, "bookings")
    return {"top_name": names[rows[0][0]] if rows and rows[0][1]["bookings"] else None, "top_bookings": rows[0][1]["bookings"] if rows else 0,
            "leads": leads, "bookings": books, "conversion_pct": round(books * 100 / leads, 1) if leads else None,
            "active_pbas": sum(1 for _, c in rows if c["bookings"] or c["leads"])}


def _cre(db, cur, branch_id):
    waiting_review = _b(db.query(func.count(Lead.lead_id)).filter(Lead.enquiry_stage == S.DELIVERED), branch_id).scalar() or 0
    return {"test_rides": _sum(cur, "test_rides"), "test_rides_done": _sum(cur, "test_rides_done"), "reviews_due": waiting_review}


# ---------- Admin only ----------
def _admin(db):
    roles = dict(db.query(AppUser.role, func.count(AppUser.user_id)).filter(AppUser.is_active == True).group_by(AppUser.role).all())  # noqa: E712
    users = {getattr(k, "value", k): v for k, v in roles.items()}
    open_fail = db.query(func.count(SyncFailure.id)).filter(SyncFailure.resolved_at.is_(None)).scalar() or 0
    last = db.query(func.max(SyncFailure.created_at)).filter(SyncFailure.resolved_at.is_(None)).scalar()
    t0 = datetime.combine(now_ist().date(), time.min)
    acts = db.query(func.count(AuditLog.id)).filter(AuditLog.changed_at >= t0).scalar() or 0
    top = (db.query(AppUser.full_name, func.count(AuditLog.id)).join(AuditLog, AuditLog.changed_by_user_id == AppUser.user_id)
           .filter(AuditLog.changed_at >= t0).group_by(AppUser.full_name).order_by(func.count(AuditLog.id).desc()).first())
    return {"users": {"total": sum(users.values()), "pba": users.get("PBA", 0), "cre": users.get("CRE", 0),
                      "others": sum(v for k, v in users.items() if k not in ("PBA", "CRE"))},
            "sync": {"open": open_fail, "last_at": last}, "activity": {"today": acts, "top_user": top[0] if top else None}}


# ---------- test rides: how many were booked / done, and how many of them turned into a booking ----------
def _test_rides(db: Session, start, end, branch_id=None):
    """Test rides whose ride date (or, if none was set, the day it was created) falls in the period.

    ratios:  ride_rate        leads enquired in the period that got a test ride  (enquiries -> test ride)
             completion_rate  rides done / rides that are not cancelled          (did the rides actually happen)
             conversion_rate  customers who completed a ride and then booked    (test ride -> booking)
    """
    s, e = svc._dt(start), svc._dt(end)
    when = func.coalesce(TestRide.scheduled_at, TestRide.created_at)
    base = db.query(TestRide).join(Lead, Lead.lead_id == TestRide.lead_id).filter(when >= s, when < e)
    base = _b(base, branch_id)
    st = dict(_b(db.query(TestRide.status, func.count(TestRide.id)).join(Lead, Lead.lead_id == TestRide.lead_id)
                 .filter(when >= s, when < e), branch_id).group_by(TestRide.status).all())
    cnt = {k.value: st.get(k, 0) for k in TestRideStatus}
    total = sum(cnt.values())
    live = total - cnt["CANCELLED"]

    # by model: ride per row, stacked by status
    rows = (_b(db.query(BikeModel.name, TestRide.status, func.count(TestRide.id))
               .join(TestRide, TestRide.model_id == BikeModel.id).join(Lead, Lead.lead_id == TestRide.lead_id)
               .filter(when >= s, when < e), branch_id).group_by(BikeModel.name, TestRide.status).all())
    models = {}
    for name, status, n in rows:
        m = models.setdefault(name, {"model": name, "completed": 0, "booked": 0, "rescheduled": 0, "cancelled": 0})
        m[status.value.lower()] += n
    by_model = sorted(models.values(), key=lambda m: -(m["completed"] + m["booked"] + m["rescheduled"] + m["cancelled"]))[:8]

    # leads with a completed ride in the period, and how many of them have a booking
    done_leads = (_b(db.query(TestRide.lead_id).join(Lead, Lead.lead_id == TestRide.lead_id)
                     .filter(when >= s, when < e, TestRide.status == TestRideStatus.COMPLETED), branch_id).distinct().subquery())
    done_n = db.query(func.count()).select_from(done_leads).scalar() or 0
    booked_n = (db.query(func.count(Booking.booking_id)).filter(Booking.lead_id.in_(db.query(done_leads.c.lead_id))).scalar() or 0)

    enq = _b(db.query(func.count(Lead.lead_id)).filter(Lead.enquiry_at >= s, Lead.enquiry_at < e), branch_id).scalar() or 0
    riders = _b(db.query(func.count(func.distinct(TestRide.lead_id))).join(Lead, Lead.lead_id == TestRide.lead_id)
                .filter(Lead.enquiry_at >= s, Lead.enquiry_at < e), branch_id).scalar() or 0
    pct = lambda a, b: round(a * 100 / b, 1) if b else None
    return {"total": total, "completed": cnt["COMPLETED"], "booked": cnt["BOOKED"], "rescheduled": cnt["RESCHEDULED"],
            "cancelled": cnt["CANCELLED"], "by_model": by_model,
            "ride_rate": pct(riders, enq), "enquiries": enq, "riders": riders,
            "completion_rate": pct(cnt["COMPLETED"], live),
            "conversion_rate": pct(booked_n, done_n), "done_customers": done_n, "booked_after_ride": booked_n}


# ---------- the whole home page ----------
def home(db: Session, user, period: str, anchor: date, branch_id=None):
    role = user.role.value
    start, end, label = svc.window(period, anchor)
    full = role in ("OWNER", "ADMIN", "GM")          # same dashboard for all three; only approvals stay with Owner / Admin
    snap = svc.sales_snapshot(db, branch_id)
    cur = svc.period_counts(db, start, end, branch_id)
    tracker = _tracker(snap, cur)
    waiting = _safe("waiting", kpi_svc.waiting_now, db, branch_id, 300) or []

    out = {"role": role, "period": period, "label": label, "start": start, "end": end - timedelta(days=1),
           "anchor": anchor, "branch_id": branch_id,
           "branch_options": [{"id": b.branch_id, "name": b.name} for b in db.query(Branch).filter(Branch.is_active == True).order_by(Branch.name).all()],  # noqa: E712
           "tracker": tracker, "today": _safe("today", _today, db, branch_id),
           "cards": {"deal": _safe("deal", _deal, waiting), "rto": _safe("rto", _rto, db, snap, waiting, start, end, branch_id),
                     "atw": _safe("atw", _atw, db, start, end, branch_id),
                     "test_rides": _safe("test_rides", _test_rides, db, start, end, branch_id),
                     "insurance": _safe("insurance", _insurance, db, snap, waiting, start, end, branch_id),
                     "pba": _safe("pba", _pba, db, cur), "cre": _safe("cre", _cre, db, cur, branch_id)}}
    if full:
        out["targets"] = _safe("targets", _targets, db, user, period, start, end, branch_id, tracker)
        out["sales_year"] = _safe("sales_year", _sales_year, db, anchor, branch_id)
        if role != "GM":
            out["approvals"] = _safe("approvals", _approvals, db, branch_id)
        out["cards"]["stock"] = _safe("stock", _stock, db, start, end, branch_id)
        out["cards"]["accounts"] = _safe("accounts", _accounts, snap, cur)
        out["cards"]["kpi"] = _safe("kpi", _kpi, db, start, end, branch_id)
    if role == "ADMIN":
        out["admin"] = _safe("admin", _admin, db)
    return out


# ---------- the customers behind a tracker tile ----------
def customers(db: Session, metric: str, period: str, anchor: date, branch_id=None, limit: int = 500):
    if metric not in METRICS:
        raise ValueError("Unknown tile")
    start, end, _ = svc.window(period, anchor)
    if metric == "open":
        rows = svc.pending_list(db, "DELIVERY", branch_id)
        return {"metric": metric, "label": METRICS[metric], "total": len(rows), "rows": rows[:limit]}
    s, e = svc._dt(start), svc._dt(end)
    if metric == "booked":
        q = (db.query(Lead, Booking.created_at).join(Booking, Booking.lead_id == Lead.lead_id)
             .filter(Booking.created_at >= s, Booking.created_at < e, sold_condition(db)))
        order = Booking.created_at.desc()
    else:
        stage = "INVOICED" if metric == "invoiced" else "DELIVERED"
        first = (db.query(StageHistory.lead_id.label("lead_id"), func.min(StageHistory.changed_at).label("at"))
                 .filter(StageHistory.to_stage == stage).group_by(StageHistory.lead_id).subquery())
        q = db.query(Lead, first.c.at).join(first, first.c.lead_id == Lead.lead_id).filter(first.c.at >= s, first.c.at < e)
        order = first.c.at.desc()
    q = _b(q, branch_id)
    total = q.count()
    names = {u.user_id: u.full_name for u in db.query(AppUser).all()}
    bnames = {b.branch_id: b.name for b in db.query(Branch).all()}
    rows = []
    for lead, at in q.order_by(order).limit(limit).all():
        r = svc._row(lead, names, bnames, f"{METRICS[metric]} on {at.strftime('%d %b %Y')}" if at else METRICS[metric], at)
        r["model"] = lead.model.name if lead.model else None
        rows.append(r)
    return {"metric": metric, "label": METRICS[metric], "total": total, "rows": rows}

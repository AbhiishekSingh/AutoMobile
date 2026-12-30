"""Future customers.

A PBA / CRE who marks a customer with the disposition "FUTURE CUSTOMER" says in
which MONTH + YEAR the customer plans to buy (stored on the lead as
`future_buy_on` = first day of that month). 15 days before that month starts,
the PBA and the CRE of the branch each get a pop-up, every day, until they open
the customer / press Done ("Remind me tomorrow" hides it for one day).
Any other follow-up saved on the lead ends the wait (the customer is active again).
"""
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.database import get_db, now_ist
from app.core.deps import get_current_user, require_roles
from app.modules.leads.lookup_names import lookup_key
from app.modules.leads.models import (Customer, EnquiryStage, FutureReminderAck, Lead,
                                      LeadFollowup, LeadSource, Disposition)
from app.modules.users.access import scope_leads
from app.modules.users.models import AppUser

REMIND_DAYS = 15          # the pop-up starts this many days before the buying month
_FUTURE_KEY = lookup_key("FUTURE CUSTOMER")

router = APIRouter(prefix="/future-customers", tags=["future-customers"])


def is_future(disp) -> bool:
    return bool(disp is not None and lookup_key(disp.name) == _FUTURE_KEY)


def _today() -> date:
    return now_ist().date()


def _drop_acks(db: Session, lead_id: int) -> None:
    db.query(FutureReminderAck).filter(FutureReminderAck.lead_id == lead_id).delete(synchronize_session=False)


def future_apply(db: Session, lead: Lead, disp, month: Optional[int], year: Optional[int]) -> Optional[date]:
    """Called when a follow-up is saved. Future customer -> store the buying month
    (400 if missing/past). Anything else -> the customer is active again."""
    if is_future(disp):
        if month is None or year is None or not (0 <= month <= 12):
            raise HTTPException(400, "Tell us when the customer will buy: pick the month and year.")
        if not (2000 <= year <= 2100):
            raise HTTPException(400, "Pick a valid buying year.")
        buy_on = date(year, month or 1, 1)          # month 0 = "Not sure" -> January
        if buy_on < _today().replace(day=1):
            raise HTTPException(400, "The buying month can't be in the past.")
        lead.future_buy_on = buy_on
        lead.next_followup_at = None                # the 15-day follow-up clock no longer applies
        _drop_acks(db, lead.lead_id)                # new date -> a fresh pop-up for everyone
        return buy_on
    if lead.future_buy_on is not None:
        lead.future_buy_on = None
        _drop_acks(db, lead.lead_id)
    return None


def future_clear(db: Session, lead: Lead, disposition_id: Optional[int]) -> None:
    """Disposition changed by hand on the lead: leaving Future customer ends the wait."""
    if lead.future_buy_on is None:
        return
    disp = db.get(Disposition, disposition_id) if disposition_id else None
    if not is_future(disp):
        lead.future_buy_on = None
        _drop_acks(db, lead.lead_id)


def _open_future(db: Session, user: AppUser, branch_id: Optional[int] = None):
    return (scope_leads(db.query(Lead), user, branch_id)
            .filter(Lead.future_buy_on.isnot(None), Lead.enquiry_stage == EnquiryStage.OPEN))


def _marked_by(db: Session, lead_id: int):
    """(person, remark) of the latest follow-up that marked this lead Future customer."""
    ids = [d.id for d in db.query(Disposition).all() if is_future(d)]
    f = (db.query(LeadFollowup).filter(LeadFollowup.lead_id == lead_id, LeadFollowup.disposition_id.in_(ids or [-1]))
         .order_by(LeadFollowup.created_at.desc(), LeadFollowup.id.desc()).first())
    if not f:
        return None, None, None
    u = db.get(AppUser, f.user_id) if f.user_id else None
    return (u.full_name if u else None), (u.role.value if u else None), (f.remark or None)


def _label(d: date) -> str:
    return d.strftime("%b %Y")


@router.get("", dependencies=[Depends(require_roles("PBA", "CRE", "OWNER", "GM", "ADMIN"))])
def future_list(bucket: Optional[str] = None, source: Optional[str] = None, search: Optional[str] = None,
                branch_id: Optional[int] = None, page: int = 1, page_size: int = 20,
                user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if bucket not in (None, "", "all", "due", "this_year", "next_year"):
        raise HTTPException(400, "bucket must be all, due, this_year or next_year")
    if source and source not in ("WALKIN", "CSV", "ALL"):
        raise HTTPException(400, "source must be WALKIN, CSV or ALL")
    q = _open_future(db, user, branch_id)
    if source and source != "ALL":
        q = q.filter(Lead.source == LeadSource[source])
    s = (search or "").strip()
    if s:
        like = f"%{s}%"
        q = q.join(Customer, Customer.customer_id == Lead.customer_id).filter(
            or_(Customer.full_name.ilike(like), Customer.phone.ilike(like), Lead.enquiry_no.ilike(like)))
    today = _today()
    due_day = today + timedelta(days=REMIND_DAYS)
    summary = {"all": q.count(),
               "due": q.filter(Lead.future_buy_on <= due_day).count(),
               "this_year": q.filter(Lead.future_buy_on >= date(today.year, 1, 1), Lead.future_buy_on <= date(today.year, 12, 31)).count(),
               "next_year": q.filter(Lead.future_buy_on >= date(today.year + 1, 1, 1), Lead.future_buy_on <= date(today.year + 1, 12, 31)).count()}
    if bucket == "due":
        q = q.filter(Lead.future_buy_on <= due_day)
    elif bucket == "this_year":
        q = q.filter(Lead.future_buy_on >= date(today.year, 1, 1), Lead.future_buy_on <= date(today.year, 12, 31))
    elif bucket == "next_year":
        q = q.filter(Lead.future_buy_on >= date(today.year + 1, 1, 1), Lead.future_buy_on <= date(today.year + 1, 12, 31))
    total = q.count()
    page = max(page, 1); page_size = min(max(page_size, 1), 100)
    leads = q.order_by(Lead.future_buy_on, Lead.lead_id).offset((page - 1) * page_size).limit(page_size).all()
    pba = {u.user_id: u.full_name for u in db.query(AppUser).filter(
        AppUser.user_id.in_([l.assigned_user_id for l in leads if l.assigned_user_id] or [-1]))}
    rows = []
    for l in leads:
        _by, _role, remark = _marked_by(db, l.lead_id)
        remind_from = l.future_buy_on - timedelta(days=REMIND_DAYS)
        rows.append({"lead_id": l.lead_id, "enquiry_no": l.enquiry_no,
                     "customer": l.customer.full_name if l.customer else None,
                     "model": l.model.name if l.model else None, "source": l.source.value,
                     "pba": pba.get(l.assigned_user_id), "remark": remark,
                     "buy_on": l.future_buy_on.isoformat(), "buy_label": _label(l.future_buy_on),
                     "remind_from": remind_from.isoformat(), "is_due": today >= remind_from})
    return {"rows": rows, "summary": summary, "total": total, "page": page, "page_size": page_size}


@router.get("/popup", dependencies=[Depends(require_roles("PBA", "CRE"))])
def future_popup(user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """The customers whose pop-up is due for THIS person right now."""
    today = _today()
    leads = (_open_future(db, user).filter(Lead.future_buy_on <= today + timedelta(days=REMIND_DAYS))
             .order_by(Lead.future_buy_on, Lead.lead_id).all())
    acks = {a.lead_id: a for a in db.query(FutureReminderAck).filter(
        FutureReminderAck.user_id == user.user_id,
        FutureReminderAck.lead_id.in_([l.lead_id for l in leads] or [-1]))}
    items = []
    for l in leads:
        a = acks.get(l.lead_id)
        if a and (a.done or (a.snoozed_until and a.snoozed_until > today)):
            continue
        by, role, remark = _marked_by(db, l.lead_id)
        items.append({"lead_id": l.lead_id, "enquiry_no": l.enquiry_no,
                      "customer": l.customer.full_name if l.customer else None,
                      "model": l.model.name if l.model else None,
                      "buy_label": _label(l.future_buy_on), "marked_by": by, "marked_by_role": role, "remark": remark})
    return {"items": items}


class AckBody(BaseModel):
    action: str                    # "done" | "snooze"


@router.post("/{lead_id}/ack", dependencies=[Depends(require_roles("PBA", "CRE"))])
def future_ack(lead_id: int, body: AckBody, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.action not in ("done", "snooze"):
        raise HTTPException(400, "action must be done or snooze")
    lead = scope_leads(db.query(Lead), user).filter(Lead.lead_id == lead_id).first()
    if not lead:
        raise HTTPException(404, "Lead not found")
    a = db.query(FutureReminderAck).filter(FutureReminderAck.lead_id == lead_id,
                                           FutureReminderAck.user_id == user.user_id).first()
    if not a:
        a = FutureReminderAck(lead_id=lead_id, user_id=user.user_id)
        db.add(a)
    if body.action == "done":
        a.done, a.snoozed_until = True, None
    else:
        a.done, a.snoozed_until = False, _today() + timedelta(days=1)
    db.commit()
    return {"ok": True}

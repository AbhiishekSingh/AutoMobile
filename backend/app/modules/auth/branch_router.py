"""Branch login: pick which PBA is working (name + personal PIN), switch, lock."""
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db, now_ist
from app.core.deps import get_branch_login
from app.core.security import create_access_token, create_refresh_token, verify_password
from app.modules.auth.schemas import TokenResponse
from app.modules.users.models import AppUser, Branch, Role
from app.modules.users.schemas import UserOut

router = APIRouter(prefix="/branch", tags=["branch-login"])
MAX_WRONG = 5
LOCK_MINUTES = 5


class SelectIn(BaseModel):
    user_id: int
    pin: str


@router.get("/profiles")
def profiles(branch: AppUser = Depends(get_branch_login), db: Session = Depends(get_db)):
    b = db.get(Branch, branch.branch_id)
    pbas = (db.query(AppUser).filter(AppUser.role == Role.PBA, AppUser.branch_id == branch.branch_id,
                                     AppUser.is_active == True).order_by(AppUser.full_name).all())  # noqa: E712
    now = now_ist()
    return {"branch": b.name if b else None,
            "pbas": [{"user_id": p.user_id, "full_name": p.full_name, "has_pin": p.has_pin,
                      "locked": bool(p.pin_locked_until and p.pin_locked_until > now)} for p in pbas]}


def _range(period: str, on: Optional[date], date_from: Optional[date], date_to: Optional[date]):
    """The screen's filter -> (period, anchor day, custom range or None). day / week / month (any month, via `on`) or a custom range."""
    today = now_ist().date()
    if period == "custom":
        if not date_from or not date_to or date_to < date_from:
            raise HTTPException(400, "Choose a valid from and to date")
        if (date_to - date_from).days > 400:
            raise HTTPException(400, "Choose a range of up to 13 months")
        return "custom", today, (date_from, date_to)
    if period not in ("day", "week", "month"):
        raise HTTPException(400, "Unknown period")
    return period, min(on or today, today) if period != "month" else (on or today), None


@router.get("/summary")
def summary(period: str = "month", on: Optional[date] = None, date_from: Optional[date] = None, date_to: Optional[date] = None,
            branch: AppUser = Depends(get_branch_login), db: Session = Depends(get_db)):
    """This showroom's numbers for the chosen period (default: this month), shown on the 'Who is working?' screen. Counts only - no
    customer names and no money - because it is visible before anyone has entered a PIN."""
    from app.modules.owner import service as owner
    per, anchor, rng = _range(period, on, date_from, date_to)
    d = owner.dashboard(db, per, anchor, branch.branch_id, rng)
    row = next((b for b in d["branches"] if b["branch_id"] == branch.branch_id), None)
    if not row:
        return {"label": d["label"], "has_data": False}
    keys = ("leads", "bookings", "bookings_prev", "bookings_growth", "invoiced", "delivered", "target", "achievement_pct",
            "ins_pending", "rto_pending", "invoice_pending", "delivery_pending", "cancelled", "test_rides", "conversion_pct")
    return {"label": d["label"], "previous_label": d["previous_label"], "period": d["period"], "has_data": True, **{k: row[k] for k in keys},
            "open_leads": _open_leads(db, branch.branch_id)}


def _open_leads(db: Session, branch_id: int) -> dict:
    """Leads that are open right now in this showroom, by how warm they are, and calls that were due but not made. Counts only."""
    from app.modules.leads.models import EnquiryStage, Lead, OpportunityStatus
    now = now_ist()
    q = db.query(Lead).filter(Lead.branch_id == branch_id, Lead.enquiry_stage == EnquiryStage.OPEN)
    names = {o.id: (o.name or "").upper() for o in db.query(OpportunityStatus).all()}
    out = {"total": 0, "hot": 0, "warm": 0, "cold": 0, "overdue": 0}
    for opp, nxt in q.with_entities(Lead.opportunity_status_id, Lead.next_followup_at).all():
        out["total"] += 1
        n = names.get(opp, "")
        for k in ("hot", "warm", "cold"):
            if n.startswith(k.upper()):
                out[k] += 1
        if nxt is not None and nxt < now:
            out["overdue"] += 1
    return out


@router.get("/leaderboard")
def leaderboard(period: str = "month", on: Optional[date] = None, date_from: Optional[date] = None, date_to: Optional[date] = None,
                branch: AppUser = Depends(get_branch_login), db: Session = Depends(get_db)):
    """This showroom's PBAs for the chosen period: bikes delivered (against their monthly target) and test drives done (out of those due).
    Names and counts only - the screen is visible before anyone enters a PIN."""
    from app.modules.owner import service as owner
    per, anchor, rng = _range(period, on, date_from, date_to)
    if rng:
        start, end, label = rng[0], rng[1] + timedelta(days=1), f"{rng[0].strftime('%d %b')} – {rng[1].strftime('%d %b %Y')}"
    else:
        start, end, label = owner.window(per, anchor)
    pc = owner.period_counts(db, start, end, branch.branch_id)["pba"]
    tgt, _ = owner.targets_by(db, start, end) if per == "month" else ({}, {})
    pbas = db.query(AppUser).filter(AppUser.branch_id == branch.branch_id, AppUser.role == Role.PBA, AppUser.is_active == True).all()  # noqa: E712
    rows = [{"user_id": u.user_id, "name": u.full_name, "sales": pc[u.user_id]["delivered"], "target": tgt.get(u.user_id, 0) or None,
             "bookings": pc[u.user_id]["bookings"], "td_done": pc[u.user_id]["test_rides_done"], "td_due": pc[u.user_id]["test_rides"]} for u in pbas]
    return {"label": label, "rows": rows}


@router.post("/select", response_model=TokenResponse)
def select(body: SelectIn, branch: AppUser = Depends(get_branch_login), db: Session = Depends(get_db)):
    pba = db.get(AppUser, body.user_id)
    if not pba or not pba.is_active or pba.role != Role.PBA or pba.branch_id != branch.branch_id:
        raise HTTPException(404, "That name is not in this branch")
    if not pba.pin_hash:
        raise HTTPException(400, "No PIN is set for this name. Ask Admin to set one.")
    now = now_ist()
    if pba.pin_locked_until and pba.pin_locked_until > now:
        mins = int((pba.pin_locked_until - now).total_seconds() // 60) + 1
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, f"Too many wrong PINs. Try again in {mins} minute(s).")
    if not verify_password((body.pin or "").strip(), pba.pin_hash):
        pba.pin_failed = (pba.pin_failed or 0) + 1
        msg = "Wrong PIN."
        if pba.pin_failed >= MAX_WRONG:
            pba.pin_locked_until = now + timedelta(minutes=LOCK_MINUTES); pba.pin_failed = 0
            msg = f"Too many wrong PINs. This name is locked for {LOCK_MINUTES} minutes."
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, msg)
    pba.pin_failed = 0; pba.pin_locked_until = None
    db.commit()
    pba.via_branch = True
    return TokenResponse(access_token=create_access_token(branch.login_id, branch.role.value, pba.user_id),
                         refresh_token=create_refresh_token(branch.login_id, branch.role.value, pba.user_id),
                         user=UserOut.model_validate(pba))


@router.post("/lock", response_model=TokenResponse)
def lock(branch: AppUser = Depends(get_branch_login)):
    """Back to the plain branch login (no PBA picked) - used by Switch PBA and the idle lock."""
    return TokenResponse(access_token=create_access_token(branch.login_id, branch.role.value),
                         refresh_token=create_refresh_token(branch.login_id, branch.role.value),
                         user=UserOut.model_validate(branch))

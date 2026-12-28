from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_roles
from app.modules.owner import service as owner_svc
from app.modules.reports import service as svc

router = APIRouter(prefix="/reports", tags=["reports"])
OWNER = Depends(require_roles("OWNER", "ADMIN", "GM"))


def _p(period, on):
    if period not in owner_svc.PERIODS:
        raise HTTPException(400, "Unknown period")
    return period, on or date.today()


@router.get("/landing", dependencies=[OWNER])
def landing(period: str = "month", on: date | None = None, branch_id: int | None = None, db: Session = Depends(get_db)):
    p, a = _p(period, on)
    return svc.landing(db, p, a, branch_id)


@router.get("/cancellations", dependencies=[OWNER])
def cancellations(period: str = "month", on: date | None = None, branch_id: int | None = None, db: Session = Depends(get_db)):
    p, a = _p(period, on)
    return svc.cancellations(db, p, a, branch_id)


@router.get("/journey", dependencies=[OWNER])
def journey(step: str | None = None, branch_id: int | None = None, pba_id: int | None = None, q: str | None = None, db: Session = Depends(get_db)):
    try:
        return svc.journey(db, branch_id, step, pba_id, q)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/funnel", dependencies=[OWNER])
def funnel(period: str = "month", on: date | None = None, branch_id: int | None = None, step: str | None = None, db: Session = Depends(get_db)):
    p, a = _p(period, on)
    try:
        return svc.funnel_page(db, p, a, branch_id, step)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/people", dependencies=[OWNER])
def people(kind: str = "pba", period: str = "month", on: date | None = None, branch_id: int | None = None, db: Session = Depends(get_db)):
    if kind not in ("pba", "cre", "gm"):
        raise HTTPException(400, "Unknown kind")
    p, a = _p(period, on)
    return svc.people(db, kind, p, a, branch_id)


@router.get("/money", dependencies=[OWNER])
def money(period: str = "month", on: date | None = None, branch_id: int | None = None, db: Session = Depends(get_db)):
    p, a = _p(period, on)
    return svc.money(db, p, a, branch_id)


@router.get("/lead/{lead_id}", dependencies=[OWNER])
def lead(lead_id: int, db: Session = Depends(get_db)):
    r = svc.lead_journey(db, lead_id)
    if r is None:
        raise HTTPException(404, "Lead not found")
    return r


@router.get("/branches", dependencies=[OWNER])
def branches(db: Session = Depends(get_db)):
    from app.modules.users.models import Branch
    return [{"id": b.branch_id, "name": b.name} for b in db.query(Branch).filter(Branch.is_active == True).order_by(Branch.name).all()]  # noqa: E712

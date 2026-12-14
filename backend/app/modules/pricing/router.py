"""Price master.
  GET  /pricing                 every model: current price + history (Owner, GM, Admin)
  POST /pricing                 set a new price from a date (Owner, GM, Admin)
  POST /pricing/{id}/remove     remove a wrong row (keeps history)
  GET  /pricing/lookup          the price in force for a model (+colour) on a date - any signed-in role
"""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import now_ist
from app.core.deps import get_current_user, get_db, require_roles
from app.modules.leads.models import BikeModel
from app.modules.pricing.models import PriceMaster
from app.modules.users.models import AppUser

router = APIRouter(prefix="/pricing", tags=["pricing"])
MANAGE = ("OWNER", "GM", "ADMIN")


class PriceIn(BaseModel):
    model_id: int
    color: str = ""
    ex_showroom: float = 0
    rto: float = 0
    insurance: float = 0
    other_charges: float = 0
    effective_from: Optional[date] = None
    note: Optional[str] = None


def current_price(db: Session, model_id: int, color: str = "", on: Optional[date] = None) -> Optional[PriceMaster]:
    """The price in force on `on` (today): the colour's own row if there is one, else the model-wide row."""
    on = on or now_ist().date()
    base = db.query(PriceMaster).filter(PriceMaster.model_id == model_id, PriceMaster.is_active == True,  # noqa: E712
                                        PriceMaster.effective_from <= on)
    color = (color or "").strip()
    for c in ([color, ""] if color else [""]):
        row = base.filter(PriceMaster.color.ilike(c) if c else PriceMaster.color == "").order_by(
            PriceMaster.effective_from.desc(), PriceMaster.id.desc()).first()
        if row:
            return row
    return None


def _out(p: PriceMaster, today: date, is_current: bool) -> dict:
    return {"id": p.id, "model_id": p.model_id, "model": p.model.name if p.model else "", "color": p.color or "",
            "ex_showroom": float(p.ex_showroom), "rto": float(p.rto), "insurance": float(p.insurance),
            "other_charges": float(p.other_charges), "on_road": float(p.on_road),
            "effective_from": p.effective_from.isoformat(), "upcoming": p.effective_from > today,
            "is_current": is_current, "note": p.note,
            "by": p.created_by.full_name if p.created_by else None, "at": p.created_at.isoformat() if p.created_at else None}


@router.get("", dependencies=[Depends(require_roles(*MANAGE))])
def list_prices(db: Session = Depends(get_db)):
    today = now_ist().date()
    models = db.query(BikeModel).filter(BikeModel.is_active == True).order_by(BikeModel.name).all()  # noqa: E712
    rows = db.query(PriceMaster).filter(PriceMaster.is_active == True).order_by(  # noqa: E712
        PriceMaster.effective_from.desc(), PriceMaster.id.desc()).all()
    by = {}
    for r in rows:
        by.setdefault((r.model_id, (r.color or "").lower()), []).append(r)
    out = []
    for m in models:
        lines = []
        for (mid, col), rs in by.items():
            if mid != m.id:
                continue
            cur = next((r for r in rs if r.effective_from <= today), None)
            lines.append({"color": rs[0].color or "", "current": _out(cur, today, True) if cur else None,
                          "upcoming": [_out(r, today, False) for r in rs if r.effective_from > today],
                          "history": [_out(r, today, r is cur) for r in rs]})
        lines.sort(key=lambda x: x["color"])
        out.append({"model_id": m.id, "model": m.name, "lines": lines})
    return {"models": out, "all_models": [{"id": m.id, "name": m.name} for m in models]}


@router.post("", dependencies=[Depends(require_roles(*MANAGE))])
def set_price(body: PriceIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if not db.get(BikeModel, body.model_id):
        raise HTTPException(400, "Choose a model")
    for f in ("ex_showroom", "rto", "insurance", "other_charges"):
        if getattr(body, f) < 0:
            raise HTTPException(400, "Prices cannot be negative")
    if body.ex_showroom <= 0:
        raise HTTPException(400, "Enter the ex-showroom price")
    eff = body.effective_from or now_ist().date()
    color = (body.color or "").strip()
    # a second row for the same model + colour + date replaces the first (the first is kept, switched off)
    for old in db.query(PriceMaster).filter(PriceMaster.model_id == body.model_id, PriceMaster.effective_from == eff,
                                            PriceMaster.is_active == True).all():  # noqa: E712
        if (old.color or "").lower() == color.lower():
            old.is_active = False
    p = PriceMaster(model_id=body.model_id, color=color, ex_showroom=body.ex_showroom, rto=body.rto, insurance=body.insurance,
                    other_charges=body.other_charges, on_road=body.ex_showroom + body.rto + body.insurance + body.other_charges,
                    effective_from=eff, note=(body.note or "").strip() or None, created_by_user_id=user.user_id)
    db.add(p); db.commit(); db.refresh(p)
    return _out(p, now_ist().date(), eff <= now_ist().date())


@router.post("/{price_id}/remove", dependencies=[Depends(require_roles(*MANAGE))])
def remove_price(price_id: int, db: Session = Depends(get_db)):
    p = db.get(PriceMaster, price_id)
    if not p or not p.is_active:
        raise HTTPException(404, "Price not found")
    p.is_active = False
    db.commit()
    return {"ok": True}


@router.get("/lookup")
def lookup(model_id: int, color: str = "", on: Optional[date] = None, user: AppUser = Depends(get_current_user),
           db: Session = Depends(get_db)):
    p = current_price(db, model_id, color, on)
    if not p:
        return {"found": False}
    return {"found": True, "on_road": float(p.on_road), "ex_showroom": float(p.ex_showroom), "effective_from": p.effective_from.isoformat()}

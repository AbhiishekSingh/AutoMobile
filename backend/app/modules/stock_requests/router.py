"""PBA stock requests.
  GET  /stock-requests/available     models in stock: how many at my showroom / elsewhere (PBA, CRE, branch login) - no chassis numbers
  POST /stock-requests               ask for a bike (only a model that is available)
  GET  /stock-requests               PBA/CRE: my requests; Owner, GM, Admin: everyone's
  POST /stock-requests/{id}/cancel   the requester, while still pending
  GET  /stock-requests/{id}/units    Owner/GM/Admin: the bikes that match, with where they are
  POST /stock-requests/{id}/decide   Owner/GM/Admin: ALLOCATE a chassis / ON_ORDER / REJECT
"""
from collections import defaultdict
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import now_ist
from app.core.deps import get_current_user, get_db, require_roles
from app.modules.leads.models import Lead
from app.modules.notifications.models import NotificationType
from app.modules.notifications.service import create_notification
from app.modules.stock_requests.models import StockRequest
from app.modules.users.access import get_visible_lead
from app.modules.users.models import AppUser, Branch, Role
from app.modules.vstock import service as vsvc
from app.modules.vstock.models import StockUnit

router = APIRouter(prefix="/stock-requests", tags=["stock-requests"])
ASK = ("PBA", "CRE", "BRANCH")
MANAGE = ("OWNER", "GM", "ADMIN")


class RequestIn(BaseModel):
    model_name: str
    color: str = ""
    lead_id: Optional[int] = None
    note: Optional[str] = None


class DecideIn(BaseModel):
    action: str                      # ALLOCATE | ON_ORDER | REJECT
    unit_id: Optional[int] = None
    note: Optional[str] = None


def _my_branches(user: AppUser) -> list[int]:
    ids = list(user.branch_ids or [])
    if user.branch_id and user.branch_id not in ids:
        ids.append(user.branch_id)
    return ids


def _held_unit_ids(db: Session, skip_id: Optional[int] = None) -> set[int]:
    q = db.query(StockRequest.unit_id).filter(StockRequest.status == "ALLOCATED", StockRequest.unit_id.isnot(None))
    if skip_id:
        q = q.filter(StockRequest.id != skip_id)
    return {r[0] for r in q.all()}


def _free_units(db: Session, model_name: str, color: str = "", skip_id: Optional[int] = None):
    held = _held_unit_ids(db, skip_id)
    q = vsvc.not_delivered(db, db.query(StockUnit).filter(StockUnit.is_active == True, StockUnit.status == "IN_STOCK",  # noqa: E712
                                                           func.lower(StockUnit.model_name) == model_name.strip().lower()))
    if color and color != "-":
        q = q.filter(func.lower(StockUnit.color) == color.strip().lower())
    return [u for u in q.all() if u.id not in held]


@router.get("/available", dependencies=[Depends(require_roles(*ASK))])
def available(user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    mine = set(_my_branches(user))
    held = _held_unit_ids(db)
    models: dict = {}
    gone = {r[0] for r in vsvc.delivered_chassis_q(db).all()}
    # every model the showroom knows (so a PBA can also see - and tell the GM about - a model that has run out); only free bikes are counted
    for u in db.query(StockUnit).filter(StockUnit.is_active == True).all():  # noqa: E712
        m = models.setdefault(u.model_name, {"model": u.model_name, "family": u.family, "mine": 0, "elsewhere": 0, "colors": {}})
        c = m["colors"].setdefault(u.color or "-", {"color": u.color or "-", "mine": 0, "elsewhere": 0})
        if u.status != "IN_STOCK" or u.id in held or u.chassis_no in gone:
            continue
        key = "mine" if u.branch_id in mine else "elsewhere"
        m[key] += 1
        c[key] += 1
    out = []
    for m in sorted(models.values(), key=lambda x: (-(x["mine"] + x["elsewhere"]), x["model"])):
        m["colors"] = sorted(m["colors"].values(), key=lambda x: (-(x["mine"] + x["elsewhere"]), x["color"]))
        out.append(m)
    names = {b.branch_id: b.name for b in db.query(Branch).filter(Branch.branch_id.in_(list(mine) or [0])).all()}
    return {"models": out, "my_showrooms": [names[i] for i in mine if i in names]}


def _row(r: StockRequest, manager: bool, in_stock=None) -> dict:
    d = {"id": r.id, "model": r.model_name, "color": r.color or "", "status": r.status, "note": r.note,
         "decision_note": r.decision_note, "created_at": r.created_at.isoformat() if r.created_at else None,
         "decided_at": r.decided_at.isoformat() if r.decided_at else None,
         "decided_by": r.decided_by.full_name if r.decided_by else None,
         "requested_by": r.requested_by.full_name if r.requested_by else None,
         "branch": r.branch.name if r.branch else None, "lead_id": r.lead_id,
         "customer": r.lead.customer.full_name if r.lead and r.lead.customer else None,
         "enquiry_no": r.lead.enquiry_no if r.lead else None, "in_stock": in_stock}
    if manager and r.unit:
        d["chassis_no"] = r.unit.chassis_no
    return d


@router.post("", dependencies=[Depends(require_roles(*ASK))])
def create_request(body: RequestIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    model = (body.model_name or "").strip()
    if not model:
        raise HTTPException(400, "Choose a model")
    free = bool(_free_units(db, model, body.color))
    if not free and not db.query(StockUnit.id).filter(StockUnit.is_active == True, func.lower(StockUnit.model_name) == model.lower()).first():  # noqa: E712
        raise HTTPException(400, "Unknown model - choose one from the list")
    lead = None
    if body.lead_id:
        lead = get_visible_lead(db, user, body.lead_id)
    mine = _my_branches(user)
    r = StockRequest(requested_by_user_id=user.user_id, branch_id=(lead.branch_id if lead else (mine[0] if mine else None)),
                     lead_id=lead.lead_id if lead else None, model_name=model, color=(body.color or "").strip() if body.color != "-" else "",
                     note=(body.note or "").strip() or None)
    db.add(r); db.flush()
    who = f"{user.full_name} wants {model}{' ' + r.color if r.color else ''}" + ("" if free else " - NOT in stock")
    q = db.query(AppUser).filter(AppUser.is_active == True, AppUser.role.in_([Role.OWNER, Role.GM]))  # noqa: E712
    for u in q.all():
        create_notification(db, user_id=u.user_id, type_=NotificationType.STOCK_REQUESTED, title="Bike requested", message=who,
                            reference_type="stock_request", reference_id=r.id, actor_user_id=user.user_id)
    db.commit(); db.refresh(r)
    return _row(r, False)


@router.get("")
def list_requests(status: Optional[str] = None, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    manager = user.role.value in MANAGE
    if not manager and user.role.value not in ASK:
        raise HTTPException(403, "Insufficient permissions")
    q = db.query(StockRequest)
    if not manager:
        q = q.filter(StockRequest.requested_by_user_id == user.user_id)
    if status:
        q = q.filter(StockRequest.status == status.upper())
    rows = q.order_by(StockRequest.created_at.desc()).limit(300).all()
    counts = {}
    if manager:
        counts = dict(db.query(StockRequest.status, func.count(StockRequest.id)).group_by(StockRequest.status).all())
    return {"requests": [_row(r, manager, bool(_free_units(db, r.model_name, r.color, skip_id=r.id)) if manager and r.status == "PENDING" else None) for r in rows],
            "counts": counts, "can_decide": manager}


@router.post("/{rid}/cancel", dependencies=[Depends(require_roles(*ASK))])
def cancel(rid: int, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.get(StockRequest, rid)
    if not r or r.requested_by_user_id != user.user_id:
        raise HTTPException(404, "Request not found")
    if r.status != "PENDING":
        raise HTTPException(400, "Only a pending request can be cancelled")
    r.status = "CANCELLED"
    db.commit()
    return {"ok": True}


@router.get("/{rid}/units", dependencies=[Depends(require_roles(*MANAGE))])
def units_for(rid: int, db: Session = Depends(get_db)):
    r = db.get(StockRequest, rid)
    if not r:
        raise HTTPException(404, "Request not found")
    names = {b.branch_id: b.name for b in db.query(Branch).all()}
    us = _free_units(db, r.model_name, r.color, skip_id=r.id)
    us.sort(key=lambda u: (0 if u.branch_id == r.branch_id else 1, 0 if u.branch_id else 1, u.chassis_no))
    return {"units": [{"id": u.id, "chassis_no": u.chassis_no, "color": u.color,
                       "place": names.get(u.branch_id, "Warehouse") if u.branch_id else "Warehouse",
                       "at_requesting_showroom": u.branch_id == r.branch_id and u.branch_id is not None} for u in us]}


@router.post("/{rid}/decide")
def decide(rid: int, body: DecideIn, user: AppUser = Depends(require_roles(*MANAGE)), db: Session = Depends(get_db)):
    r = db.get(StockRequest, rid)
    if not r:
        raise HTTPException(404, "Request not found")
    if r.status != "PENDING":
        raise HTTPException(400, "This request has already been handled")
    act = (body.action or "").upper()
    note = (body.note or "").strip() or None
    if act == "ALLOCATE":
        u = db.get(StockUnit, body.unit_id) if body.unit_id else None
        if not u or u.id not in {x.id for x in _free_units(db, r.model_name, r.color, skip_id=r.id)}:
            raise HTTPException(400, "Choose a bike that is in stock and not already held for someone else")
        r.status, r.unit_id = "ALLOCATED", u.id
        label, text = "allocated", f"A {r.model_name} has been allocated for your request."
    elif act == "ON_ORDER":
        r.status = "ON_ORDER"
        label, text = "on order", f"{r.model_name} has been put on order for your request."
    elif act == "REJECT":
        if not note:
            raise HTTPException(400, "Please write the reason for rejecting")
        r.status = "REJECTED"
        label, text = "rejected", f"Your request for {r.model_name} was rejected: {note}"
    else:
        raise HTTPException(400, "Choose allocate, on order or reject")
    r.decided_by_user_id, r.decided_at, r.decision_note = user.user_id, now_ist(), note
    create_notification(db, user_id=r.requested_by_user_id, type_=NotificationType.STOCK_DECIDED, title=f"Bike request {label}",
                        message=text, reference_type="stock_request", reference_id=r.id, actor_user_id=user.user_id)
    db.commit(); db.refresh(r)
    return _row(r, True)

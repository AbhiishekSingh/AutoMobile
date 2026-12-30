"""Vehicle stock (per bike) - the GM maintains it.
  GET  /vstock/summary        counts by family / model / colour (GM, Owner, Admin: everything; PBA, CRE: their own showroom only)
  GET  /vstock/units          the bikes behind a count (GM, Owner, Admin)
  POST /vstock/units          add one bike by hand (GM, Admin)
The accessories stock (helmets, covers) stays under /stock and is managed by the Owner.
Cost is returned to Owner / GM / Admin on /vstock/units only. NDP is never returned."""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db, require_roles
from app.modules.users.models import AppUser, Branch
from app.modules.vstock import service as svc, upload
from app.modules.vstock.models import StockUnit, StockUnitEvent

router = APIRouter(prefix="/vstock", tags=["vehicle-stock"])
MANAGE = ("OWNER", "GM", "ADMIN")
VIEW_ALL = ("GM", "OWNER", "ADMIN")


class UnitIn(BaseModel):
    chassis_no: str
    engine_no: Optional[str] = None
    model_code: Optional[str] = None
    model_name: str
    color_code: Optional[str] = None
    color: str = ""
    branch_id: Optional[int] = None          # empty = warehouse
    supplier: Optional[str] = None
    cost: Optional[float] = None
    supplier_invoice_no: Optional[str] = None
    supplier_invoice_date: Optional[date] = None
    received_on: Optional[date] = None
    note: Optional[str] = None


class UnitEdit(BaseModel):
    chassis_no: Optional[str] = None
    engine_no: Optional[str] = None
    model_code: Optional[str] = None
    model_name: Optional[str] = None
    color_code: Optional[str] = None
    color: Optional[str] = None
    supplier: Optional[str] = None
    supplier_invoice_no: Optional[str] = None
    supplier_invoice_date: Optional[date] = None
    received_on: Optional[date] = None
    note: Optional[str] = None


class RemoveIn(BaseModel):
    note: str


class BulkIn(BaseModel):
    model_name: str
    color: str = ""
    branch_id: Optional[int] = None
    chassis_list: str
    supplier_invoice_no: Optional[str] = None
    received_on: Optional[date] = None
    note: Optional[str] = None


class MoveIn(BaseModel):
    to_branch_id: int
    unit_ids: Optional[list[int]] = None
    from_branch_id: Optional[int] = None      # empty = warehouse (count mode)
    model_name: Optional[str] = None
    color: Optional[str] = None
    qty: Optional[int] = None
    note: Optional[str] = None


def _my_branches(user: AppUser):
    ids = list(user.branch_ids or [])
    if user.branch_id and user.branch_id not in ids:
        ids.append(user.branch_id)
    return ids


@router.get("/summary", dependencies=[Depends(require_roles(*VIEW_ALL, "PBA", "CRE", "BRANCH"))])
def summary(branch_id: Optional[int] = None, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role.value in VIEW_ALL:
        out = svc.summary(db, [branch_id] if branch_id else None)
        out["can_manage"] = user.role.value in MANAGE
        return out
    mine = _my_branches(user)                      # PBA / CRE / branch login: their own showroom only
    if branch_id:
        if branch_id not in mine: raise HTTPException(403, "You can see your own showroom's stock only")
        mine = [branch_id]
    return svc.summary(db, mine)


@router.get("/showroom", dependencies=[Depends(require_roles(*VIEW_ALL, "PBA", "CRE", "BRANCH"))])
def showroom(branch_id: Optional[int] = None, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """Bikes at a showroom, with chassis / engine and the customer they are held for or went to - the PBA's 'Stock at showroom' card."""
    if user.role.value in VIEW_ALL:
        ids = [branch_id] if branch_id else [b.branch_id for b in db.query(Branch).all()]
    else:
        ids = _my_branches(user)                       # PBA / CRE / branch login: their own showroom only
        if branch_id:
            if branch_id not in ids: raise HTTPException(403, "You can see your own showroom's stock only")
            ids = [branch_id]
    out = svc.showroom(db, ids)
    if user.role.value == "BRANCH":                     # the branch screen is shared and visible before any PIN: no customer names
        for r in out.get("rows", []):
            r["customer"] = None
    return out


@router.get("/units", dependencies=[Depends(require_roles(*VIEW_ALL))])
def units(branch_id: Optional[str] = None, family: Optional[str] = None, model: Optional[str] = None, color: Optional[str] = None,
          status: str = "IN_STOCK", place: Optional[str] = None, q: Optional[str] = None, limit: int = 1000, page: int = 0, page_size: int = 50, db: Session = Depends(get_db)):
    """branch_id: a showroom id, or 'warehouse'. With page >= 1 the list is paged (page_size rows per page) and the total is returned."""
    qy = db.query(StockUnit).filter(StockUnit.is_active == True)  # noqa: E712
    if status == "DELIVERED": qy = qy.filter(StockUnit.chassis_no.in_(svc.delivered_chassis_q(db)))     # handed over to a customer
    elif status == "IN_STOCK": qy = svc.not_delivered(db, qy.filter(StockUnit.status == "IN_STOCK"))     # delivered bikes are no longer in stock
    elif status == "SOLD": qy = qy.filter(StockUnit.status == "SOLD")
    if branch_id == "warehouse": qy = qy.filter(StockUnit.branch_id.is_(None))
    elif branch_id and branch_id.isdigit(): qy = qy.filter(StockUnit.branch_id == int(branch_id))
    if place == "showroom": qy = qy.filter(StockUnit.branch_id.isnot(None))      # allocated to a showroom
    elif place == "warehouse": qy = qy.filter(StockUnit.branch_id.is_(None))      # not yet allocated
    if family: qy = qy.filter(StockUnit.family == family.upper())
    if model: qy = qy.filter(StockUnit.model_name == model)
    if color: qy = qy.filter(StockUnit.color == color)
    if q:
        t = f"%{q.strip()}%"
        qy = qy.filter(or_(StockUnit.chassis_no.ilike(t), StockUnit.engine_no.ilike(t), StockUnit.model_name.ilike(t), StockUnit.color.ilike(t),
                         StockUnit.supplier_invoice_no.ilike(t), StockUnit.supplier.ilike(t), StockUnit.color_code.ilike(t)))
    names = {b.branch_id: b.name for b in db.query(Branch).all()}
    qy = qy.order_by(StockUnit.model_name, StockUnit.color, StockUnit.chassis_no, StockUnit.id)
    if page and page >= 1:
        size = max(10, min(page_size, 200))
        total = qy.order_by(None).count()
        pages = max(1, -(-total // size))
        page = min(page, pages)
        rows = qy.offset((page - 1) * size).limit(size).all()
        info = svc.delivery_info(db, [u.chassis_no for u in rows]) if status == "DELIVERED" else {}
        return {"rows": [svc.unit_dict(names, u, info.get(u.chassis_no)) for u in rows], "total": total, "page": page, "page_size": size, "pages": pages}
    rows = qy.limit(min(limit, 3000)).all()
    info = svc.delivery_info(db, [u.chassis_no for u in rows]) if status == "DELIVERED" else {}
    return {"rows": [svc.unit_dict(names, u, info.get(u.chassis_no)) for u in rows], "total": len(rows)}


@router.post("/units", dependencies=[Depends(require_roles(*MANAGE))])
def add_unit(body: UnitIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    u = svc.create_unit(db, user, body.model_dump())
    db.commit()
    names = {b.branch_id: b.name for b in db.query(Branch).all()}
    return svc.unit_dict(names, u)


@router.get("/units/{unit_id}/journey", dependencies=[Depends(require_roles(*VIEW_ALL))])
def unit_journey(unit_id: int, db: Session = Depends(get_db)):
    u = db.get(StockUnit, unit_id)
    if not u:
        raise HTTPException(404, "Bike not found")
    return svc.journey(db, u)


@router.put("/units/{unit_id}", dependencies=[Depends(require_roles(*MANAGE))])
def edit_unit(unit_id: int, body: UnitEdit, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    u = svc.edit_unit(db, user, unit_id, body.model_dump(exclude_unset=True))
    db.commit()
    return svc.unit_dict({b.branch_id: b.name for b in db.query(Branch).all()}, u)


@router.post("/units/{unit_id}/remove", dependencies=[Depends(require_roles(*MANAGE))])
def remove_unit(unit_id: int, body: RemoveIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    svc.remove_unit(db, user, unit_id, body.note)
    db.commit()
    return {"ok": True}


@router.post("/units/bulk", dependencies=[Depends(require_roles(*MANAGE))])
def bulk(body: BulkIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """Several bikes of one model and colour: paste the chassis numbers (one per line)."""
    out = svc.bulk_add(db, user, body.model_dump())
    db.commit()
    return out


@router.post("/move", dependencies=[Depends(require_roles(*MANAGE))])
def move(body: MoveIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    out = svc.move_units(db, user, body.model_dump())
    db.commit()
    return out


@router.post("/upload", dependencies=[Depends(require_roles(*MANAGE))])
async def upload_file(file: UploadFile = File(...), apply: bool = Form(False), user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """Supplier stock Excel / CSV. apply=false checks the file only; apply=true saves the new bikes (existing chassis numbers are skipped)."""
    return upload.run(db, user, file.filename, await file.read(), apply)


@router.get("/events", dependencies=[Depends(require_roles(*VIEW_ALL))])
def events(q: Optional[str] = None, limit: int = 300, db: Session = Depends(get_db)):
    names = {b.branch_id: b.name for b in db.query(Branch).all()}
    qy = db.query(StockUnitEvent, StockUnit).join(StockUnit, StockUnit.id == StockUnitEvent.unit_id)
    if q:
        t = f"%{q.strip()}%"
        qy = qy.filter(or_(StockUnit.chassis_no.ilike(t), StockUnit.model_name.ilike(t)))
    out = []
    for e, u in qy.order_by(StockUnitEvent.created_at.desc(), StockUnitEvent.id.desc()).limit(min(limit, 1000)).all():
        out.append({"id": e.id, "at": e.created_at, "event": e.event, "chassis_no": u.chassis_no, "model_name": u.model_name, "color": u.color,
                    "from": names.get(e.from_branch_id, "Warehouse") if (e.from_branch_id or e.event in ("ALLOCATED", "REMOVED")) else None,
                    "to": names.get(e.to_branch_id, "Warehouse") if e.to_branch_id or e.event == "ADDED" else None,
                    "by": e.by_user.full_name if e.by_user else None, "note": e.note})
    return {"rows": out}

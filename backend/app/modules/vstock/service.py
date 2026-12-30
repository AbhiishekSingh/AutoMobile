"""Vehicle stock rules (per-bike). Counts always come from the bike rows, so they cannot drift."""
import re
from collections import defaultdict

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.modules.users.models import Branch
from app.modules.vstock.models import StockUnit, StockUnitEvent

FAMILIES = ("DUKE", "ADVENTURE", "RC", "ENDURO", "OTHER")
FAMILY_LABEL = {"DUKE": "Duke", "ADVENTURE": "Adventure", "RC": "RC", "ENDURO": "Enduro", "OTHER": "Other"}


def family_of(model_name: str) -> str:
    """Vehicle family from the supplier's model name (KTM 390 Adventure S -> ADVENTURE, 250 Duke -> DUKE, RC 160 -> RC)."""
    n = (model_name or "").upper()
    if "ADVENTURE" in n or re.search(r"\bADV\b", n): return "ADVENTURE"
    if "ENDURO" in n: return "ENDURO"
    if re.search(r"\bRC\b", n): return "RC"
    if "DUKE" in n: return "DUKE"
    return "OTHER"


def clean(s) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip()


def norm_chassis(s) -> str:
    c = re.sub(r"\s+", "", str(s or "")).upper()
    if not re.fullmatch(r"[A-Z0-9]{6,25}", c):
        raise HTTPException(400, "Chassis number must be 6-25 letters / digits")
    return c


def place_name(db: Session, branch_id):
    if branch_id is None:
        return "Warehouse"
    b = db.get(Branch, branch_id)
    return b.name if b else f"Branch {branch_id}"


def add_event(db, unit, event, user, frm=None, to=None, note=None):
    db.add(StockUnitEvent(unit_id=unit.id, event=event, from_branch_id=frm, to_branch_id=to, note=note, by_user_id=user.user_id if user else None))


def create_unit(db: Session, user, d: dict) -> StockUnit:
    chassis = norm_chassis(d.get("chassis_no"))
    name = clean(d.get("model_name"))
    if not name:
        raise HTTPException(400, "Enter the model name")
    bid = d.get("branch_id")
    if bid is not None and not db.get(Branch, bid):
        raise HTTPException(400, "Unknown showroom")
    old = db.query(StockUnit).filter(StockUnit.chassis_no == chassis).first()
    if old:
        where = "sold" if old.status == "SOLD" else f"in stock at {place_name(db, old.branch_id)}"
        raise HTTPException(409, f"Chassis {chassis} already exists ({where})")
    u = StockUnit(chassis_no=chassis, engine_no=clean(d.get("engine_no")) or None, model_code=clean(d.get("model_code")) or None,
                  model_name=name, family=family_of(name), color_code=clean(d.get("color_code")) or None, color=clean(d.get("color")),
                  branch_id=bid, status="IN_STOCK", supplier=clean(d.get("supplier")) or None, supplier_invoice_no=clean(d.get("supplier_invoice_no")) or None,
                  supplier_invoice_date=d.get("supplier_invoice_date"), received_on=d.get("received_on"), cost=d.get("cost"),
                  note=clean(d.get("note")) or None, created_by_user_id=user.user_id)
    db.add(u); db.flush()
    add_event(db, u, "ADDED", user, to=bid, note=u.note)
    return u


def delivered_chassis_q(db: Session):
    """Chassis numbers of bikes already handed over: the customer's invoice carries the chassis and the lead reached DELIVERED
    (a lead is later moved on to CLOSED by the CRE review, so the stage history is checked too). Worked out each time - nothing stored."""
    from app.modules.handoffs.models import InvoiceDetail
    from app.modules.leads.models import EnquiryStage, Lead, StageHistory
    gone = db.query(Lead.lead_id).filter(Lead.enquiry_stage == EnquiryStage.DELIVERED)
    was = db.query(StageHistory.lead_id).filter(StageHistory.to_stage == "DELIVERED")
    return db.query(InvoiceDetail.chassis_no).filter(or_(InvoiceDetail.lead_id.in_(gone), InvoiceDetail.lead_id.in_(was)))


def not_delivered(db: Session, q):
    """Leave delivered bikes out of a StockUnit query (they are no longer in the showroom)."""
    return q.filter(~StockUnit.chassis_no.in_(delivered_chassis_q(db)))


def delivery_info(db: Session, chassis: list) -> dict:
    """chassis -> {customer, pba, lead_id} for those chassis numbers that were delivered."""
    if not chassis:
        return {}
    from app.modules.handoffs.models import InvoiceDetail
    from app.modules.leads.models import Customer, Lead
    from app.modules.users.models import AppUser
    ok = {r[0] for r in delivered_chassis_q(db).filter(InvoiceDetail.chassis_no.in_(chassis)).all()}
    if not ok:
        return {}
    rows = (db.query(InvoiceDetail.chassis_no, Lead.lead_id, Customer.full_name, AppUser.full_name)
            .join(Lead, Lead.lead_id == InvoiceDetail.lead_id).join(Customer, Customer.customer_id == Lead.customer_id)
            .outerjoin(AppUser, AppUser.user_id == Lead.assigned_user_id).filter(InvoiceDetail.chassis_no.in_(list(ok))).all())
    return {c: {"customer": cu, "pba": pb, "lead_id": lid} for c, lid, cu, pb in rows}


def journey(db: Session, u: StockUnit) -> dict:
    """Where one bike is on its way to the customer: In stock > At showroom > Allotted > Invoiced > Delivered.
    Every date comes from something already recorded (stock events, the GM's allotment, the invoice, the delivery) - nothing is stored for this."""
    from app.modules.handoffs.models import DeliveryRecord, InvoiceDetail
    from app.modules.leads.models import Lead, StageHistory
    from app.modules.stock_requests.models import StockRequest
    d = {}
    d["stock"] = u.received_on or (u.created_at.date() if u.created_at else None)
    ev = (db.query(StockUnitEvent).filter(StockUnitEvent.unit_id == u.id, StockUnitEvent.to_branch_id.isnot(None))
          .order_by(StockUnitEvent.created_at).first())
    d["showroom"] = ev.created_at.date() if ev else (u.created_at.date() if u.branch_id is not None and u.created_at else None)
    rq = (db.query(StockRequest).filter(StockRequest.unit_id == u.id, StockRequest.status == "ALLOCATED")
          .order_by(StockRequest.decided_at.desc()).first())
    d["allotted"] = rq.decided_at.date() if rq and rq.decided_at else None
    inv = db.query(InvoiceDetail).filter(InvoiceDetail.chassis_no == u.chassis_no).first()
    d["invoiced"] = (inv.invoice_date or (inv.created_at.date() if getattr(inv, "created_at", None) else None)) if inv else None
    delivered = False
    d["delivered"] = None
    if inv:
        lead = db.get(Lead, inv.lead_id)
        sh = (db.query(StageHistory).filter(StageHistory.lead_id == inv.lead_id, StageHistory.to_stage == "DELIVERED")
              .order_by(StageHistory.changed_at).first())
        delivered = bool(sh) or (lead is not None and lead.enquiry_stage.value == "DELIVERED")
        if delivered:
            dr = db.query(DeliveryRecord).filter(DeliveryRecord.lead_id == inv.lead_id).first()
            d["delivered"] = (dr.delivery_date if dr and dr.delivery_date else (sh.changed_at.date() if sh else None))
    keys = [("stock", "In stock"), ("showroom", "At showroom"), ("allotted", "Allotted"), ("invoiced", "Invoiced"), ("delivered", "Delivered")]
    reached = {"stock": True, "showroom": u.branch_id is not None or d["showroom"] is not None, "allotted": d["allotted"] is not None,
               "invoiced": inv is not None, "delivered": delivered}
    last = max(i for i, (k, _) in enumerate(keys) if reached[k])           # a step after a reached one is also done (e.g. sold without a stock request)
    steps = []
    for i, (k, label) in enumerate(keys):
        state = "todo" if i > last else ("delivered" if (k == "delivered") else ("current" if i == last else "done"))
        steps.append({"key": k, "label": label, "date": d[k].isoformat() if d[k] and i <= last else None, "state": state})
    return {"steps": steps, "delivered": delivered}


def showroom(db: Session, branch_ids: list) -> dict:
    """The bikes at a showroom for the PBA / CRE 'Stock at showroom' card: model, colour, chassis, engine and where each one is -
    In stock, Allotted (held for a customer), Invoiced (invoiced, not yet handed over) or Delivered this month - with the customer."""
    from datetime import datetime
    from app.modules.handoffs.models import InvoiceDetail
    from app.modules.leads.models import Customer, EnquiryStage, Lead, StageHistory
    from app.modules.stock_requests.models import StockRequest
    from app.core.database import now_ist
    units = db.query(StockUnit).filter(StockUnit.is_active == True, StockUnit.branch_id.in_(branch_ids or [-1])).all()  # noqa: E712
    ids = [u.id for u in units]
    chas = [u.chassis_no for u in units]
    def cust(lead_ids):
        if not lead_ids:
            return {}
        return {lid: n for lid, n in db.query(Lead.lead_id, Customer.full_name).join(Customer, Customer.customer_id == Lead.customer_id).filter(Lead.lead_id.in_(list(lead_ids))).all()}
    inv = {c: lid for c, lid in db.query(InvoiceDetail.chassis_no, InvoiceDetail.lead_id).filter(InvoiceDetail.chassis_no.in_(chas or [""])).all()}
    gone = {r[0] for r in delivered_chassis_q(db).filter(InvoiceDetail.chassis_no.in_(chas or [""])).all()}
    held = {uid: lid for uid, lid in db.query(StockRequest.unit_id, StockRequest.lead_id).filter(StockRequest.unit_id.in_(ids or [-1]), StockRequest.status == "ALLOCATED").all()}
    names = cust(set(inv.values()) | {l for l in held.values() if l})
    month0 = now_ist().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    dl_at = {}
    for lid, at in db.query(StageHistory.lead_id, func.min(StageHistory.changed_at)).filter(StageHistory.to_stage == "DELIVERED", StageHistory.lead_id.in_(list(inv.values()) or [-1])).group_by(StageHistory.lead_id).all():
        dl_at[lid] = at
    rows, counts = [], {"in_showroom": 0, "allotted": 0, "invoiced": 0, "delivered_month": 0}
    order = {"IN_STOCK": 0, "ALLOTTED": 1, "INVOICED": 2, "DELIVERED": 3}
    for u in units:
        lid = inv.get(u.chassis_no)
        if u.chassis_no in gone:
            at = dl_at.get(lid)
            if at is None or at < month0:
                continue                                   # delivered in an earlier month: no longer at the showroom
            st, cu = "DELIVERED", names.get(lid); counts["delivered_month"] += 1
        else:
            counts["in_showroom"] += 1
            if lid:
                st, cu = "INVOICED", names.get(lid); counts["invoiced"] += 1
            elif held.get(u.id):
                st, cu = "ALLOTTED", names.get(held[u.id]); counts["allotted"] += 1
            else:
                st, cu = "IN_STOCK", None
        rows.append({"id": u.id, "model": u.model_name, "color": u.color, "chassis_no": u.chassis_no, "engine_no": u.engine_no, "status": st, "customer": cu})
    rows.sort(key=lambda r: (order[r["status"]], r["model"] or "", r["color"] or ""))
    return {"counts": counts, "rows": rows[:1000]}


def unit_dict(db_names: dict, u: StockUnit, info: dict | None = None) -> dict:
    """What the Stock page may see (Owner / GM / Admin only). NDP is deliberately NOT included.
    info = the delivery details for this bike (customer + PBA), when it has been delivered."""
    d = info or {}
    return {"delivered": bool(d), "customer_name": d.get("customer"), "pba_name": d.get("pba"), "delivered_lead_id": d.get("lead_id"), **{"id": u.id, "chassis_no": u.chassis_no, "engine_no": u.engine_no, "model_code": u.model_code, "model_name": u.model_name,
            "family": u.family, "family_label": FAMILY_LABEL.get(u.family, u.family), "color_code": u.color_code, "color": u.color,
            "branch_id": u.branch_id, "location": db_names.get(u.branch_id, "Warehouse") if u.branch_id else "Warehouse", "status": u.status,
            "supplier": u.supplier, "cost": u.cost, "supplier_invoice_no": u.supplier_invoice_no, "supplier_invoice_date": u.supplier_invoice_date, "received_on": u.received_on,
            "lead_id": u.lead_id, "sold_at": u.sold_at, "note": u.note, "is_active": u.is_active}}


def summary(db: Session, branch_ids=None):
    """Counts of bikes IN STOCK: family -> model -> colour, split by place.
    branch_ids None = the whole dealership (warehouse + all showrooms); a list = just those showrooms (no warehouse)."""
    names = {b.branch_id: b.name for b in db.query(Branch).filter(Branch.is_active == True).all()}  # noqa: E712
    show = list(names) if branch_ids is None else [b for b in branch_ids if b in names]
    q = not_delivered(db, db.query(StockUnit).filter(StockUnit.is_active == True, StockUnit.status == "IN_STOCK"))  # noqa: E712
    fam = {}
    total = {"all": 0, "warehouse": 0, "showrooms": 0}
    per_branch = defaultdict(int)
    for u in q.all():
        wh = u.branch_id is None
        if branch_ids is not None and (wh or u.branch_id not in show):
            continue
        f = fam.setdefault(u.family, {"family": u.family, "label": FAMILY_LABEL.get(u.family, u.family), "total": 0, "models": {}})
        m = f["models"].setdefault(u.model_name, {"model": u.model_name, "total": 0, "warehouse": 0, "by_branch": defaultdict(int), "colors": {}})
        c = m["colors"].setdefault(u.color or "-", {"color": u.color or "-", "total": 0, "warehouse": 0, "by_branch": defaultdict(int)})
        for node in (f, m, c):
            node["total"] += 1
        for node in (m, c):
            if wh: node["warehouse"] += 1
            else: node["by_branch"][u.branch_id] += 1
        total["all"] += 1
        if wh: total["warehouse"] += 1
        else: total["showrooms"] += 1; per_branch[u.branch_id] += 1
    order = {k: i for i, k in enumerate(FAMILIES)}
    out = []
    for f in sorted(fam.values(), key=lambda x: order.get(x["family"], 99)):
        models = []
        for m in sorted(f["models"].values(), key=lambda x: (-x["total"], x["model"])):
            cols = sorted(m["colors"].values(), key=lambda x: (-x["total"], x["color"]))
            models.append({**m, "by_branch": {str(k): v for k, v in m["by_branch"].items()},
                           "colors": [{**c, "by_branch": {str(k): v for k, v in c["by_branch"].items()}} for c in cols]})
        out.append({"family": f["family"], "label": f["label"], "total": f["total"], "models": models})
    return {"totals": total, "families": out, "branches": [{"id": b, "name": names[b], "count": per_branch.get(b, 0)} for b in show]}


def edit_unit(db: Session, user, unit_id: int, d: dict) -> StockUnit:
    u = db.get(StockUnit, unit_id)
    if not u or not u.is_active:
        raise HTTPException(404, "Bike not found")
    changed = []
    if "chassis_no" in d and d["chassis_no"] is not None:
        c = norm_chassis(d["chassis_no"])
        if c != u.chassis_no:
            if db.query(StockUnit).filter(StockUnit.chassis_no == c, StockUnit.id != u.id).first():
                raise HTTPException(409, f"Chassis {c} already exists")
            changed.append(f"chassis {u.chassis_no} -> {c}"); u.chassis_no = c
    for k in ("engine_no", "model_code", "color_code", "color", "supplier", "supplier_invoice_no", "note"):
        if k in d and d[k] is not None and clean(d[k]) != (getattr(u, k) or ""):
            changed.append(f"{k} -> {clean(d[k])}"); setattr(u, k, clean(d[k]) or None if k != "color" else clean(d[k]))
    if d.get("model_name") is not None and clean(d["model_name"]) and clean(d["model_name"]) != u.model_name:
        changed.append(f"model -> {clean(d['model_name'])}"); u.model_name = clean(d["model_name"]); u.family = family_of(u.model_name)
    for k in ("supplier_invoice_date", "received_on"):
        if k in d and d[k] != getattr(u, k):
            changed.append(k); setattr(u, k, d[k])
    if changed:
        add_event(db, u, "EDITED", user, note="; ".join(changed)[:500])
    return u


def remove_unit(db: Session, user, unit_id: int, note: str):
    u = db.get(StockUnit, unit_id)
    if not u or not u.is_active:
        raise HTTPException(404, "Bike not found")
    if u.status == "SOLD":
        raise HTTPException(400, "A sold bike cannot be removed")
    if not clean(note):
        raise HTTPException(400, "Write a reason for removing this bike")
    u.is_active = False
    add_event(db, u, "REMOVED", user, frm=u.branch_id, note=clean(note))


def bulk_add(db: Session, user, d: dict) -> dict:
    parts = [p for p in re.split(r"[\s,;]+", d.get("chassis_list") or "") if p]
    if not parts: raise HTTPException(400, "Paste at least one chassis number")
    if len(parts) > 500: raise HTTPException(400, "Up to 500 chassis numbers at a time")
    added, skipped, seen = 0, [], set()
    for p in parts:
        try:
            c = norm_chassis(p)
            if c in seen: skipped.append({"chassis": c, "reason": "Repeated in the list"}); continue
            seen.add(c)
            create_unit(db, user, {**d, "chassis_no": c}); added += 1
        except HTTPException as e:
            skipped.append({"chassis": p, "reason": e.detail})
    return {"added": added, "skipped": skipped}


def move_units(db: Session, user, d: dict) -> dict:
    """Allocate (warehouse -> showroom) or transfer (showroom -> showroom). Either specific bikes (unit_ids) or a count of a model/colour from one place."""
    to = d.get("to_branch_id")
    if not to or not db.get(Branch, to):
        raise HTTPException(400, "Choose the showroom to move the bikes to")
    ids = d.get("unit_ids") or []
    if ids:
        units = db.query(StockUnit).filter(StockUnit.id.in_(ids)).all()
        if len(units) != len(set(ids)): raise HTTPException(400, "Some bikes were not found")
    else:
        qty = d.get("qty")
        if not isinstance(qty, int) or qty <= 0: raise HTTPException(400, "Enter how many bikes to move")
        if not d.get("model_name"): raise HTTPException(400, "Choose the model")
        q = db.query(StockUnit).filter(StockUnit.is_active == True, StockUnit.status == "IN_STOCK", StockUnit.model_name == d["model_name"])  # noqa: E712
        q = q.filter(StockUnit.branch_id.is_(None)) if d.get("from_branch_id") is None else q.filter(StockUnit.branch_id == d["from_branch_id"])
        if d.get("color"): q = q.filter(StockUnit.color == d["color"])
        units = q.order_by(StockUnit.received_on.asc().nullslast(), StockUnit.id.asc()).limit(qty).all()
        if len(units) < qty:
            raise HTTPException(400, f"Only {len(units)} available at {place_name(db, d.get('from_branch_id'))} - you asked for {qty}")
    for u in units:
        if not u.is_active or u.status != "IN_STOCK": raise HTTPException(400, f"{u.chassis_no} is not in stock")
        if u.branch_id == to: raise HTTPException(400, f"{u.chassis_no} is already at {place_name(db, to)}")
    note = clean(d.get("note")) or None
    for u in units:
        frm = u.branch_id
        u.branch_id = to
        add_event(db, u, "ALLOCATED" if frm is None else "TRANSFERRED", user, frm=frm, to=to, note=note)
    return {"moved": len(units), "to": place_name(db, to)}

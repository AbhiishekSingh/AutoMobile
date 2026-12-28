"""Stock rules: balances come from movements; negative stock is refused."""
from collections import defaultdict

import os
import uuid

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.config import settings
from app.modules.stock.models import MOVE_TYPES, StockItem, StockKind, StockMovement, StockProductImage
from app.modules.users.models import Branch, Role

WH = None   # warehouse = branch_id NULL


def _effects(m):
    """[(place, signed qty)] for a movement. place = branch_id or None (warehouse)."""
    t, q = m.move_type, m.qty
    if t == "RECEIVE":
        return [(None, q)]
    if t == "ALLOCATE":
        return [(None, -q), (m.to_branch_id, q)]
    if t == "TRANSFER":
        return [(m.from_branch_id, -q), (m.to_branch_id, q)]
    if t == "RECEIPT":
        return [(m.to_branch_id, q)]
    if t == "ISSUE":
        return [(m.from_branch_id, -q)]
    if t == "COUNT":
        return [(m.to_branch_id, q)]     # q is signed; place in to_branch_id (None = warehouse)
    return []


def balances(db: Session, item_id=None):
    """{item_id: {place: qty}} plus totals received/issued per item."""
    qy = db.query(StockMovement)
    if item_id:
        qy = qy.filter(StockMovement.item_id == item_id)
    bal = defaultdict(lambda: defaultdict(int))
    recv = defaultdict(int)
    issued = defaultdict(int)
    for m in qy.all():
        for place, d in _effects(m):
            bal[m.item_id][place] += d
        if m.move_type in ("RECEIVE", "RECEIPT"):
            recv[m.item_id] += m.qty
        if m.move_type == "ISSUE":
            issued[m.item_id] += m.qty
    return bal, recv, issued


def _name(db, place):
    if place is None:
        return "Warehouse"
    b = db.get(Branch, place)
    return b.name if b else f"Branch {place}"


def record(db: Session, user, d: dict) -> StockMovement:
    t = (d.get("move_type") or "").upper()
    if t not in MOVE_TYPES:
        raise HTTPException(400, "Unknown stock action")
    item = db.get(StockItem, d.get("item_id"))
    if not item or not item.is_active:
        raise HTTPException(400, "Pick a stock item")
    if item.kind == "VEHICLE":
        raise HTTPException(400, "Vehicles are managed under Stock > Vehicles (per bike)")
    is_owner = user.role in (Role.OWNER, Role.GM, Role.ADMIN)    # Owner, GM and Admin all handle accessories stock
    own = set(user.branch_ids or ([user.branch_id] if user.branch_id else []))
    frm, to = d.get("from_branch_id"), d.get("to_branch_id")
    qty = d.get("qty")
    if t != "COUNT":
        if not isinstance(qty, int) or qty <= 0:
            raise HTTPException(400, "Quantity must be a whole number above zero")
    # who may do what
    if t in ("RECEIVE", "ALLOCATE", "TRANSFER") and not is_owner:
        raise HTTPException(403, "Only the Owner, GM or Admin can receive into the warehouse, allocate or transfer stock")
    if not is_owner:
        raise HTTPException(403, "Not allowed")
    # shape
    if t == "ALLOCATE":
        frm = None
        if not to: raise HTTPException(400, "Choose the showroom to allocate to")
    if t == "TRANSFER":
        if not frm or not to or frm == to: raise HTTPException(400, "Choose two different showrooms")
    if t == "RECEIPT" and not to: raise HTTPException(400, "Choose the showroom")
    if t == "ISSUE" and not frm: raise HTTPException(400, "Choose the showroom")
    if t == "RECEIVE": frm = to = None
    if t in ("RECEIPT", "ISSUE", "TRANSFER", "ALLOCATE"):
        for bid in (frm, to):
            if bid and not db.get(Branch, bid): raise HTTPException(400, "Unknown showroom")
    bal, _, _ = balances(db, item.id)
    cur = bal[item.id]
    if t == "COUNT":
        counted = d.get("counted_qty")
        if not isinstance(counted, int) or counted < 0:
            raise HTTPException(400, "Enter the counted quantity (0 or more)")
        place = to
        qty = counted - cur.get(place, 0)
        if qty == 0:
            raise HTTPException(400, "Counted quantity matches the system - nothing to record")
        d["counted_qty"] = counted
        if not (d.get("note") or "").strip():
            raise HTTPException(400, "Add a note explaining the difference")
    else:
        src = frm if t in ("TRANSFER", "ISSUE") else (None if t == "ALLOCATE" else "x")
        if src != "x" and cur.get(src, 0) < qty:
            raise HTTPException(400, f"Only {cur.get(src, 0)} available at {_name(db, src)} - stock cannot go below zero")
    m = StockMovement(item_id=item.id, move_type=t, from_branch_id=frm, to_branch_id=to, qty=qty,
                      counted_qty=d.get("counted_qty"), reference=(d.get("reference") or "").strip() or None,
                      received_by=(d.get("received_by") or "").strip() or None,
                      note=(d.get("note") or "").strip() or None, by_user_id=user.user_id)
    db.add(m); db.flush()
    return m


SIZE_ORDER = {"XS": 0, "S": 1, "M": 2, "L": 3, "XL": 4, "XXL": 5, "2XL": 5, "3XL": 6}


def size_key(v):
    return (SIZE_ORDER.get((v or "").upper(), 50), v or "")


def item_dict(i):
    return {"id": i.id, "kind": i.kind, "name": i.name, "variant": i.variant, "color": i.color,
            "sub_type": i.sub_type or "", "price": i.price, "details": i.details or "",
            "label": " · ".join(x for x in (i.sub_type, i.name, i.variant, i.color) if x)}


def summary(db: Session, branch_ids=None):
    """branch_ids None = whole dealership (incl. warehouse); list = just those showrooms."""
    items = db.query(StockItem).filter(StockItem.is_active == True).order_by(StockItem.kind, StockItem.name).all()  # noqa: E712
    pics = {(k, st or "", n) for k, st, n in db.query(StockProductImage.kind, StockProductImage.sub_type, StockProductImage.name).all()}
    bal, recv, issued = balances(db)
    branches = {b.branch_id: b.name for b in db.query(Branch).filter(Branch.is_active == True).all()}  # noqa: E712
    show = list(branches) if branch_ids is None else [b for b in branch_ids if b in branches]
    kinds = {k.value: {"available_total": 0, "warehouse": 0, "allocated": 0, "received": 0, "issued": 0} for k in StockKind}
    rows, per_branch = [], {b: {k.value: 0 for k in StockKind} for b in show}
    for i in items:
        b = bal[i.id]
        at = {bid: b.get(bid, 0) for bid in show}
        wh = b.get(None, 0) if branch_ids is None else 0
        k = kinds[i.kind]
        k["available_total"] += sum(at.values()) + wh
        k["warehouse"] += wh
        k["allocated"] += sum(at.values())
        if branch_ids is None:
            k["received"] += recv[i.id]; k["issued"] += issued[i.id]
        for bid, q in at.items(): per_branch[bid][i.kind] += q
        rows.append({**item_dict(i), "has_image": (i.kind, i.sub_type or "", i.name) in pics, "warehouse": wh, "by_branch": at, "total": sum(at.values()) + wh,
                     "received": recv[i.id] if branch_ids is None else None,
                     "issued": issued[i.id] if branch_ids is None else None})
    return {"kinds": kinds, "items": rows, "branches": [{"id": b, "name": branches[b], **per_branch[b]} for b in show]}


# ---- product pictures ---------------------------------------------------------------------
IMAGE_TYPES = {".jpg": ("image/jpeg", (b"\xff\xd8\xff",)), ".jpeg": ("image/jpeg", (b"\xff\xd8\xff",)),
               ".png": ("image/png", (b"\x89PNG",)), ".webp": ("image/webp", (b"RIFF",))}
IMAGE_MAX_MB = 5


def _root() -> str:
    return os.path.abspath(settings.UPLOAD_DIR)


def image_full_path(stored_path: str) -> str:
    path = os.path.abspath(os.path.join(_root(), stored_path))
    if not path.startswith(_root() + os.sep):
        raise HTTPException(404, "Picture not found")
    return path


def save_image(file: UploadFile) -> dict:
    """Validate (JPG / PNG / WebP, up to 5 MB) and store a product picture under UPLOAD_DIR/accessories."""
    name = os.path.basename(file.filename or "")
    ext = os.path.splitext(name)[1].lower()
    if ext not in IMAGE_TYPES:
        raise HTTPException(400, "Only JPG, PNG or WebP pictures can be uploaded")
    content_type, magics = IMAGE_TYPES[ext]
    data = file.file.read(IMAGE_MAX_MB * 1024 * 1024 + 1)
    if not data:
        raise HTTPException(400, "The picture is empty")
    if len(data) > IMAGE_MAX_MB * 1024 * 1024:
        raise HTTPException(400, f"The picture is too large. The limit is {IMAGE_MAX_MB} MB")
    if not any(data.startswith(m) for m in magics):
        raise HTTPException(400, f"This file doesn't look like a real {ext[1:].upper()} picture")
    rel = os.path.join("accessories", f"{uuid.uuid4().hex}{ext}")
    os.makedirs(os.path.join(_root(), "accessories"), exist_ok=True)
    with open(os.path.join(_root(), rel), "wb") as out:
        out.write(data)
    return {"stored_path": rel, "content_type": content_type}


def set_product_image(db: Session, kind: str, sub_type: str, name: str, saved: dict) -> StockProductImage:
    """Attach (or replace) the picture of one product. Caller commits."""
    row = db.query(StockProductImage).filter(StockProductImage.kind == kind, StockProductImage.sub_type == sub_type,
                                             StockProductImage.name == name).first()
    old = row.stored_path if row else None
    if row:
        row.stored_path, row.content_type = saved["stored_path"], saved["content_type"]
    else:
        row = StockProductImage(kind=kind, sub_type=sub_type, name=name, **saved); db.add(row)
    if old and old != saved["stored_path"]:
        try: os.remove(image_full_path(old))
        except (FileNotFoundError, HTTPException): pass
    return row


def delete_image_file(stored_path: str) -> None:
    try: os.remove(image_full_path(stored_path))
    except (FileNotFoundError, HTTPException): pass

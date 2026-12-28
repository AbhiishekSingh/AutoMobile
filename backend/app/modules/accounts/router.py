"""Accounts section (Owner / GM / Admin).

  GET  /accounts/summary                  headline numbers
  GET  /accounts/payments                 every customer payment + bank-reconciliation state
  POST /accounts/payments/reconcile       mark payments Reconciled (ids, bank_ref)   |  DELETE .../{id}/reconcile  to undo
  GET/POST/PATCH /accounts/bills          payables (vendor bills);  POST /accounts/bills/{id}/pay
  GET  /accounts/cancellations            cancelled bookings + refund state;  PUT /accounts/cancellations/{lead_id}/refund
  GET  /accounts/customers  (+ /{lead_id})  customer-wise price breakup and payments
Every change is written to the audit log with the user and time.
"""
from datetime import date, timedelta
from types import SimpleNamespace
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db, now_ist
from app.core.deps import get_current_user, require_roles
from app.modules.accounts import service as svc
from app.modules.accounts.models import AccountsPermission, LedgerBooking, LedgerEntry, PaymentRecon, Refund, VendorBill
from app.modules.audit.service import record_changes
from app.modules.handoffs.models import AtwApproval, InsuranceCase, InvoiceDetail
from app.modules.leads.models import BikeModel, Lead
from app.modules.owner.service import sales_snapshot
from app.modules.payments.models import Booking, Payment
from app.modules.payments.service import MODE_LABELS, latest_quotation, money
from app.modules.users.models import AppUser, Branch
from app.modules.vstock.models import StockUnit

ROLES = ("OWNER", "GM", "ADMIN")
router = APIRouter(prefix="/accounts", tags=["accounts"], dependencies=[Depends(require_roles(*ROLES))])


def _f(v): return float(v) if v is not None else None


def need(action: str):
    """Dependency: the logged-in role must be allowed to do this accounting action (set under Permissions)."""
    def check(user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
        if not svc.can(db, user.role.value, action):
            raise HTTPException(403, f"You do not have permission to: {svc.ACTIONS[action].lower()}. Ask the Owner to allow it.")
    return Depends(check)


class PermIn(BaseModel):
    action: str
    role: str
    allowed: bool


@router.get("/permissions")
def get_permissions(user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    m = svc.permission_map(db)
    return {"actions": [{"key": k, "label": v} for k, v in svc.ACTIONS.items()], "roles": ["OWNER", *svc.CONFIGURABLE_ROLES],
            "matrix": m, "mine": {a: m[a].get(user.role.value, False) for a in svc.ACTIONS},
            "can_configure": user.role.value in ("OWNER", "ADMIN")}


@router.put("/permissions")
def set_permissions(body: list[PermIn], user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role.value not in ("OWNER", "ADMIN"):
        raise HTTPException(403, "Only the Owner or Admin can change who may edit accounts")
    for p in body:
        if p.action not in svc.ACTIONS: raise HTTPException(400, f"Unknown action {p.action}")
        if p.role not in svc.CONFIGURABLE_ROLES: raise HTTPException(400, "The Owner always keeps every permission")
        row = db.query(AccountsPermission).filter(AccountsPermission.action == p.action, AccountsPermission.role == p.role).first()
        before = {"allowed": row.allowed if row else True}
        if not row:
            row = AccountsPermission(action=p.action, role=p.role, allowed=p.allowed); db.add(row); db.flush()
        row.allowed, row.updated_by_user_id = p.allowed, user.user_id
        if before["allowed"] != p.allowed:
            record_changes(db, entity_type="accounts_permission", entity_id=row.id, before=before, after=row, fields=("allowed",),
                           changed_by_user_id=user.user_id)
    db.commit()
    return get_permissions(user, db)


@router.get("/summary")
def summary(branch_id: Optional[int] = None, db: Session = Depends(get_db)):
    snap = sales_snapshot(db, branch_id)
    cost = sum((r["cost"] or 0) for r in snap); paid = sum(r["paid"] for r in snap)
    out = sum(r["outstanding"] for r in snap)
    today = date.today()
    cq = db.query(func.coalesce(func.sum(Payment.amount), 0)).join(Booking, Booking.booking_id == Payment.booking_id)
    if branch_id: cq = cq.filter(Booking.branch_id == branch_id)
    day = cq.filter(Payment.payment_date == today).scalar()
    month = cq.filter(func.extract("year", Payment.payment_date) == today.year, func.extract("month", Payment.payment_date) == today.month).scalar()
    t = svc.all_totals(db, branch_id)
    return {**t, "booked_value": _f(cost), "received": _f(paid), "receivable": _f(out), "collection_today": _f(day), "collection_month": _f(month),
            "status_counts": {k: sum(1 for r in snap if r["pay_status"] == k) for k in ("PAID", "PARTIALLY_PAID", "PENDING")},
            "branches": [{"id": b.branch_id, "name": b.name} for b in db.query(Branch).order_by(Branch.name).all()]}


# ---------- payments + reconciliation ----------
@router.get("/payments")
def payments(branch_id: Optional[int] = None, date_from: Optional[date] = None, date_to: Optional[date] = None,
             mode: Optional[str] = None, recon: Optional[str] = None, q: Optional[str] = None,
             voucher_type: Optional[str] = None, ledger_mode: Optional[str] = None, db: Session = Depends(get_db)):
    """Every customer payment as one ledger line: Date, Booking, Customer, Branch, Model, Colour, Voucher type, Payment mode,
    Transaction ID (the reference), Credit (this payment) and Total (the vehicle's payable amount)."""
    qq = (db.query(Payment, Booking, Lead, PaymentRecon, LedgerEntry).join(Booking, Booking.booking_id == Payment.booking_id)
          .join(Lead, Lead.lead_id == Payment.lead_id).outerjoin(PaymentRecon, PaymentRecon.payment_id == Payment.payment_id)
          .outerjoin(LedgerEntry, LedgerEntry.payment_id == Payment.payment_id))
    if branch_id: qq = qq.filter(Booking.branch_id == branch_id)
    if date_from: qq = qq.filter(Payment.payment_date >= date_from)
    if date_to: qq = qq.filter(Payment.payment_date <= date_to)
    if mode: qq = qq.filter(Payment.mode == mode)
    if ledger_mode: qq = qq.filter(LedgerEntry.ledger_mode == ledger_mode)
    if recon == "RECONCILED": qq = qq.filter(PaymentRecon.id.isnot(None))
    if recon == "PENDING": qq = qq.filter(PaymentRecon.id.is_(None))
    bn = {b.branch_id: b.name for b in db.query(Branch).all()}
    money_of = {r["lead"].lead_id: (r["cost"], r["paid"]) for r in sales_snapshot(db, branch_id)}
    out = []
    for p, bk, l, rc, le in qq.order_by(Payment.payment_date.desc(), Payment.payment_id.desc()).limit(1000).all():
        cost, paid = money_of.get(l.lead_id, (None, None))
        fully = cost is not None and paid is not None and paid >= cost
        voucher = (le.voucher_type if le and le.voucher_type else None) or svc.auto_voucher(p.mode, p.finance_bank_name, fully)
        row = {"payment_id": p.payment_id, "receipt_no": p.receipt_no, "payment_date": p.payment_date, "amount": _f(money(p.amount)),
               "mode": p.mode, "mode_label": MODE_LABELS.get(p.mode, p.mode), "reference": p.reference, "booking_no": bk.booking_no,
               "customer": l.customer.full_name, "lead_id": l.lead_id, "branch": bn.get(bk.branch_id),
               "has_photo": bool(p.photo_stored_path),
               "model": l.model.name if l.model else None, "color": l.color or None, "total": _f(cost),
               "voucher_type": voucher, "voucher_is_auto": not (le and le.voucher_type), "ledger_mode": le.ledger_mode if le else None,
               "reconciled": bool(rc), "bank_ref": rc.bank_ref if rc else None, "reconciled_at": rc.reconciled_at if rc else None,
               "reconciled_by": rc.reconciled_by.full_name if rc and rc.reconciled_by else None}
        if voucher_type and voucher != voucher_type: continue
        if q and q.lower() not in " ".join(str(row[k] or "") for k in ("receipt_no", "customer", "booking_no", "reference", "model")).lower(): continue
        out.append(row)
    return out


@router.get("/ledger/options")
def ledger_options():
    return {"voucher_types": svc.VOUCHER_TYPES, "ledger_modes": svc.LEDGER_MODES,
            "insurers": [{"value": k, "label": v} for k, v in svc.INSURERS.items()]}


class LedgerPayIn(BaseModel):
    voucher_type: Optional[str] = None
    ledger_mode: Optional[str] = None


@router.put("/payments/{payment_id}/ledger", dependencies=[need("LEDGER")])
def set_ledger_payment(payment_id: int, body: LedgerPayIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    """Choose the Voucher type and / or Payment mode of one payment (only the fields sent are changed)."""
    if not db.get(Payment, payment_id): raise HTTPException(404, "Payment not found")
    d = body.model_dump(exclude_unset=True)
    if d.get("voucher_type") and d["voucher_type"] not in svc.VOUCHER_TYPES: raise HTTPException(400, "Choose a voucher type from the list")
    if d.get("ledger_mode") and d["ledger_mode"] not in svc.LEDGER_MODES: raise HTTPException(400, "Choose a payment mode from the list")
    le = db.query(LedgerEntry).filter(LedgerEntry.payment_id == payment_id).first()
    before = {k: getattr(le, k, None) if le else None for k in d}
    if not le:
        le = LedgerEntry(payment_id=payment_id); db.add(le); db.flush()
    for k, v in d.items(): setattr(le, k, v or None)
    le.updated_by_user_id = user.user_id
    record_changes(db, entity_type="ledger_entry", entity_id=payment_id, before=before, after=le, fields=tuple(d), changed_by_user_id=user.user_id)
    db.commit()
    return {"ok": True, "voucher_type": le.voucher_type, "ledger_mode": le.ledger_mode}


# ---------- the Preview panel: the rest of the ledger row (Insurance, Chassis, Engine, ATW) ----------
def _vehicle_numbers(db, lead_id: int):
    """Chassis + engine from what is already recorded: the invoice details, else the stock unit sold to this lead, else the ATW request."""
    inv = db.query(InvoiceDetail).filter(InvoiceDetail.lead_id == lead_id).first()
    if inv and inv.chassis_no: return inv.chassis_no, inv.engine_no
    su = db.query(StockUnit).filter(StockUnit.lead_id == lead_id).first()
    if su: return su.chassis_no, su.engine_no
    atw = db.query(AtwApproval).filter(AtwApproval.lead_id == lead_id).first()
    return (atw.chassis_no if atw else None), None


@router.get("/ledger/preview/{lead_id}")
def ledger_preview(lead_id: int, db: Session = Depends(get_db)):
    lead = db.get(Lead, lead_id)
    bk = db.query(Booking).filter(Booking.lead_id == lead_id).first()
    if not lead or not bk: raise HTTPException(404, "No booking for this customer")
    r = next((x for x in sales_snapshot(db) if x["lead"].lead_id == lead_id), None)
    cost = r["cost"] if r else None; paid = r["paid"] if r else money(sum(money(p.amount) for p in bk.payments))
    lb = db.query(LedgerBooking).filter(LedgerBooking.lead_id == lead_id).first()
    ins = db.query(InsuranceCase).filter(InsuranceCase.lead_id == lead_id).first()
    atw = db.query(AtwApproval).filter(AtwApproval.lead_id == lead_id).first()
    ch, en = _vehicle_numbers(db, lead_id)
    rc = {x.payment_id: x for x in db.query(PaymentRecon).filter(PaymentRecon.payment_id.in_([p.payment_id for p in bk.payments] or [-1])).all()}
    return {"lead_id": lead_id, "customer": lead.customer.full_name, "mobile": lead.customer.phone, "booking_no": bk.booking_no,
            "branch": lead.branch.name if getattr(lead, "branch", None) else None,
            "model": lead.model.name if lead.model else None, "color": lead.color or None, "stage": lead.enquiry_stage.value,
            **_breakup(db, lead, bk, cost, paid),
            "insurance": (lb.insurance if lb and lb.insurance else None) or (ins.policy_type if ins and ins.policy_type in svc.INSURERS else None),
            "insurance_is_auto": not (lb and lb.insurance),
            "chassis_no": (lb.chassis_no if lb and lb.chassis_no else None) or ch, "chassis_is_auto": not (lb and lb.chassis_no),
            "engine_no": (lb.engine_no if lb and lb.engine_no else None) or en, "engine_is_auto": not (lb and lb.engine_no),
            "atw_status": atw.status if atw else None,
            "payments": [{"payment_id": p.payment_id, "receipt_no": p.receipt_no, "payment_date": p.payment_date, "amount": _f(money(p.amount)),
                          "mode": MODE_LABELS.get(p.mode, p.mode), "reference": p.reference, "has_photo": bool(p.photo_stored_path),
                          "reconciled": p.payment_id in rc} for p in bk.payments]}


class LedgerBookingIn(BaseModel):
    insurance: Optional[str] = None
    chassis_no: Optional[str] = None
    engine_no: Optional[str] = None


@router.put("/ledger/booking/{lead_id}", dependencies=[need("LEDGER")])
def set_ledger_booking(lead_id: int, body: LedgerBookingIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if not db.query(Booking).filter(Booking.lead_id == lead_id).first(): raise HTTPException(404, "No booking for this customer")
    d = body.model_dump(exclude_unset=True)
    if d.get("insurance") and d["insurance"] not in svc.INSURERS: raise HTTPException(400, "Choose an insurance company from the list")
    for k in ("chassis_no", "engine_no"):
        if k in d: d[k] = "".join((d[k] or "").upper().split()) or None
    lb = db.query(LedgerBooking).filter(LedgerBooking.lead_id == lead_id).first()
    before = {k: getattr(lb, k, None) if lb else None for k in d}
    if not lb:
        lb = LedgerBooking(lead_id=lead_id); db.add(lb); db.flush()
    for k, v in d.items(): setattr(lb, k, v or None)
    lb.updated_by_user_id = user.user_id
    record_changes(db, entity_type="ledger_booking", entity_id=lead_id, before=before, after=lb, fields=tuple(d), changed_by_user_id=user.user_id)
    db.commit()
    return {"ok": True}


# ---------- collection: money received, by day / branch / mode ----------
@router.get("/collection")
def collection(branch_id: Optional[int] = None, date_from: Optional[date] = None, date_to: Optional[date] = None, db: Session = Depends(get_db)):
    today = date.today()
    date_from = date_from or today.replace(day=1)
    date_to = date_to or today
    q = (db.query(Payment, Booking).join(Booking, Booking.booking_id == Payment.booking_id)
         .filter(Payment.payment_date >= date_from, Payment.payment_date <= date_to))
    if branch_id: q = q.filter(Booking.branch_id == branch_id)
    bn = {b.branch_id: b.name for b in db.query(Branch).all()}
    rec = {x[0] for x in db.query(PaymentRecon.payment_id).all()}
    by_day, by_branch, by_mode = {}, {}, {}
    total = Decimal(0); recon_amt = Decimal(0); n = 0
    for p, bk in q.all():
        a = money(p.amount); total += a; n += 1
        if p.payment_id in rec: recon_amt += a
        d = by_day.setdefault(p.payment_date, {"date": p.payment_date, "count": 0, "amount": Decimal(0)}); d["count"] += 1; d["amount"] += a
        b = by_branch.setdefault(bk.branch_id, {"branch": bn.get(bk.branch_id) or "—", "count": 0, "amount": Decimal(0)}); b["count"] += 1; b["amount"] += a
        m = by_mode.setdefault(p.mode, {"mode": MODE_LABELS.get(p.mode, p.mode), "count": 0, "amount": Decimal(0)}); m["count"] += 1; m["amount"] += a
    fl = lambda rows, key: sorted(({**r, "amount": _f(r["amount"])} for r in rows), key=key)
    return {"date_from": date_from, "date_to": date_to, "total": _f(total), "count": n, "reconciled_amount": _f(recon_amt),
            "unreconciled_amount": _f(total - recon_amt),
            "cash": _f(by_mode.get("CASH", {}).get("amount", 0)), "finance": _f(by_mode.get("FINANCE", {}).get("amount", 0)),
            "bank": _f(total - by_mode.get("CASH", {}).get("amount", 0) - by_mode.get("FINANCE", {}).get("amount", 0)),
            "by_day": fl(by_day.values(), lambda r: r["date"]), "by_branch": fl(by_branch.values(), lambda r: -r["amount"]),
            "by_mode": fl(by_mode.values(), lambda r: -r["amount"]),
            "branches": [{"id": b.branch_id, "name": b.name} for b in db.query(Branch).order_by(Branch.name).all()]}


# ---------- Stock Payables: Vehicles (model wise), Helmets, Parking covers, Gloves, Jackets ----------
def _card(db, key: str, branch_id):
    label, cat = svc.STOCK_CARDS[key]
    q = db.query(VendorBill).filter(VendorBill.category == cat)
    if branch_id: q = q.filter(VendorBill.branch_id == branch_id)
    bills = q.all(); today = date.today()
    pend = [b for b in bills if b.status == "PENDING"]
    return label, bills, {"key": key, "label": label, "category": cat,
        "payable": _f(sum((b.amount for b in pend), Decimal(0))), "paid": _f(sum((b.amount for b in bills if b.status == "PAID"), Decimal(0))),
        "bills": len(bills), "pending_bills": len(pend), "qty": sum((b.qty or 0) for b in pend),
        "overdue": _f(sum((b.amount for b in pend if b.due_date and b.due_date < today), Decimal(0))),
        "overdue_count": sum(1 for b in pend if b.due_date and b.due_date < today)}


@router.get("/stock-payables")
def stock_payables(branch_id: Optional[int] = None, db: Session = Depends(get_db)):
    """The totals shown on the five Stock Payables cards, plus the page-level numbers."""
    cards = [_card(db, k, branch_id)[2] for k in svc.STOCK_CARDS]
    t = svc.payables_totals(db, branch_id)
    return {"cards": cards, "total_payable": sum(c["payable"] for c in cards), "due_week": t["due_week"], "due_week_count": t["due_week_count"],
            "overdue": sum(c["overdue"] for c in cards), "overdue_count": sum(c["overdue_count"] for c in cards)}


@router.get("/stock-payables/{key}")
def stock_payables_one(key: str, branch_id: Optional[int] = None, status: Optional[str] = None, db: Session = Depends(get_db)):
    if key not in svc.STOCK_CARDS: raise HTTPException(404, "Unknown stock card")
    label, bills, card = _card(db, key, branch_id)
    today = date.today()
    models = {}
    for b in bills:
        m = models.setdefault(b.model_name or "Model not set", {"model": b.model_name or "Model not set", "bikes": 0, "payable": Decimal(0), "paid": Decimal(0),
                                                              "balance": Decimal(0), "overdue": False, "due_soon": False, "pending": 0})
        m["bikes"] += b.qty or 0; m["payable"] += b.amount
        if b.status == "PAID": m["paid"] += b.amount
        else:
            m["balance"] += b.amount; m["pending"] += 1
            if b.due_date and b.due_date < today: m["overdue"] = True
            elif b.due_date and b.due_date <= today + timedelta(days=7): m["due_soon"] = True
    rows = []
    for m in models.values():
        st = ("Overdue" if m["overdue"] else "Paid" if m["balance"] == 0 else "Due this week" if m["due_soon"] else "Part paid" if m["paid"] > 0 else "Pending")
        rows.append({"model": m["model"], "bikes": m["bikes"], "cost_per_bike": _f(m["payable"] / m["bikes"]) if m["bikes"] else None,
                     "payable": _f(m["payable"]), "paid": _f(m["paid"]), "balance": _f(m["balance"]), "status": st})
    rows.sort(key=lambda r: -(r["balance"] or 0))
    shown = [b for b in bills if not status or b.status == status]
    shown.sort(key=lambda b: (b.status == "PAID", b.due_date or date.max))
    return {"card": card, "by_model": rows if key == "VEHICLES" else None, "bills": [_bill(b) for b in shown],
            "category": card["category"], "modes": list(svc.PAY_MODES),
            "models": sorted({m.name for m in db.query(BikeModel).all()}) if key == "VEHICLES" else [],
            "branches": [{"id": b.branch_id, "name": b.name} for b in db.query(Branch).order_by(Branch.name).all()]}


class ReconIn(BaseModel):
    payment_ids: list[int]
    bank_ref: Optional[str] = None
    note: Optional[str] = None


@router.post("/payments/reconcile", dependencies=[need("RECONCILE")])
def reconcile(body: ReconIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if not body.payment_ids: raise HTTPException(400, "Select at least one payment")
    n = 0
    for pid in dict.fromkeys(body.payment_ids):
        if not db.get(Payment, pid): raise HTTPException(404, f"Payment {pid} not found")
        if db.query(PaymentRecon).filter(PaymentRecon.payment_id == pid).first(): continue
        rc = PaymentRecon(payment_id=pid, bank_ref=(body.bank_ref or "").strip() or None, note=(body.note or "").strip() or None,
                          reconciled_by_user_id=user.user_id)
        db.add(rc); db.flush()
        record_changes(db, entity_type="payment_recon", entity_id=pid, before={"status": "PENDING"}, after=SimpleNamespace(status="RECONCILED"),
                       fields=("status",), changed_by_user_id=user.user_id)
        n += 1
    db.commit()
    return {"reconciled": n}


@router.delete("/payments/{payment_id}/reconcile", dependencies=[need("RECONCILE")])
def unreconcile(payment_id: int, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    rc = db.query(PaymentRecon).filter(PaymentRecon.payment_id == payment_id).first()
    if not rc: raise HTTPException(404, "This payment is not reconciled")
    db.delete(rc)
    record_changes(db, entity_type="payment_recon", entity_id=payment_id, before={"status": "RECONCILED"}, after=SimpleNamespace(status="PENDING"),
                   fields=("status",), changed_by_user_id=user.user_id)
    db.commit()
    return {"ok": True}


# ---------- payables ----------
class BillIn(BaseModel):
    vendor: Optional[str] = None
    category: Optional[str] = None
    branch_id: Optional[int] = None
    bill_no: Optional[str] = None
    bill_date: Optional[date] = None
    due_date: Optional[date] = None
    amount: Optional[Decimal] = None
    note: Optional[str] = None
    model_name: Optional[str] = None
    qty: Optional[int] = None


class PayIn(BaseModel):
    paid_date: Optional[date] = None
    paid_mode: str
    paid_ref: Optional[str] = None


def _bill(b: VendorBill) -> dict:
    return {"id": b.id, "vendor": b.vendor, "category": b.category, "category_label": svc.BILL_CATEGORIES.get(b.category, b.category),
            "branch_id": b.branch_id, "branch": b.branch.name if b.branch else "All / head office", "bill_no": b.bill_no,
            "bill_date": b.bill_date, "due_date": b.due_date, "amount": _f(b.amount), "status": b.status,
            "overdue": bool(b.status == "PENDING" and b.due_date and b.due_date < date.today()),
            "paid_date": b.paid_date, "paid_mode": b.paid_mode, "paid_ref": b.paid_ref, "note": b.note,
            "model_name": b.model_name, "qty": b.qty}


@router.get("/bills")
def bills(status: Optional[str] = None, branch_id: Optional[int] = None, category: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(VendorBill)
    if status: q = q.filter(VendorBill.status == status)
    if branch_id: q = q.filter(VendorBill.branch_id == branch_id)
    if category: q = q.filter(VendorBill.category == category)
    return {"bills": [_bill(b) for b in q.order_by(VendorBill.status.desc(), VendorBill.due_date.asc().nullslast(), VendorBill.id.desc()).all()],
            "categories": [{"value": k, "label": v} for k, v in svc.BILL_CATEGORIES.items()], "modes": list(svc.PAY_MODES),
            **svc.payables_totals(db, branch_id)}


def _check_bill(d: dict, creating: bool):
    if creating:
        for k, label in (("vendor", "Vendor name"), ("bill_date", "Bill date"), ("amount", "Amount")):
            if not d.get(k): raise HTTPException(400, f"{label} is required")
    if d.get("amount") is not None and d["amount"] <= 0: raise HTTPException(400, "Amount must be more than zero")
    if d.get("category") and d["category"] not in svc.BILL_CATEGORIES: raise HTTPException(400, "Unknown category")
    if d.get("qty") is not None and d["qty"] < 0: raise HTTPException(400, "Quantity cannot be negative")
    if d.get("due_date") and d.get("bill_date") and d["due_date"] < d["bill_date"]: raise HTTPException(400, "Due date is before the bill date")


@router.post("/bills", status_code=201, dependencies=[need("BILLS")])
def add_bill(body: BillIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    d = body.model_dump(exclude_unset=True); _check_bill(d, True)
    b = VendorBill(**{k: (v.strip() or None) if isinstance(v, str) else v for k, v in d.items()}, status="PENDING",
                   created_by_user_id=user.user_id, updated_by_user_id=user.user_id)
    b.category = b.category or "OTHER"
    db.add(b); db.flush()
    record_changes(db, entity_type="vendor_bill", entity_id=b.id, before={"amount": None}, after=SimpleNamespace(amount=b.amount), fields=("amount",), changed_by_user_id=user.user_id)
    db.commit()
    return _bill(b)


@router.patch("/bills/{bill_id}", dependencies=[need("BILLS")])
def edit_bill(bill_id: int, body: BillIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    b = db.get(VendorBill, bill_id)
    if not b: raise HTTPException(404, "Bill not found")
    if b.status == "PAID": raise HTTPException(400, "A paid bill cannot be edited")
    d = body.model_dump(exclude_unset=True)
    _check_bill({**{"bill_date": b.bill_date, "due_date": b.due_date}, **d}, False)
    before = {k: getattr(b, k) for k in d}
    for k, v in d.items(): setattr(b, k, (v.strip() or None) if isinstance(v, str) else v)
    b.updated_by_user_id = user.user_id
    record_changes(db, entity_type="vendor_bill", entity_id=b.id, before=before, after=b, fields=tuple(d), changed_by_user_id=user.user_id)
    db.commit()
    return _bill(b)


@router.post("/bills/{bill_id}/pay", dependencies=[need("PAY_BILL")])
def pay_bill(bill_id: int, body: PayIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    b = db.get(VendorBill, bill_id)
    if not b: raise HTTPException(404, "Bill not found")
    if b.status == "PAID": raise HTTPException(400, "This bill is already paid")
    if body.paid_mode not in svc.PAY_MODES: raise HTTPException(400, "Choose how it was paid")
    pd = body.paid_date or date.today()
    if pd > date.today(): raise HTTPException(400, "Paid date cannot be in the future")
    b.status, b.paid_date, b.paid_mode, b.paid_ref = "PAID", pd, body.paid_mode, (body.paid_ref or "").strip() or None
    b.updated_by_user_id = user.user_id
    record_changes(db, entity_type="vendor_bill", entity_id=b.id, before={"status": "PENDING"}, after=b, fields=("status",), changed_by_user_id=user.user_id)
    db.commit()
    return _bill(b)


# ---------- cancellations + refunds ----------
class RefundIn(BaseModel):
    amount: Decimal
    status: str = "PENDING"
    processed_date: Optional[date] = None
    mode: Optional[str] = None
    reference: Optional[str] = None
    note: Optional[str] = None


@router.get("/cancellations")
def cancellations(branch_id: Optional[int] = None, db: Session = Depends(get_db)):
    bn = {b.branch_id: b.name for b in db.query(Branch).all()}
    out = []
    for l, bk, rec, rf in svc.cancelled_rows(db, branch_id):
        out.append({"lead_id": l.lead_id, "booking_no": bk.booking_no, "customer": l.customer.full_name, "branch": bn.get(l.branch_id),
                    "received": _f(rec), "refund_amount": _f(rf.amount) if rf else None,
                    "refund_status": rf.status if rf else ("NOT_SET" if rec > 0 else "NOTHING_TO_REFUND"),
                    "processed_date": rf.processed_date if rf else None, "mode": rf.mode if rf else None,
                    "reference": rf.reference if rf else None, "note": rf.note if rf else None})
    return {"rows": out, "modes": list(svc.PAY_MODES), **svc.refund_totals(db, branch_id)}


@router.put("/cancellations/{lead_id}/refund", dependencies=[need("REFUND")])
def set_refund(lead_id: int, body: RefundIn, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    row = next((r for r in svc.cancelled_rows(db) if r[0].lead_id == lead_id), None)
    if not row: raise HTTPException(404, "This is not a cancelled booking")
    _, _, received, rf = row
    if body.status not in ("PENDING", "PROCESSED"): raise HTTPException(400, "Unknown refund status")
    if body.amount <= 0 or body.amount > received: raise HTTPException(400, f"Refund must be more than 0 and at most the amount received (Rs {received:,.0f})")
    if body.status == "PROCESSED":
        if not body.mode or body.mode not in svc.PAY_MODES: raise HTTPException(400, "Choose how the refund was paid")
        if body.processed_date and body.processed_date > date.today(): raise HTTPException(400, "Refund date cannot be in the future")
    if rf and rf.status == "PROCESSED": raise HTTPException(400, "This refund is already processed")
    before = {"status": rf.status if rf else None, "amount": rf.amount if rf else None}
    if not rf:
        rf = Refund(lead_id=lead_id, amount=body.amount, created_by_user_id=user.user_id); db.add(rf)
    rf.amount, rf.status, rf.note = body.amount, body.status, (body.note or "").strip() or None
    rf.mode, rf.reference = (body.mode if body.status == "PROCESSED" else None), (body.reference or "").strip() or None
    rf.processed_date = (body.processed_date or date.today()) if body.status == "PROCESSED" else None
    rf.updated_by_user_id = user.user_id
    db.flush()
    record_changes(db, entity_type="refund", entity_id=rf.id, before=before, after=rf, fields=("status", "amount"), changed_by_user_id=user.user_id)
    db.commit()
    return {"ok": True}


# ---------- customer-wise ----------
def _breakup(db, lead, bk, cost, paid):
    q = bk.quotation if bk.quotation else latest_quotation(db, lead.lead_id)
    disc = money(q.on_road_price) - money(q.discounted_price) if q and q.discounted_price else Decimal(0)
    return {"on_road_price": _f(money(q.on_road_price)) if q else None, "discount": _f(disc) if disc > 0 else 0,
            "payable": _f(cost), "paid": _f(paid), "outstanding": _f((cost - paid) if cost is not None else None),
            "payment_type": q.payment_type if q else None, "down_payment": _f(q.down_payment) if q and q.down_payment else None,
            "finance_bank": bk.finance_bank_name, "quotation_no": q.quotation_no if q else None}


@router.get("/customers")
def customers(branch_id: Optional[int] = None, status: Optional[str] = None, q: Optional[str] = None, db: Session = Depends(get_db)):
    bn = {b.branch_id: b.name for b in db.query(Branch).all()}
    out = []
    for r in sales_snapshot(db, branch_id):
        l = r["lead"]
        if status and r["pay_status"] != status: continue
        row = {"lead_id": l.lead_id, "booking_no": r["booking"].booking_no, "customer": l.customer.full_name, "mobile": l.customer.phone,
               "branch": bn.get(l.branch_id), "stage": r["stage"].value, "cost": _f(r["cost"]), "paid": _f(r["paid"]),
               "outstanding": _f(r["outstanding"]), "pay_status": r["pay_status"]}
        if q and q.lower() not in " ".join(str(row[k] or "") for k in ("customer", "mobile", "booking_no")).lower(): continue
        out.append(row)
    out.sort(key=lambda x: -(x["outstanding"] or 0))
    return out


@router.get("/customers/{lead_id}")
def customer_detail(lead_id: int, db: Session = Depends(get_db)):
    lead = db.get(Lead, lead_id)
    bk = db.query(Booking).filter(Booking.lead_id == lead_id).first()
    if not lead or not bk: raise HTTPException(404, "No booking for this customer")
    r = next((x for x in sales_snapshot(db) if x["lead"].lead_id == lead_id), None)
    cost = r["cost"] if r else None; paid = r["paid"] if r else money(sum(money(p.amount) for p in bk.payments))
    rc = {x.payment_id: x for x in db.query(PaymentRecon).filter(PaymentRecon.payment_id.in_([p.payment_id for p in bk.payments] or [-1])).all()}
    return {"lead_id": lead_id, "customer": lead.customer.full_name, "mobile": lead.customer.phone, "booking_no": bk.booking_no,
            "stage": lead.enquiry_stage.value, **_breakup(db, lead, bk, cost, paid),
            "payments": [{"receipt_no": p.receipt_no, "payment_date": p.payment_date, "amount": _f(money(p.amount)), "mode": MODE_LABELS.get(p.mode, p.mode),
                          "reference": p.reference, "reconciled": p.payment_id in rc} for p in bk.payments]}

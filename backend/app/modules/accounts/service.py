"""Accounts numbers. Customer money is read from the payment rows (never copied), so it always matches the PBA side."""
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.modules.accounts.models import AccountsPermission, LedgerBooking, LedgerEntry, PaymentRecon, Refund, VendorBill
from app.modules.leads.models import EnquiryStage as S, Lead
from app.modules.leads.stages import sold_condition
from app.modules.payments.models import Booking, Payment
from app.modules.payments.service import money

BILL_CATEGORIES = {"BIKE_PURCHASE": "Bike purchase (KTM)", "INSURANCE": "Insurance", "ACCESSORIES": "Accessories",
                   "RTO": "RTO / registration", "HELMET": "Helmets", "PARKING_COVER": "Parking covers",
                   "GLOVES": "Gloves", "JACKET": "Jackets", "RENT_UTILITY": "Rent & utilities", "SALARY": "Salary / incentive",
                   "OTHER": "Other"}
PAY_MODES = ("CASH", "CHEQUE", "UPI", "BANK_TRANSFER", "CARD")

# ---- Stock Payables cards: key -> (label, bill category) ----
STOCK_CARDS = {"VEHICLES": ("Vehicles", "BIKE_PURCHASE"), "HELMETS": ("Helmets", "HELMET"), "PARKING_COVERS": ("Parking covers", "PARKING_COVER"),
               "GLOVES": ("Gloves", "GLOVES"), "JACKETS": ("Jackets", "JACKET")}

# ---- the customer ledger sheet's drop-down lists (exactly as the accounts team writes them) ----
VOUCHER_TYPES = ["L & T Finance", "HDFC Bank", "Bajaj Finance", "IDFC Bank", "Full Payment", "Own Finance", "Part Payment"]
LEDGER_MODES = ["UPI in BOI", "NEFT in BOI", "IMPS in BOI", "RTGS in BOI", "UPI in HDFC", "NEFT in HDFC", "IMPS in HDFC", "TRF in HDFC",
                "Cheque Dept in HDFC", "Cash Dept in HDFC", "NEFT in NOMISA", "Adjusted", "Adjusted in HDFC IF"]
# the PBA picks where the customer paid into; "Adjusted" entries are made by Accounts only
PBA_LEDGER_MODES = [m for m in LEDGER_MODES if not m.lower().startswith("adjusted")]
# insurance company: key (as the insurance screens store it) -> label in the ledger sheet
INSURERS = {"ACKO": "Acko", "BAGIC": "Bajaj Finance", "POLICYBAZAR": "Policy Baazar", "NATIONAL": "National Insurance"}


def auto_voucher(mode: str, finance_bank: str | None, fully_paid: bool) -> str:
    """Voucher type when nobody has chosen one: a finance payment -> that lender; otherwise Full / Part payment."""
    if mode == "FINANCE":
        b = (finance_bank or "").lower()
        for key, label in (("l&t", "L & T Finance"), ("l & t", "L & T Finance"), ("lt finance", "L & T Finance"), ("hdfc", "HDFC Bank"),
                           ("bajaj", "Bajaj Finance"), ("idfc", "IDFC Bank")):
            if key in b:
                return label
    return "Full Payment" if fully_paid else "Part Payment"


def payables_totals(db: Session, branch_id=None) -> dict:
    today = date.today()
    q = db.query(VendorBill)
    if branch_id:
        q = q.filter(VendorBill.branch_id == branch_id)
    pend = [b for b in q.filter(VendorBill.status == "PENDING").all()]
    paid = q.filter(VendorBill.status == "PAID").with_entities(func.coalesce(func.sum(VendorBill.amount), 0)).scalar()
    week = [b for b in pend if b.due_date and today <= b.due_date <= today + timedelta(days=7)]
    return {"payables": float(sum(b.amount for b in pend)), "payables_count": len(pend),
            "due_week": float(sum(b.amount for b in week)), "due_week_count": len(week),
            "overdue": float(sum(b.amount for b in pend if b.due_date and b.due_date < today)),
            "overdue_count": sum(1 for b in pend if b.due_date and b.due_date < today),
            "payables_paid": float(paid or 0)}


def recon_totals(db: Session, branch_id=None) -> dict:
    q = (db.query(Payment.payment_id, Payment.amount, PaymentRecon.id)
         .join(Booking, Booking.booking_id == Payment.booking_id)
         .outerjoin(PaymentRecon, PaymentRecon.payment_id == Payment.payment_id))
    if branch_id:
        q = q.filter(Booking.branch_id == branch_id)
    done = pend = 0; done_amt = pend_amt = Decimal(0)
    for _, amt, rid in q.all():
        if rid: done += 1; done_amt += money(amt)
        else: pend += 1; pend_amt += money(amt)
    return {"reconciled": done, "reconciled_amount": float(done_amt), "unreconciled": pend, "unreconciled_amount": float(pend_amt)}


def cancelled_rows(db: Session, branch_id=None):
    """Cancelled bookings: booking exists, never sold, lead closed. -> (lead, booking, received, refund or None)"""
    q = (db.query(Lead, Booking).join(Booking, Booking.lead_id == Lead.lead_id)
         .filter(~sold_condition(db), Lead.enquiry_stage == S.CLOSED))
    if branch_id:
        q = q.filter(Lead.branch_id == branch_id)
    paid = dict(db.query(Payment.booking_id, func.coalesce(func.sum(Payment.amount), 0)).group_by(Payment.booking_id).all())
    refunds = {r.lead_id: r for r in db.query(Refund).all()}
    return [(l, b, money(paid.get(b.booking_id, 0)), refunds.get(l.lead_id)) for l, b in q.all()]


def refund_totals(db: Session, branch_id=None) -> dict:
    rows = cancelled_rows(db, branch_id)
    pend = [r for *_, r in rows if r and r.status == "PENDING"]
    done = [r for *_, r in rows if r and r.status == "PROCESSED"]
    return {"refund_pending": float(sum(r.amount for r in pend)), "refund_pending_count": len(pend),
            "refund_processed": float(sum(r.amount for r in done)), "refund_processed_count": len(done),
            "cancelled_no_refund_set": sum(1 for _, _, rec, r in rows if r is None and rec > 0)}


def all_totals(db: Session, branch_id=None) -> dict:
    return {**payables_totals(db, branch_id), **recon_totals(db, branch_id), **refund_totals(db, branch_id)}


# ---------- who may edit (configurable by the Owner / Admin) ----------
# Everybody who can open Accounts can VIEW it. These are the actions that CHANGE something.
ACTIONS = {"RECONCILE": "Mark / undo bank reconciliation", "LEDGER": "Edit ledger details (voucher type, payment mode, insurance, chassis, engine)", "BILLS": "Add and edit payable bills",
           "PAY_BILL": "Mark a bill as paid", "REFUND": "Set and process refunds"}
CONFIGURABLE_ROLES = ("GM", "ADMIN")      # the Owner always keeps every permission


def permission_map(db: Session) -> dict:
    """{action: {role: bool}} for every action and role (default allowed)."""
    rows = {(r.action, r.role): r.allowed for r in db.query(AccountsPermission).all()}
    return {a: {"OWNER": True, **{r: rows.get((a, r), True) for r in CONFIGURABLE_ROLES}} for a in ACTIONS}


def can(db: Session, role: str, action: str) -> bool:
    if role == "OWNER":
        return True
    row = db.query(AccountsPermission).filter(AccountsPermission.action == action, AccountsPermission.role == role).first()
    return True if row is None else bool(row.allowed)

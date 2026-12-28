"""Accounts data that does not come from the PBA screens.

  PaymentRecon  a customer payment matched against the bank statement (no row = still pending)
  VendorBill    money the dealership owes (bike supplier, insurance, accessories ...)
  Refund        money going back to a customer whose booking was cancelled
  AccountsPermission  which role may do which accounting action (no row = allowed, as before)
"""
from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.core.database import Base, now_ist


class PaymentRecon(Base):
    __tablename__ = "payment_recon"
    id = Column(Integer, primary_key=True)
    payment_id = Column(Integer, ForeignKey("payment.payment_id"), unique=True, nullable=False)
    bank_ref = Column(String)                 # bank statement line / UTR seen on the statement
    note = Column(Text)
    reconciled_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    reconciled_at = Column(DateTime, default=now_ist, nullable=False)

    reconciled_by = relationship("AppUser")


class VendorBill(Base):
    __tablename__ = "vendor_bill"
    id = Column(Integer, primary_key=True)
    branch_id = Column(Integer, ForeignKey("branch.branch_id"))     # empty = head office / all branches
    vendor = Column(String, nullable=False)
    category = Column(String, nullable=False, default="OTHER")      # see service.BILL_CATEGORIES
    bill_no = Column(String)
    bill_date = Column(Date, nullable=False)
    due_date = Column(Date)
    amount = Column(Numeric(12, 2), nullable=False)
    status = Column(String, nullable=False, default="PENDING")      # PENDING / PAID
    paid_date = Column(Date)
    paid_mode = Column(String)
    paid_ref = Column(String)
    note = Column(Text)
    model_name = Column(String)               # Stock Payables > Vehicles: the bike model this bill is for
    qty = Column(Integer)                     # number of bikes / items on the bill
    created_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    updated_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    created_at = Column(DateTime, default=now_ist, nullable=False)
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)

    branch = relationship("Branch")


class Refund(Base):
    __tablename__ = "refund"
    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), unique=True, nullable=False)
    amount = Column(Numeric(12, 2), nullable=False)
    status = Column(String, nullable=False, default="PENDING")      # PENDING / PROCESSED
    processed_date = Column(Date)
    mode = Column(String)
    reference = Column(String)
    note = Column(Text)
    created_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    updated_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    created_at = Column(DateTime, default=now_ist, nullable=False)
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)


class LedgerEntry(Base):
    """The ledger-sheet details of ONE customer payment: Voucher type and Payment mode (as the accounts team writes them)."""
    __tablename__ = "ledger_entry"
    id = Column(Integer, primary_key=True)
    payment_id = Column(Integer, ForeignKey("payment.payment_id"), unique=True, nullable=False)
    voucher_type = Column(String)             # see service.VOUCHER_TYPES (empty = worked out automatically)
    ledger_mode = Column(String)              # see service.LEDGER_MODES
    updated_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)


class LedgerBooking(Base):
    """The ledger-sheet details of ONE booking that Accounts may correct: Insurance company, Chassis no., Engine no.
    A field left empty falls back to what the insurance / invoice screens already hold."""
    __tablename__ = "ledger_booking"
    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), unique=True, nullable=False)
    insurance = Column(String)                # ACKO / BAGIC / NATIONAL / POLICYBAZAR
    chassis_no = Column(String)
    engine_no = Column(String)
    updated_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)


class AccountsPermission(Base):
    """One row per (action, role) that was changed from the default (allowed). The Owner is never restricted."""
    __tablename__ = "accounts_permission"
    __table_args__ = (UniqueConstraint("action", "role", name="uq_accounts_permission_action_role"),)
    id = Column(Integer, primary_key=True)
    action = Column(String, nullable=False)
    role = Column(String, nullable=False)
    allowed = Column(Boolean, nullable=False, default=True)
    updated_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)

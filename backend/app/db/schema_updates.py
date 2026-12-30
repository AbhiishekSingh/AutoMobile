"""Small, safe database updates that run automatically on backend startup
(see app/main.py).

This project has no migration tool (Alembic) yet, and SQLAlchemy's
`create_all()` only creates MISSING TABLES — it never adds a new column to a
table that already exists. So new columns are added here with
`ADD COLUMN IF NOT EXISTS`, which does nothing when the column is already
there, and new tables are created only if they don't exist yet. Safe to run
on every start.

Current updates:
  - lead.branch_code  (showroom code from the LeadSquared "Enquiry Branch
                       Code" column; separate from dealer_code)
  - user_branch table (which branches each CRE covers — set by Admin on the
                       Users page)
  - customer_document table (KYC / customer documents uploaded by PBA)
  - customer_detail_history table (earlier versions of a customer's details,
                       kept when a LeadSquared import brings newer ones)
  - booking + payment tables (booking & payment records — see
                       app/modules/payments/)
  - lead_stage_history table (one row per real stage change — see
                       app/modules/leads/stages.py)
  - enquirystage enum: adds INSURANCE_DONE / RTO_DONE / DELIVERED, and moves
                       any old QUOTED lead back to OPEN (QUOTED was removed —
                       see app/modules/leads/stages.py)
"""
from sqlalchemy import text

from app.core.database import Base


NEW_STAGE_VALUES = ("INSURANCE_DONE", "RTO_DONE", "DELIVERED")


def _update_stage_enum(engine) -> None:
    """Add the new stage labels to the existing Postgres enum (a brand-new
    database already gets them from create_all) and retire QUOTED."""
    # ALTER TYPE ... ADD VALUE must run outside a transaction block
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        if conn.execute(text("SELECT 1 FROM pg_type WHERE typname = 'enquirystage'")).first():
            for v in NEW_STAGE_VALUES:
                conn.execute(text(f"ALTER TYPE enquirystage ADD VALUE IF NOT EXISTS '{v}'"))
            # compare as text so this also works on a type that never had QUOTED
            conn.execute(text("UPDATE lead SET enquiry_stage = 'OPEN' "
                              "WHERE enquiry_stage::text = 'QUOTED'"))


def _update_role_enum(engine) -> None:
    """Add the BRANCH role to the existing Postgres role enum."""
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        if conn.execute(text("SELECT 1 FROM pg_type WHERE typname = 'role'")).first():
            conn.execute(text("ALTER TYPE role ADD VALUE IF NOT EXISTS 'BRANCH'"))
            conn.execute(text("ALTER TYPE role ADD VALUE IF NOT EXISTS 'INSURANCE'"))


INDEXES = (
    "lead (branch_id)", "lead (assigned_user_id)", "lead (enquiry_stage)", "lead (enquiry_at)",
    "lead (next_followup_at)", "lead (opportunity_status_id)", "lead (customer_id)", "lead (model_id)",
    "lead (branch_id, enquiry_stage, enquiry_at)", "lead_followup (lead_id)", "lead_followup (created_at)",
    "lead_followup (next_followup_at)", "test_ride (lead_id)", "quotation (lead_id)", "payment (lead_id)",
    "customer_document (lead_id)", "owner_stage_approval (stage, status)", "insurance_case (status)",
    "rto_case (status)", "lead_stage_history (lead_id)")


def _create_indexes(engine) -> None:
    """Speed for big tables (70,000+ leads a week). Each one is created on its own so one failure
    (e.g. a column that does not exist yet) never stops the rest."""
    for spec in INDEXES:
        name = "ix_" + spec.replace(" (", "_").replace(", ", "_").replace(")", "")
        try:
            with engine.begin() as conn:
                conn.execute(text(f"CREATE INDEX IF NOT EXISTS {name} ON {spec}"))
        except Exception:
            pass


def apply_schema_updates(engine) -> None:
    _update_stage_enum(engine)
    _update_role_enum(engine)

    # imported here so every model is registered before create_all runs
    from app.modules.documents.models import CustomerDocument
    from app.modules.leads.models import CustomerDetailHistory, FutureReminderAck, LeadModelInterest, StageHistory
    from app.modules.handoffs.models import (AtwApproval, DeliveryRecord, InsuranceCase, InsurancePolicyHistory,
                                             InvoiceDetail, OwnerApproval, RtoCase)
    from app.modules.payments.models import Booking, Payment
    from app.modules.stock.models import StockItem, StockMovement, StockProductImage
    from app.modules.vstock.models import StockUnit, StockUnitEvent
    from app.modules.targets.models import SalesTarget
    from app.modules.whatsapp.models import DealerLink, WhatsappMessage
    from app.modules.users.models import Department, UserBranch
    from app.modules.accounts.models import AccountsPermission, LedgerBooking, LedgerEntry, PaymentRecon, Refund, VendorBill
    from app.modules.final_review.models import FinalReview
    from app.modules.rto_docs.models import RtoDocProfile
    from app.modules.sync_log.models import SyncFailure
    from app.modules.owner_flow.models import OwnerStageApproval

    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE lead ADD COLUMN IF NOT EXISTS branch_code VARCHAR"))
        conn.execute(text("ALTER TABLE stock_unit ADD COLUMN IF NOT EXISTS supplier VARCHAR"))
        conn.execute(text("ALTER TABLE stock_item ADD COLUMN IF NOT EXISTS sub_type VARCHAR NOT NULL DEFAULT ''"))
        conn.execute(text("ALTER TABLE stock_item ADD COLUMN IF NOT EXISTS price INTEGER"))
        conn.execute(text("ALTER TABLE stock_item ADD COLUMN IF NOT EXISTS details TEXT"))
        conn.execute(text("ALTER TABLE lead_followup ADD COLUMN IF NOT EXISTS call_outcome VARCHAR"))
        conn.execute(text("ALTER TABLE rto_case ADD COLUMN IF NOT EXISTS choice_number VARCHAR"))
        conn.execute(text("ALTER TABLE insurance_case ADD COLUMN IF NOT EXISTS docs_verified_at TIMESTAMP"))
        conn.execute(text("ALTER TABLE insurance_case ADD COLUMN IF NOT EXISTS docs_verified_by_user_id INTEGER"))
        conn.execute(text("ALTER TABLE invoice_detail ADD COLUMN IF NOT EXISTS choice_number VARCHAR"))
        conn.execute(text("ALTER TABLE insurance_case ADD COLUMN IF NOT EXISTS addons VARCHAR"))
        conn.execute(text("ALTER TABLE insurance_case ADD COLUMN IF NOT EXISTS customer_type VARCHAR"))
        for _c, _t in (("policy_status", "VARCHAR NOT NULL DEFAULT 'ACTIVE'"), ("cancel_date", "DATE"), ("cancel_remark", "TEXT"),
                       ("refund_amount", "NUMERIC(12,2)"), ("refund_expected_date", "DATE"), ("cancelled_at", "TIMESTAMP"),
                       ("cancelled_by_user_id", "INTEGER")):
            conn.execute(text(f"ALTER TABLE insurance_case ADD COLUMN IF NOT EXISTS {_c} {_t}"))
        # the old combined policy types are split into customer type + insurance company
        conn.execute(text("UPDATE insurance_case SET customer_type='MBO', policy_type='ACKO' WHERE policy_type='MBO_ACKO'"))
        conn.execute(text("UPDATE insurance_case SET customer_type='CUSTOMER', policy_type='BAGIC' WHERE policy_type='CUSTOMER_BAGIC'"))
        for _c, _t in (("pan_no", "VARCHAR"), ("policy_discount", "NUMERIC(12,2)"), ("policy_addons", "VARCHAR")):
            conn.execute(text(f"ALTER TABLE insurance_case ADD COLUMN IF NOT EXISTS {_c} {_t}"))
        conn.execute(text("ALTER TABLE invoice_detail ADD COLUMN IF NOT EXISTS nominee_age INTEGER"))
        conn.execute(text("ALTER TABLE invoice_detail ADD COLUMN IF NOT EXISTS nominee_relation_other VARCHAR"))
        conn.execute(text("ALTER TABLE lead_followup ADD COLUMN IF NOT EXISTS customer_feedback TEXT"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS phone VARCHAR"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS department_id INTEGER"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS login_enabled BOOLEAN NOT NULL DEFAULT TRUE"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS pin_hash VARCHAR"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS ls_email VARCHAR"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS ls_name VARCHAR"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS pin_failed INTEGER NOT NULL DEFAULT 0"))
        conn.execute(text("ALTER TABLE app_user ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMP"))
        conn.execute(text("ALTER TABLE branch ADD COLUMN IF NOT EXISTS whatsapp_number VARCHAR"))
        for col, typ in (("showroom_visit", "VARCHAR"), ("test_ride_interest", "VARCHAR"),
                         ("callback_remind_at", "TIMESTAMP"), ("callback_notified", "BOOLEAN DEFAULT FALSE"),
                         ("future_buy_on", "DATE")):
            conn.execute(text(f"ALTER TABLE lead ADD COLUMN IF NOT EXISTS {col} {typ}"))
        # checkfirst=True (the default): does nothing if the table exists
        Base.metadata.create_all(bind=conn, tables=[Department.__table__, UserBranch.__table__, PaymentRecon.__table__, AccountsPermission.__table__, VendorBill.__table__, Refund.__table__, LedgerEntry.__table__, LedgerBooking.__table__, FinalReview.__table__, RtoDocProfile.__table__, SyncFailure.__table__, OwnerStageApproval.__table__,
                                                    CustomerDetailHistory.__table__,
                                                    FutureReminderAck.__table__,
                                                    CustomerDocument.__table__,
                                                    StageHistory.__table__,
                                                    LeadModelInterest.__table__,
                                                    Booking.__table__,
                                                    Payment.__table__,
                                                    InsuranceCase.__table__, InsurancePolicyHistory.__table__, RtoCase.__table__,
                                                    OwnerApproval.__table__, AtwApproval.__table__,
                                                    InvoiceDetail.__table__, DeliveryRecord.__table__,
                                                    StockItem.__table__, StockMovement.__table__, StockProductImage.__table__, StockUnit.__table__, StockUnitEvent.__table__,
                                                    SalesTarget.__table__, WhatsappMessage.__table__, DealerLink.__table__])
        conn.execute(text("ALTER TABLE vendor_bill ADD COLUMN IF NOT EXISTS model_name VARCHAR"))
        conn.execute(text("ALTER TABLE vendor_bill ADD COLUMN IF NOT EXISTS qty INTEGER"))
        # "I AGREE" columns on payment (table may already exist without them)
        for col, typ in (("agree_token", "VARCHAR"), ("agreed_at", "TIMESTAMP"), ("agreed_ip", "VARCHAR"),
                         ("agreed_user_agent", "VARCHAR"), ("agreed_receipt_snapshot", "TEXT")):
            conn.execute(text(f"ALTER TABLE payment ADD COLUMN IF NOT EXISTS {col} {typ}"))
        for col, typ in (("discounted_price", "NUMERIC(12,2)"), ("payment_type", "VARCHAR DEFAULT 'CASH'"),
                         ("down_payment", "NUMERIC(12,2)"), ("acc_helmet", "BOOLEAN"),
                         ("acc_parking_cover", "BOOLEAN"), ("rsa_one_year", "BOOLEAN"),
                         ("engine_warranty_years", "INTEGER")):
            conn.execute(text(f"ALTER TABLE quotation ADD COLUMN IF NOT EXISTS {col} {typ}"))
        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_payment_agree_token ON payment (agree_token)"))
    _create_indexes(engine)
    from sqlalchemy.orm import Session
    from app.modules.users.departments import ensure_defaults
    with Session(engine) as _db:
        ensure_defaults(_db)

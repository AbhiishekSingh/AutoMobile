"""PBA module tables — customers, leads, follow-ups, test rides + lookups."""
import enum
from datetime import datetime

from sqlalchemy import (Boolean, Column, Date, DateTime, Enum, ForeignKey, Index,
                        Integer, String, Text, UniqueConstraint)
from sqlalchemy.orm import relationship

from app.core.database import Base, now_ist


# ---------- lookup tables (client-managed value lists) ----------
class EnquiryMode(Base):
    __tablename__ = "enquiry_mode"
    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, nullable=False)
    is_active = Column(Boolean, default=True)


class OpportunityStatus(Base):
    __tablename__ = "opportunity_status"
    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, nullable=False)      # HOT LEAD, WARM LEAD, ...
    is_active = Column(Boolean, default=True)


class Disposition(Base):
    __tablename__ = "disposition"
    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, nullable=False)      # RINGING, CALL LATER, ...
    is_active = Column(Boolean, default=True)


class LostReason(Base):
    __tablename__ = "lost_reason"
    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, nullable=False)


class BikeModel(Base):
    __tablename__ = "bike_model"
    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, nullable=False)      # DUKE 390, ADV 390 X PLUS, ...
    is_active = Column(Boolean, default=True)


# ---------- enums ----------
class LeadType(str, enum.Enum):
    SALES = "SALES"
    SERVICE = "SERVICE"


class LeadSource(str, enum.Enum):
    CSV = "CSV"          # LeadSquared import (Admin)
    WALKIN = "WALKIN"    # manual (PBA)


class EnquiryStage(str, enum.Enum):
    """Where a customer is in the journey. Do NOT assign this field directly —
    go through app/modules/leads/stages.py (change_stage), which checks the
    order and is the one place stage changes are recorded."""
    OPEN = "OPEN"
    BOOKED = "BOOKED"
    INSURANCE_DONE = "INSURANCE_DONE"
    RTO_DONE = "RTO_DONE"
    INVOICED = "INVOICED"
    DELIVERED = "DELIVERED"
    CLOSED = "CLOSED"


class SLAFlag(str, enum.Enum):
    GREEN = "GREEN"      # contacted <= 3h
    YELLOW = "YELLOW"    # pending 3-24h
    RED = "RED"          # overdue > 24h


class TestRideStatus(str, enum.Enum):
    BOOKED = "BOOKED"
    COMPLETED = "COMPLETED"
    RESCHEDULED = "RESCHEDULED"
    CANCELLED = "CANCELLED"


# ---------- core tables ----------
class Customer(Base):
    __tablename__ = "customer"
    customer_id = Column(Integer, primary_key=True)
    phone = Column(String, unique=True, index=True, nullable=False)   # dedup key
    full_name = Column(String, nullable=False)
    alt_phone = Column(String)
    email = Column(String)
    city = Column(String)
    pincode = Column(String)
    created_at = Column(DateTime, default=now_ist)
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)

    leads = relationship("Lead", back_populates="customer")
    previous_details = relationship("CustomerDetailHistory", back_populates="customer",
                                    order_by="CustomerDetailHistory.replaced_at.desc()")


class CustomerDetailHistory(Base):
    """Earlier versions of a customer's details.

    When a LeadSquared file brings NEW details for a phone number that's
    already in the CRM, the customer row is updated to the newest details
    (that's what screens show as current) and the details it had BEFORE are
    copied here, so nothing is lost. One row = one replaced version.
    Created on startup by app/db/schema_updates.py.
    """
    __tablename__ = "customer_detail_history"
    id = Column(Integer, primary_key=True)
    customer_id = Column(Integer, ForeignKey("customer.customer_id"), nullable=False, index=True)
    # the details as they were before being replaced
    full_name = Column(String)
    alt_phone = Column(String)
    email = Column(String)
    city = Column(String)
    pincode = Column(String)
    # what replaced them
    replaced_by_source = Column(String)      # "LEADSQUARED"
    replaced_by_enquiry_no = Column(String)  # enquiry no. of the row that brought the new details
    replaced_at = Column(DateTime, default=now_ist)

    customer = relationship("Customer", back_populates="previous_details")


class Lead(Base):
    __tablename__ = "lead"
    lead_id = Column(Integer, primary_key=True)
    enquiry_no = Column(String, unique=True, index=True, nullable=False)
    customer_id = Column(Integer, ForeignKey("customer.customer_id"), nullable=False)
    branch_id = Column(Integer, ForeignKey("branch.branch_id"))
    assigned_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    mode_id = Column(Integer, ForeignKey("enquiry_mode.id"))
    model_id = Column(Integer, ForeignKey("bike_model.id"))
    color = Column(String)
    sku_code = Column(String)
    lead_type = Column(Enum(LeadType), default=LeadType.SALES)
    source = Column(Enum(LeadSource), default=LeadSource.CSV)
    enquiry_stage = Column(Enum(EnquiryStage), default=EnquiryStage.OPEN)
    opportunity_status_id = Column(Integer, ForeignKey("opportunity_status.id"))
    current_disposition_id = Column(Integer, ForeignKey("disposition.id"))
    lost_reason_id = Column(Integer, ForeignKey("lost_reason.id"))
    sla_flag = Column(Enum(SLAFlag), default=SLAFlag.YELLOW)
    enquiry_at = Column(DateTime, default=now_ist)
    first_contact_at = Column(DateTime)
    next_followup_at = Column(DateTime)
    ageing_days = Column(Integer, default=0)
    salesperson_email = Column(String)
    # call details the PBA must give after an enquiry call (YES / NO / PLANNED)
    showroom_visit = Column(String)
    test_ride_interest = Column(String)
    # "Call Later": the PBA is reminded 1 hour after it was set (see leads/callbacks.py)
    callback_remind_at = Column(DateTime)
    callback_notified = Column(Boolean, default=False)
    # "Future customer": first day of the month the customer plans to buy (see leads/future.py)
    future_buy_on = Column(Date)
    dealer_code = Column(String)     # dealership code, same for every branch (e.g. 12746)
    branch_code = Column(String)     # showroom code, per branch (e.g. C12746, A12746)
    created_at = Column(DateTime, default=now_ist)
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)

    customer = relationship("Customer", back_populates="leads")
    branch = relationship("Branch")
    mode = relationship("EnquiryMode")
    model = relationship("BikeModel")
    opportunity = relationship("OpportunityStatus")
    current_disposition = relationship("Disposition")
    lost_reason = relationship("LostReason")
    followups = relationship("LeadFollowup", back_populates="lead",
                             order_by="LeadFollowup.created_at.desc()")
    test_rides = relationship("TestRide", back_populates="lead",
                              order_by="TestRide.created_at.desc()")


class LeadModelInterest(Base):
    """A customer can enquire about SEVERAL models (a walk-in especially). One row per
    model + colour. The first row is also kept on the lead (model_id / color) so the
    list pages, quotation and reports keep working unchanged."""
    __tablename__ = "lead_model_interest"
    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), nullable=False, index=True)
    model_id = Column(Integer, ForeignKey("bike_model.id"), nullable=False)
    color = Column(String)
    created_at = Column(DateTime, default=now_ist)

    model = relationship("BikeModel")


class LeadFollowup(Base):
    __tablename__ = "lead_followup"
    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), nullable=False)
    user_id = Column(Integer, ForeignKey("app_user.user_id"))
    remark = Column(Text)
    contacted = Column(Boolean, default=True)
    disposition_id = Column(Integer, ForeignKey("disposition.id"))
    opportunity_status_id = Column(Integer, ForeignKey("opportunity_status.id"))
    next_followup_at = Column(DateTime)
    call_outcome = Column(String)          # CRE call: what happened on the call
    customer_feedback = Column(Text)       # CRE call: what the customer said
    created_at = Column(DateTime, default=now_ist)

    lead = relationship("Lead", back_populates="followups")
    disposition = relationship("Disposition")
    opportunity = relationship("OpportunityStatus")
    user = relationship("AppUser")


class TestRide(Base):
    __tablename__ = "test_ride"
    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), nullable=False)
    model_id = Column(Integer, ForeignKey("bike_model.id"))
    color = Column(String)
    status = Column(Enum(TestRideStatus), default=TestRideStatus.BOOKED)
    completed = Column(Boolean, default=False)
    scheduled_at = Column(DateTime)
    slot = Column(String)
    preferred_location = Column(String)   # Showroom / Home Test Ride / Office TD
    leadsquared_ref = Column(String)
    created_at = Column(DateTime, default=now_ist)

    lead = relationship("Lead", back_populates="test_rides")
    model = relationship("BikeModel")


class StageHistory(Base):
    """One row each time a lead's Enquiry Stage REALLY changes (never for a
    re-save of the same stage, and never for edits to remarks/phone/etc.).

    Written only by leads/stages.py (change_stage), so it can't drift from the
    stage itself. Rows are only ever added — never edited or deleted.
    Stages are stored as plain text (not a database enum) so adding a stage
    later needs no database change. changed_by_user_id is empty when the
    system moved the lead (e.g. a payment was saved).
    """
    __tablename__ = "lead_stage_history"
    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), nullable=False)
    from_stage = Column(String)
    to_stage = Column(String, nullable=False)
    changed_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    reason = Column(String)
    changed_at = Column(DateTime, default=now_ist, nullable=False)

    changed_by = relationship("AppUser")

    # "show this lead's history, newest first"
    __table_args__ = (Index("ix_stage_history_lead_time", "lead_id", "changed_at"),)


class FutureReminderAck(Base):
    """One person's answer to the "future customer" pop-up for one lead.
    done = they opened the customer / pressed Done; snoozed_until = "Remind me tomorrow".
    Rows are wiped whenever a new follow-up is saved on the lead (leads/future.py).
    Created on startup by app/db/schema_updates.py."""
    __tablename__ = "future_reminder_ack"
    __table_args__ = (UniqueConstraint("lead_id", "user_id", name="uq_future_ack_lead_user"),)
    id = Column(Integer, primary_key=True)
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("app_user.user_id"), nullable=False)
    done = Column(Boolean, default=False)
    snoozed_until = Column(Date)
    created_at = Column(DateTime, default=now_ist)

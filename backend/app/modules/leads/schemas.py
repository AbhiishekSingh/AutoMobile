from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel


class Lookup(BaseModel):
    id: int
    name: str

    class Config:
        from_attributes = True


class Lookups(BaseModel):
    enquiry_modes: list[Lookup]
    opportunity_statuses: list[Lookup]
    dispositions: list[Lookup]
    lost_reasons: list[Lookup]
    models: list[Lookup]


class LeadRow(BaseModel):
    """One row in the All Leads table."""
    lead_id: int
    enquiry_no: str
    enquiry_at: Optional[datetime]
    enquiry_mode: Optional[str]
    customer_name: str
    contact_masked: str
    model_name: Optional[str]
    opportunity_status: Optional[str]
    disposition: Optional[str]
    sla_flag: str          # GREEN | YELLOW | RED
    sla_state: str = ""    # COMPLETED | LATE | WITHIN_TIME | PENDING | OVERDUE
    assigned_pba: Optional[str] = None   # who the customer belongs to
    is_mine: bool = True                 # False = another PBA's customer (view only for a PBA under a branch login)


class LeadListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    rows: list[LeadRow]


class TileCount(BaseModel):
    key: str
    label: str
    count: int


class FollowupOut(BaseModel):
    id: int
    created_at: datetime
    remark: Optional[str]
    disposition: Optional[str]
    opportunity_status: Optional[str]
    next_followup_at: Optional[datetime]
    by: Optional[str]
    by_role: Optional[str] = None
    call_outcome: Optional[str] = None
    customer_feedback: Optional[str] = None


class TestRideOut(BaseModel):
    id: int
    model_name: Optional[str]
    color: Optional[str]
    status: str
    scheduled_at: Optional[datetime]
    slot: Optional[str]
    preferred_location: Optional[str]
    completed: bool


class PreviousDetails(BaseModel):
    """An earlier version of a customer's details (newest version is the
    customer's current details)."""
    full_name: Optional[str] = None
    alt_phone: Optional[str] = None
    email: Optional[str] = None
    city: Optional[str] = None
    pincode: Optional[str] = None
    replaced_by_source: Optional[str] = None
    replaced_by_enquiry_no: Optional[str] = None
    replaced_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class LeadDetail(BaseModel):
    view_only: bool = False   # PBA under a branch login looking at a colleague's customer
    branch_id: Optional[int] = None
    assigned_user_id: Optional[int] = None
    lead_id: int
    customer_id: int
    enquiry_no: str
    enquiry_date: Optional[datetime]
    enquiry_time: Optional[str]
    dealer_code: Optional[str]
    branch_code: Optional[str] = None
    branch_name: Optional[str]
    salesperson_name: Optional[str]
    salesperson_email: Optional[str]
    first_contact_at: Optional[datetime]
    within_3hrs: Optional[bool]
    followup_enquiry_mode: Optional[str]
    customer_name: str
    mobile: str
    pincode: Optional[str]
    model_name: Optional[str]
    color: Optional[str]
    sku_code: Optional[str]
    enquiry_stage: Optional[str]
    opportunity_status: Optional[str]
    disposition: Optional[str]
    lost_reason: Optional[str]
    next_followup_at: Optional[datetime]
    ageing_days: int
    # raw ids so edit dropdowns can pre-select the current value
    mode_id: Optional[int] = None
    model_id: Optional[int] = None
    opportunity_status_id: Optional[int] = None
    disposition_id: Optional[int] = None
    lost_reason_id: Optional[int] = None
    followups: list[FollowupOut]
    test_rides: list[TestRideOut]
    previous_details: list[PreviousDetails] = []
    showroom_visit: Optional[str] = None
    test_ride_interest: Optional[str] = None
    models: list[dict] = []          # every model + colour the customer enquired about


# ---------- returning customer (walk-in form phone check) ----------
class LookupCustomer(BaseModel):
    customer_id: int
    full_name: str
    phone: str
    alt_phone: Optional[str] = None
    email: Optional[str] = None
    city: Optional[str] = None
    pincode: Optional[str] = None


class LookupEnquiry(BaseModel):
    lead_id: int
    enquiry_no: str
    enquiry_at: Optional[datetime]
    model_name: Optional[str]
    enquiry_stage: Optional[str]
    opportunity_status: Optional[str]
    assigned_to: Optional[str]
    branch_name: Optional[str]


class CustomerLookup(BaseModel):
    exists: bool
    customer: Optional[LookupCustomer] = None
    enquiries: list[LookupEnquiry] = []          # newest first; the first one is taken over
    previous_details: list[PreviousDetails] = []


class LeadUpdate(BaseModel):
    """Partial update for a lead + its customer. Every field optional; only the
    keys sent are changed (used by the per-section edit on Customer Details)."""
    # customer fields
    full_name: Optional[str] = None
    phone: Optional[str] = None
    pincode: Optional[str] = None
    city: Optional[str] = None
    alt_phone: Optional[str] = None
    # lead fields
    enquiry_at: Optional[datetime] = None
    first_contact_at: Optional[datetime] = None
    dealer_code: Optional[str] = None
    branch_code: Optional[str] = None
    salesperson_email: Optional[str] = None
    mode_id: Optional[int] = None
    model_id: Optional[int] = None
    color: Optional[str] = None
    sku_code: Optional[str] = None
    enquiry_stage: Optional[str] = None
    opportunity_status_id: Optional[int] = None
    disposition_id: Optional[int] = None
    lost_reason_id: Optional[int] = None
    next_followup_at: Optional[datetime] = None
    ageing_days: Optional[int] = None
    # Reassignment — kept separate from the other "simple" fields in the router
    # because a change here needs to trigger a notification; explicitly Optional
    # so "key not sent" (no-op) is distinguishable from "sent as null" (unassign).
    assigned_user_id: Optional[int] = None


# ---------- create payloads ----------
class ModelInterestIn(BaseModel):
    model_id: int
    color: Optional[str] = None


class LeadCreate(BaseModel):
    full_name: str
    phone: str
    alt_phone: Optional[str] = None
    city: Optional[str] = None
    pincode: Optional[str] = None
    mode_id: Optional[int] = None
    model_id: Optional[int] = None
    color: Optional[str] = None
    models: Optional[list[ModelInterestIn]] = None   # several models of interest (first = main)
    lead_type: str = "SALES"
    source: str = "WALKIN"
    # CRE only (ignored for a PBA, whose lead goes to their own branch + themselves):
    branch_id: Optional[int] = None          # which of the CRE's branches
    assigned_user_id: Optional[int] = None   # PBA in that branch; empty = unassigned


class FollowupCreate(BaseModel):
    remark: Optional[str] = None
    contacted: bool = True
    disposition_id: Optional[int] = None
    opportunity_status_id: Optional[int] = None
    next_followup_at: Optional[datetime] = None
    # call details (required after an enquiry call unless already on the lead)
    model_id: Optional[int] = None
    color: Optional[str] = None
    showroom_visit: Optional[str] = None       # YES / NO / PLANNED
    test_ride_interest: Optional[str] = None   # YES / NO / PLANNED
    call_outcome: Optional[str] = None         # CRE: outcome of the call
    customer_feedback: Optional[str] = None    # CRE: customer feedback
    # Future customer: planned buying month (0 = "Not sure" -> January) and year
    future_buy_month: Optional[int] = None
    future_buy_year: Optional[int] = None


class TestRideCreate(BaseModel):
    model_id: Optional[int] = None
    color: Optional[str] = None
    status: str = "BOOKED"
    scheduled_at: Optional[datetime] = None
    slot: Optional[str] = None
    preferred_location: Optional[str] = None


class TestRideAction(BaseModel):
    """A button on a Test Ride History row."""
    action: Literal["complete", "reschedule", "cancel"]
    scheduled_at: Optional[datetime] = None   # reschedule: the new date & time
    slot: Optional[str] = None                # reschedule: optional new slot


class CustomerRow(BaseModel):
    """One row in the Customers list."""
    customer_id: int
    full_name: str
    contact_masked: str
    city: Optional[str]
    pincode: Optional[str]
    leads_count: int
    latest_enquiry_no: Optional[str]
    latest_model: Optional[str]
    latest_enquiry_at: Optional[datetime]
    latest_lead_id: Optional[int]


class CustomerListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    rows: list[CustomerRow]


class FollowupRow(BaseModel):
    """One row in the Follow-Ups feed."""
    lead_id: int
    enquiry_no: str
    customer_name: str
    contact_masked: str
    contact: Optional[str] = None   # full number, only for CRE / Owner / GM / Admin
    model_name: Optional[str]
    opportunity_status: Optional[str]
    disposition: Optional[str]
    next_followup_at: Optional[datetime]
    source: Optional[str] = None
    sla_flag: str
    sla_state: str = ""
    bucket: str            # overdue | today | upcoming


class FollowupListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    counts: dict           # {overdue, today, upcoming, all}
    rows: list[FollowupRow]


class PBADashboard(BaseModel):
    open_bookings: int
    booked: int
    invoiced: int
    delivered: int
    calls_today: int
    quotations_shared: int
    test_rides_completed: int
    test_rides_scheduled: int
    td_completed_ratio: int          # completed ÷ test rides due by today, %
    test_rides_pending_update: int = 0   # booked, date passed, not marked done
    test_rides_cancelled: int = 0
    test_rides_total: int = 0
    test_rides_due: int = 0          # the TD ratio's denominator
    # Total Target Ratio (stand-in): % of leads enquired in the period that
    # reached BOOKED/INVOICED, and the numbers behind it
    total_target_ratio: int = 0
    target_achieved: int = 0
    target_total: int = 0

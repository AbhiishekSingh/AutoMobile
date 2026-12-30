"""Rules for the hand-offs. The router only calls these; every rule lives here."""
from datetime import date, timedelta

from fastapi import HTTPException

from app.core.database import now_ist
from app.modules.handoffs.models import (InsurancePolicyHistory, AtwApproval, InsuranceCase, InvoiceDetail, OwnerApproval,
                                         RtoCase)
from app.modules.leads.stages import change_stage
from app.modules.leads.lookup_names import lookup_key
from app.modules.leads.models import EnquiryStage, Lead
import re
from app.modules.notifications.models import NotificationType
from app.modules.notifications.service import create_notification
from app.modules.payments import service as pay_svc
from app.modules.users.models import AppUser, Role, UserBranch

# policy type = the insurance company: key -> (label in the dropdown, company name on documents / messages)
POLICY_TYPES = {"ACKO": ("ACKO", "ACKO"),
                "BAGIC": ("BAGIC (Bajaj General)", "Bajaj General"),
                "NATIONAL": ("National Insurance", "National Insurance"),
                "POLICYBAZAR": ("Policy Bazar", "Policy Bazar")}
CUSTOMER_TYPES = {"MBO": "MBO", "CUSTOMER": "Customer"}
NOMINEE_RELATIONS = ["Father", "Mother", "Spouse", "Son", "Daughter", "Brother", "Sister", "Other"]
# insurance add-ons the PBA notes while taking the invoice details (stored as comma-separated keys)
ADDONS = {"ZERO_DEP": "Zero Depreciation", "PA": "PA - Personal Accident Cover", "RTI": "RTI - Return to Invoice",
          "ENGINE": "Engine Protection", "HELMET": "Helmet Protection"}
def policy_label(case):
    """e.g. "MBO Policy - ACKO" / "Customer Policy - BAGIC (Bajaj General)"; None until the PBA has chosen."""
    if not case or case.policy_type not in POLICY_TYPES:
        return None
    ct = CUSTOMER_TYPES.get(case.customer_type)
    return f"{ct} Policy - {POLICY_TYPES[case.policy_type][0]}" if ct else POLICY_TYPES[case.policy_type][0]


def policy_type_options():
    return [{"value": k, "label": v[0]} for k, v in POLICY_TYPES.items()]


REG_TYPES = {"REGULAR": "Regular No.", "CHOICE": "Choice No.", "BH_PASSING": "BH Passing No."}
RTO_STATUSES = {"PENDING": "Pending", "IN_PROCESS": "In process", "REGISTERED": "Registered"}
SPECIAL_ITEMS = {"PRICE": "Price", "CHOICE_NO": "Choice No. plate", "BH_PASSING_NO": "BH Passing No. plate",
                 "ACCESSORIES": "Accessories", "DELAYED_PAYMENT": "Delayed payment from customer",
                 "FULL_PAYMENT_ON_DELIVERY": "Full payment on delivery date",
                 "DELIVERY_DATE": "Final bike delivery date"}
ATW_LABELS = {"PENDING": "ATW Pending Owner Approval",
              "APPROVED": "ATW Approved – 10 Years Engine Warranty", "REJECTED": "ATW Rejected"}
BOOKING_DONE_KEY = lookup_key("BOOKING DONE")
REMINDER_DAYS = 5
WRITE_INSURANCE_ROLES = ("INSURANCE", "CRE", "ADMIN")
WRITE_RTO_ROLES = ("RTO", "ADMIN")


# ---------- who to notify ----------
def _ids(db, roles, branch_id=None):
    q = db.query(AppUser).filter(AppUser.role.in_(roles), AppUser.is_active.is_(True))
    if branch_id is not None and Role.CRE in roles and len(roles) == 1:
        q = q.join(UserBranch, UserBranch.user_id == AppUser.user_id).filter(UserBranch.branch_id == branch_id)
    return [u.user_id for u in q.all()]


def _notify(db, user_ids, type_, title, message, lead, actor_id):
    for uid in dict.fromkeys(user_ids):
        create_notification(db, user_id=uid, type_=type_, title=title, message=message,
                            reference_type="lead", reference_id=lead.lead_id, actor_user_id=actor_id)


def _who(lead: Lead) -> str:
    return f"{lead.customer.full_name} ({lead.enquiry_no})"


# ---------- insurance ----------
def is_booking_done(lead: Lead) -> bool:
    return bool(lead.opportunity and lookup_key(lead.opportunity.name) == BOOKING_DONE_KEY)


def ensure_insurance_case(db, lead: Lead, actor_id=None) -> InsuranceCase:
    """Called when a lead reaches BOOKING DONE: the insurance file starts straight away."""
    from app.modules.owner_flow import service as of
    new = of.start_initial(db, lead, actor_id)          # the Owner's initial approval comes first
    of.maybe_start_insurance(db, lead, actor_id)        # insurance only after approval + payment + documents
    return new


def get_case(db, model, lead_id):
    return db.query(model).filter(model.lead_id == lead_id).first()


def check_nominee(c: InsuranceCase) -> list[str]:
    miss = []
    if not (c.nominee_name or "").strip(): miss.append("nominee name")
    if not c.nominee_age: miss.append("nominee age")
    if not c.nominee_relation: miss.append("nominee relation")
    elif c.nominee_relation == "Other" and not (c.nominee_relation_other or "").strip():
        miss.append("nominee relation (specify)")
    return miss


def complete_insurance(db, lead: Lead, c: InsuranceCase, *, policy_no, start, expiry, premium, saved, user):
    if c.status == "COMPLETED":
        raise HTTPException(400, "The insurance is already completed")
    if c.policy_type not in POLICY_TYPES:
        raise HTTPException(400, "Select the insurance policy type first")
    miss = check_nominee(c)
    if miss:
        raise HTTPException(400, "Enter the nominee details first: " + ", ".join(miss))
    from app.modules.insurance.service import missing_documents
    gap = missing_documents(db, lead, c)
    if gap:
        raise HTTPException(400, "Upload the required documents first: " + ", ".join(gap))
    if not c.docs_verified_at:
        raise HTTPException(400, "Mark the documents as verified first")
    policy_no = (policy_no or "").strip()
    if not policy_no:
        raise HTTPException(400, "Policy number is required")
    if expiry <= start:
        raise HTTPException(400, "The policy expiry date must be after the start date")
    if premium is not None and premium < 0:
        raise HTTPException(400, "Premium cannot be negative")
    dup = db.query(InsuranceCase).filter(InsuranceCase.policy_no.ilike(policy_no),
                                         InsuranceCase.id != c.id).first()
    if not dup:
        dup = db.query(InsurancePolicyHistory).filter(InsurancePolicyHistory.policy_no.ilike(policy_no)).first()
    if dup:
        raise HTTPException(400, "This policy number has already been used" + (" on a cancelled policy" if isinstance(dup, InsurancePolicyHistory) else " on another booking"))
    c.policy_no, c.policy_start, c.policy_expiry, c.premium = policy_no, start, expiry, premium
    c.pdf_original_name, c.pdf_stored_path, c.pdf_size_bytes = (saved["original_name"], saved["stored_path"],
                                                                saved["size_bytes"])
    c.status, c.completed_at, c.completed_by_user_id = "COMPLETED", now_ist(), user.user_id
    c.updated_by_user_id = user.user_id
    # the file now goes to the Owner for the FINAL approval (the RTO gets it only after that)
    from app.modules.owner_flow import service as of
    of.request_final(db, lead, user.user_id)
    company = POLICY_TYPES[c.policy_type][1]
    msg = (f"{_who(lead)}: {company} policy {policy_no} is ready (valid till {expiry:%d-%m-%Y}). "
           "The insurance PDF is on the lead page.")
    _notify(db, [lead.assigned_user_id], NotificationType.INSURANCE_DONE, "Insurance policy uploaded",
            msg, lead, user.user_id)
    db.flush()
    from app.modules.whatsapp import service as wa      # WhatsApp alert to the PBA (never blocks the policy)
    wa.auto_send(db, "INSURANCE_PBA", lead, user=user, recipient="PBA")
    sync_stage(db, lead, user.user_id)


def _quoted_reg_type(db, lead):
    q = pay_svc.latest_quotation(db, lead.lead_id)
    return q.hspr_registration_type.value if q and q.hspr_registration_type else None


# ---------- RTO ----------
def update_rto(db, lead: Lead, rto: RtoCase, data: dict, user):
    if "registration_type" in data and data["registration_type"] not in (None, *REG_TYPES):
        raise HTTPException(400, "Unknown registration type")
    if "status" in data and data["status"] not in RTO_STATUSES:
        raise HTTPException(400, "Unknown RTO status")
    before_no, before_dd = rto.registration_no, rto.delivery_date
    if data.get("status") in ("IN_PROCESS", "REGISTERED") and rto.status != data["status"]:
        from app.modules.rto_docs import service as rd
        from app.modules.rto_docs.models import RtoDocProfile
        prof = db.query(RtoDocProfile).filter(RtoDocProfile.lead_id == lead.lead_id).first()
        gap = rd.missing(db, lead.lead_id, prof)
        if gap:
            raise HTTPException(400, "RTO documents are incomplete: " + ", ".join(gap))
    for k in ("status", "registration_type", "choice_number", "registration_no", "registration_date", "delivery_date"):
        if k in data:
            v = data[k]
            setattr(rto, k, (v.strip() or None) if isinstance(v, str) else v)
    if rto.registration_type != "CHOICE":
        rto.choice_number = None
    elif rto.status == "REGISTERED" and not rto.choice_number:
        raise HTTPException(400, "Enter the Choice number to mark it Registered")
    if rto.status == "REGISTERED" and not rto.registration_no:
        raise HTTPException(400, "Enter the registration number to mark it Registered")
    if rto.registration_no and not rto.registration_date:
        rto.registration_date = date.today()
    rto.updated_by_user_id = user.user_id
    db.flush()
    sync_stage(db, lead, user.user_id)
    if rto.registration_no != before_no or rto.delivery_date != before_dd:
        bits = []
        if rto.registration_no: bits.append(f"registration no. {rto.registration_no}")
        if rto.delivery_date: bits.append(f"delivery date {rto.delivery_date:%d-%m-%Y}")
        _notify(db, [lead.assigned_user_id], NotificationType.RTO_UPDATE, "RTO update",
                f"{_who(lead)}: " + ", ".join(bits) + ".", lead, user.user_id)


# ---------- owner approval ----------
def request_approval(db, lead: Lead, items: list[str], note, delivery_date, user) -> OwnerApproval:
    booking = pay_svc.get_booking(db, lead.lead_id)
    if not booking or not booking.payments:
        raise HTTPException(400, "Record the booking payment before asking for approval")
    items = [i for i in dict.fromkeys(items or [])]
    bad = [i for i in items if i not in SPECIAL_ITEMS]
    if bad:
        raise HTTPException(400, "Unknown approval item: " + ", ".join(bad))
    if not delivery_date:
        raise HTTPException(400, "Enter the final bike delivery date")
    if delivery_date < date.today():
        raise HTTPException(400, "The delivery date cannot be in the past")
    appr = get_case(db, OwnerApproval, lead.lead_id)
    if appr and appr.status == "PENDING":
        raise HTTPException(400, "An approval request is already waiting for the Owner")
    if appr and appr.status == "APPROVED":
        raise HTTPException(400, "This deal is already approved")
    if not appr:
        appr = OwnerApproval(lead_id=lead.lead_id); db.add(appr)
    appr.status, appr.special_items, appr.note = "PENDING", ",".join(items) or None, (note or "").strip() or None
    appr.delivery_date, appr.requested_by_user_id, appr.requested_at = delivery_date, user.user_id, now_ist()
    appr.decided_by_user_id = appr.decided_at = appr.decision_note = None
    db.flush()
    _notify(db, _ids(db, [Role.OWNER]), NotificationType.APPROVAL_REQUESTED, "Approval needed",
            f"{_who(lead)}: approval requested by {user.full_name}.", lead, user.user_id)
    return appr


def decide(db, lead: Lead, row, approve: bool, note, user, type_, label: str):
    if row.status != "PENDING":
        raise HTTPException(400, "This request has already been decided")
    note = (note or "").strip() or None
    if not approve and not note:
        raise HTTPException(400, "Enter the reason for rejecting")
    row.status = "APPROVED" if approve else "REJECTED"
    row.decided_by_user_id, row.decided_at, row.decision_note = user.user_id, now_ist(), note
    _notify(db, [row.requested_by_user_id, lead.assigned_user_id], type_, f"{label} {row.status.lower()}",
            f"{_who(lead)}: {label} {row.status.lower()} by the Owner" + (f" — {note}" if note else "."),
            lead, user.user_id)


# ---------- ATW ----------
def request_atw(db, lead: Lead, user) -> AtwApproval:
    q = pay_svc.latest_quotation(db, lead.lead_id)
    if not q or q.engine_warranty_years != 10:
        raise HTTPException(400, "The quotation does not include the 10-year engine warranty")
    row = get_case(db, AtwApproval, lead.lead_id)
    if row and row.status in ("PENDING", "APPROVED"):
        raise HTTPException(400, "ATW is already " + ("approved" if row.status == "APPROVED" else "waiting for the Owner"))
    if not row:
        row = AtwApproval(lead_id=lead.lead_id); db.add(row)
    row.status, row.model_name = "PENDING", (q.model.name if q.model else None)
    inv = get_case(db, InvoiceDetail, lead.lead_id)
    row.chassis_no = inv.chassis_no if inv else None
    row.requested_by_user_id, row.requested_at = user.user_id, now_ist()
    row.decided_by_user_id = row.decided_at = row.decision_note = None
    db.flush()
    _notify(db, _ids(db, [Role.OWNER]), NotificationType.ATW_REQUESTED, "ATW approval needed",
            f"{_who(lead)}: 10-year engine warranty (ATW) requested by {user.full_name}.", lead, user.user_id)
    return row


# ---------- stage follows the milestones ----------
def sync_stage(db, lead: Lead, actor_id=None) -> None:
    """Move the lead forward as far as its milestones allow, one allowed step at a time:
    Booked -> Invoiced (invoice saved) -> Insurance Done (policy uploaded) -> RTO Done (registered).
    Each milestone is recorded whenever it happens and the stage catches up in this order.
    To change the order, edit ALLOWED_NEXT in leads/stages.py and the list below."""
    ins, rto = get_case(db, InsuranceCase, lead.lead_id), get_case(db, RtoCase, lead.lead_id)
    inv = get_case(db, InvoiceDetail, lead.lead_id)
    done = {EnquiryStage.INSURANCE_DONE: bool(ins and ins.status == "COMPLETED"),
            EnquiryStage.RTO_DONE: bool(rto and rto.status == "REGISTERED"),
            EnquiryStage.INVOICED: bool(inv)}
    order = [EnquiryStage.BOOKED, EnquiryStage.INVOICED, EnquiryStage.INSURANCE_DONE, EnquiryStage.RTO_DONE]
    cur = lead.enquiry_stage
    if cur not in order:          # Open, Delivered or Closed: not moved by a milestone
        return
    while order.index(cur) + 1 < len(order) and done[order[order.index(cur) + 1]]:
        cur = order[order.index(cur) + 1]
        change_stage(db, lead, cur, actor_user_id=actor_id, reason="Milestone completed")


# ---------- invoice details ----------
_VIN = re.compile(r"^[A-Z0-9]{10,20}$")


def save_invoice(db, lead: Lead, d: dict, saved, user) -> InvoiceDetail:
    """d: invoice_no, invoice_date, chassis_no, engine_no, registration_type, hypothecation,
    nominee_name, nominee_relation, insurance_addon, delivery_date.  saved: uploaded file info or None."""
    booking = pay_svc.get_booking(db, lead.lead_id)
    if not booking or not booking.payments:
        raise HTTPException(400, "Record the booking payment before adding the invoice")
    if lead.enquiry_stage in (EnquiryStage.DELIVERED, EnquiryStage.CLOSED):
        raise HTTPException(400, "The invoice can't be changed after delivery or closing")
    row = get_case(db, InvoiceDetail, lead.lead_id)
    chassis = (d.get("chassis_no") or "").strip().upper().replace(" ", "")
    engine = (d.get("engine_no") or "").strip().upper().replace(" ", "")
    if not chassis or not engine:
        raise HTTPException(400, "Chassis number and engine number are mandatory")
    if not _VIN.match(chassis):
        raise HTTPException(400, "The chassis number must be 10-20 letters/digits")
    if not re.match(r"^[A-Z0-9*\-/]{5,25}$", engine):
        raise HTTPException(400, "The engine number looks wrong (5-25 letters/digits)")
    for col, val, label in ((InvoiceDetail.chassis_no, chassis, "chassis"), (InvoiceDetail.engine_no, engine, "engine")):
        q = db.query(InvoiceDetail).filter(col == val)
        if row:
            q = q.filter(InvoiceDetail.id != row.id)
        if q.first():
            raise HTTPException(400, f"This {label} number is already on another customer's invoice")
    if not row and not saved:
        raise HTTPException(400, "Upload the invoice copy")
    if d.get("registration_type") not in (None, "", *REG_TYPES):
        raise HTTPException(400, "Unknown registration type")
    if d.get("registration_type") == "CHOICE" and (d.get("choice_number") or "").strip() and len(d["choice_number"].strip()) > 10:
        raise HTTPException(400, "Choice number looks too long")
    if d.get("invoice_date") and d["invoice_date"] > date.today():
        raise HTTPException(400, "The invoice date cannot be in the future")
    if d.get("delivery_date") and d["delivery_date"] < date.today() and not (row and row.delivery_date == d["delivery_date"]):
        raise HTTPException(400, "The delivery date cannot be in the past")
    if d.get("nominee_relation") not in (None, "", *NOMINEE_RELATIONS):
        raise HTTPException(400, "Unknown nominee relation")
    if d.get("nominee_age") is not None and not (1 <= int(d["nominee_age"]) <= 120):
        raise HTTPException(400, "The nominee age must be between 1 and 120")
    if d.get("nominee_relation") == "Other" and not (d.get("nominee_relation_other") or "").strip():
        raise HTTPException(400, "Say what the nominee's relation is")
    addons = [a for a in (d.get("insurance_addon") or "").split(",") if a.strip()]
    if any(a.strip() not in ADDONS for a in addons):
        raise HTTPException(400, "Unknown insurance add-on")
    d["insurance_addon"] = ",".join(dict.fromkeys(a.strip() for a in addons)) or None
    if d.get("nominee_relation") != "Other":
        d["nominee_relation_other"] = None

    first = row is None
    if first:
        row = InvoiceDetail(lead_id=lead.lead_id, chassis_no=chassis, engine_no=engine,
                            created_by_user_id=user.user_id)
        db.add(row)
    row.chassis_no, row.engine_no = chassis, engine
    for k in ("invoice_no", "registration_type", "choice_number", "hypothecation", "nominee_name", "nominee_relation", "nominee_relation_other", "insurance_addon"):
        v = d.get(k)
        setattr(row, k, (v.strip() or None) if isinstance(v, str) else v)
    row.nominee_age = d.get("nominee_age")
    row.invoice_date, row.delivery_date = d.get("invoice_date"), d.get("delivery_date")
    if saved:
        row.file_original_name, row.file_stored_path = saved["original_name"], saved["stored_path"]
        row.file_content_type, row.file_size_bytes = saved["content_type"], saved["size_bytes"]
    db.flush()
    _push_invoice_details(db, lead, row)
    sync_stage(db, lead, user.user_id)
    from app.modules.owner_flow import service as of
    of.maybe_start_insurance(db, lead, user.user_id)     # the invoice details were the last thing Insurance was waiting for
    return row


def _push_invoice_details(db, lead: Lead, inv: InvoiceDetail) -> None:
    """Carry the invoice details to the other desks so nobody types them twice."""
    atw = get_case(db, AtwApproval, lead.lead_id)
    if atw:
        atw.chassis_no = inv.chassis_no                      # ATW is tied to the chassis number
    ins = get_case(db, InsuranceCase, lead.lead_id)
    if ins and ins.status != "COMPLETED":                    # prefill only what is still empty
        if inv.hypothecation and not ins.hypothecation:
            ins.hypothecation = inv.hypothecation
        if inv.nominee_name and not ins.nominee_name:       # the nominee the PBA asked the customer for
            ins.nominee_name = inv.nominee_name
            if inv.nominee_age and not ins.nominee_age:
                ins.nominee_age = inv.nominee_age
            if inv.nominee_relation and not ins.nominee_relation:
                ins.nominee_relation = inv.nominee_relation
                ins.nominee_relation_other = inv.nominee_relation_other
    rto = get_case(db, RtoCase, lead.lead_id)
    if rto:
        if inv.registration_type:
            rto.registration_type = inv.registration_type
        if inv.choice_number:
            rto.choice_number = inv.choice_number
        if inv.delivery_date and not rto.delivery_date:
            rto.delivery_date = inv.delivery_date


# ---------- the panel shown on the lead page ----------
def _d(v): return v.isoformat() if v else None


def customer_block(db, lead: Lead, booking=None) -> dict:
    """The basic customer details shown at the top of the Owner / GM / Admin / RTO customer file."""
    from app.modules.leads.models import BikeModel
    from app.modules.users.models import Branch
    c = lead.customer
    m = db.get(BikeModel, lead.model_id) if lead.model_id else None
    b = db.get(Branch, lead.branch_id) if lead.branch_id else None
    pba = db.get(AppUser, lead.assigned_user_id) if lead.assigned_user_id else None
    return {"name": c.full_name, "phone": c.phone, "alt_phone": c.alt_phone, "email": c.email, "city": c.city, "pincode": c.pincode,
            "enquiry_no": lead.enquiry_no, "enquiry_date": lead.enquiry_at.isoformat() if lead.enquiry_at else None,
            "branch": b.name if b else None, "model": m.name if m else None, "color": lead.color,
            "pba": pba.full_name if pba else None, "pba_login": pba.login_id if pba else None,
            "stage": lead.enquiry_stage.value.replace("_", " ").title() if lead.enquiry_stage else None,
            "booking_date": booking.created_at.isoformat() if booking and booking.created_at else None}


def panel(db, lead: Lead) -> dict:
    ins, rto = get_case(db, InsuranceCase, lead.lead_id), get_case(db, RtoCase, lead.lead_id)
    appr, atw = get_case(db, OwnerApproval, lead.lead_id), get_case(db, AtwApproval, lead.lead_id)
    q = pay_svc.latest_quotation(db, lead.lead_id)
    booking = pay_svc.get_booking(db, lead.lead_id)
    inv = get_case(db, InvoiceDetail, lead.lead_id)
    return {
        "customer": customer_block(db, lead, booking),
        "booking_no": booking.booking_no if booking else None,
        "insurance": None if not ins else {
            "status": ins.status, "policy_type": ins.policy_type,
            "policy_type_label": policy_label(ins),
            "company": POLICY_TYPES.get(ins.policy_type, (None, None))[1],
            "nominee_name": ins.nominee_name, "nominee_age": ins.nominee_age,
            "nominee_relation": ins.nominee_relation, "nominee_relation_other": ins.nominee_relation_other,
            "hypothecation": ins.hypothecation, "pan_no": ins.pan_no, "policy_no": ins.policy_no,
            "customer_type": ins.customer_type, "addons": [k for k in (ins.addons or "").split(",") if k in ADDONS],
            "addon_labels": [ADDONS[k] for k in (ins.addons or "").split(",") if k in ADDONS],
            "policy_start": _d(ins.policy_start), "policy_expiry": _d(ins.policy_expiry),
            "premium": ins.premium, "has_pdf": bool(ins.pdf_stored_path),
            "completed_at": ins.completed_at,
            "completed_by": ins.completed_by.full_name if ins.completed_by else None,
            "policy_status": ins.policy_status or "ACTIVE", "cancel_date": _d(ins.cancel_date), "cancel_remark": ins.cancel_remark,
            "refund_amount": ins.refund_amount, "refund_expected_date": _d(ins.refund_expected_date),
            "nominee_missing": check_nominee(ins)},
        "rto": None if not rto else {
            "status": rto.status, "status_label": RTO_STATUSES.get(rto.status),
            "registration_type": rto.registration_type,
            "registration_type_label": REG_TYPES.get(rto.registration_type),
            "choice_number": rto.choice_number,
            "registration_no": rto.registration_no, "registration_date": _d(rto.registration_date),
            "delivery_date": _d(rto.delivery_date)},
        "invoice": None if not inv else {
            "invoice_no": inv.invoice_no, "invoice_date": _d(inv.invoice_date), "chassis_no": inv.chassis_no,
            "engine_no": inv.engine_no, "registration_type": inv.registration_type, "choice_number": inv.choice_number,
            "hypothecation": inv.hypothecation, "nominee_name": inv.nominee_name,
            "nominee_relation": inv.nominee_relation, "nominee_age": inv.nominee_age,
            "nominee_relation_other": inv.nominee_relation_other, "insurance_addon": inv.insurance_addon,
            "addons": [k for k in (inv.insurance_addon or "").split(",") if k in ADDONS],
            "addon_labels": [ADDONS[k] for k in (inv.insurance_addon or "").split(",") if k in ADDONS],
            "delivery_date": _d(inv.delivery_date), "file_name": inv.file_original_name,
            "has_file": bool(inv.file_stored_path), "saved_at": inv.updated_at},
        "approval": None if not appr else {
            "status": appr.status, "items": [i for i in (appr.special_items or "").split(",") if i],
            "note": appr.note, "delivery_date": _d(appr.delivery_date),
            "requested_by": appr.requested_by.full_name if appr.requested_by else None,
            "requested_at": appr.requested_at,
            "decided_by": appr.decided_by.full_name if appr.decided_by else None,
            "decided_at": appr.decided_at, "decision_note": appr.decision_note},
        "atw": {"eligible": bool(q and q.engine_warranty_years == 10),
                "status": atw.status if atw else None,
                "label": ATW_LABELS.get(atw.status) if atw else None,
                "model_name": atw.model_name if atw else None, "chassis_no": atw.chassis_no if atw else None,
                "decided_at": atw.decided_at if atw else None,
                "decided_by": atw.decided_by.full_name if atw and atw.decided_by else None,
                "decision_note": atw.decision_note if atw else None},
        "options": {"addons": [{"value": k, "label": v} for k, v in ADDONS.items()],
                    "policy_types": policy_type_options(),
                    "customer_types": [{"value": k, "label": v} for k, v in CUSTOMER_TYPES.items()],
                    "nominee_relations": NOMINEE_RELATIONS,
                    "reg_types": [{"value": k, "label": v} for k, v in REG_TYPES.items()],
                    "rto_statuses": [{"value": k, "label": v} for k, v in RTO_STATUSES.items()],
                    "special_items": [{"value": k, "label": v} for k, v in SPECIAL_ITEMS.items()]},
    }


# ---------- 5-day delivery pop-up ----------
def delivery_reminders(db, leads_query) -> list[dict]:
    """Approved deals whose delivery date is within the next 5 days (today included)."""
    today = date.today()
    rows = (leads_query.join(OwnerApproval, OwnerApproval.lead_id == Lead.lead_id)
            .filter(OwnerApproval.status == "APPROVED",
                    OwnerApproval.delivery_date >= today,
                    OwnerApproval.delivery_date <= today + timedelta(days=REMINDER_DAYS),
                    Lead.enquiry_stage.notin_([EnquiryStage.DELIVERED, EnquiryStage.CLOSED]))
            .add_columns(OwnerApproval.delivery_date).order_by(OwnerApproval.delivery_date).all())
    return [{"lead_id": l.lead_id, "enquiry_no": l.enquiry_no, "customer_name": l.customer.full_name,
             "delivery_date": dd.isoformat(), "days_left": (dd - today).days} for l, dd in rows]


def sales_file(db, lead: Lead) -> dict:
    """What the sales side did with this customer (Owner / GM / Admin view): follow-up calls of the PBA and the CRE,
    the opportunity status, test rides, quotations and the CRE's after-delivery feedback."""
    from app.modules.final_review.models import FinalReview
    from app.modules.leads.models import LeadFollowup, TestRide
    from app.modules.quotations.models import Quotation, QuotationStatus
    users = {u.user_id: u for u in db.query(AppUser).all()}
    nm = lambda uid: users[uid].full_name if uid in users else None
    rl = lambda uid: users[uid].role.value if uid in users else None
    fus = (db.query(LeadFollowup).filter(LeadFollowup.lead_id == lead.lead_id)
           .order_by(LeadFollowup.created_at.desc(), LeadFollowup.id.desc()).all())
    now = now_ist()
    calls = [{"when": _d(f.created_at), "by": nm(f.user_id), "role": rl(f.user_id), "reached": bool(f.contacted),
              "disposition": f.disposition.name if f.disposition else None,
              "outcome": (f.call_outcome or "").replace("_", " ").title() or None, "remark": (f.remark or "").strip() or None,
              "customer_said": (f.customer_feedback or "").strip() or None,
              "opportunity": f.opportunity.name if f.opportunity else None, "next": _d(f.next_followup_at)} for f in fus]
    first = fus[-1].created_at if fus else None
    last = fus[0].created_at if fus else None
    nxt = lead.next_followup_at if lead.enquiry_stage not in (EnquiryStage.CLOSED, EnquiryStage.DELIVERED) else None   # nothing to chase any more
    # first call within 3 hours of the lead reaching the PBA = green (the client's rule)
    first_flag = None
    if lead.enquiry_at:
        first_at = lead.first_contact_at or first
        first_flag = ("GREEN" if first_at and (first_at - lead.enquiry_at).total_seconds() <= 3 * 3600 else "RED") if first_at \
            else ("RED" if (now - lead.enquiry_at).total_seconds() > 3 * 3600 else None)
    rides = [{"when": _d(r.scheduled_at or r.created_at), "status": r.status.value if r.status else None,
              "model": r.model.name if r.model else None, "color": r.color, "place": r.preferred_location, "slot": r.slot}
             for r in db.query(TestRide).filter(TestRide.lead_id == lead.lead_id).order_by(TestRide.created_at.desc()).all()]
    qs = []
    for q in (db.query(Quotation).filter(Quotation.lead_id == lead.lead_id, Quotation.status != QuotationStatus.DRAFT)
              .order_by(Quotation.created_at.desc()).all()):
        qs.append({"no": q.quotation_no, "when": _d(q.created_at), "status": q.status.value if q.status else None,
                   "by": nm(q.created_by_user_id), "model": q.model.name if q.model else None, "color": q.color,
                   "on_road": float(q.on_road_price) if q.on_road_price is not None else None,
                   "offered": float(q.discounted_price) if q.discounted_price is not None else None,
                   "payment_type": q.payment_type, "down_payment": float(q.down_payment) if q.down_payment is not None else None,
                   "engine_warranty_years": q.engine_warranty_years, "valid_until": _d(q.valid_until),
                   "reg_type": q.hspr_registration_type.value if q.hspr_registration_type else None,
                   "gives": [x for x, on in (("Studio helmet", q.acc_helmet), ("Parking cover", q.acc_parking_cover),
                                              ("RSA 1 year", q.rsa_one_year)) if on],
                   "emi": [{"months": e.tenure_months, "emi": float(e.monthly_emi) if e.monthly_emi is not None else None,
                            "down": float(e.down_payment) if e.down_payment is not None else None,
                            "roi": float(e.roi_percent) if e.roi_percent is not None else None} for e in q.emi_options]})
    rv = db.query(FinalReview).filter(FinalReview.lead_id == lead.lead_id).first()
    review = None if not rv else {"date": _d(rv.review_date), "status": (rv.status or "").replace("_", " ").title(),
                                  "by": nm(rv.reviewed_by_user_id), "product": rv.product_satisfaction,
                                  "experience": rv.customer_experience, "feedback": rv.customer_feedback,
                                  "remarks": rv.cre_remarks, "attempts": rv.attempts}
    return {"opportunity": lead.opportunity.name if lead.opportunity else None,
            "calls": calls, "summary": {"total": len(calls), "pba": sum(1 for c in calls if c["role"] == "PBA"),
                                         "cre": sum(1 for c in calls if c["role"] == "CRE"), "first_call": _d(first),
                                         "last_call": _d(last), "days_since": (now.date() - last.date()).days if last else None,
                                         "next": _d(nxt), "overdue": bool(nxt and nxt < now), "first_flag": first_flag},
            "test_rides": rides, "quotations": qs, "review": review}

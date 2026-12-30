"""DEMO DATA for a TEST / LOCAL database only: turns imported leads into a full sales pipeline so every page has something to show.

  python -m app.seeds.demo_pipeline --yes-this-is-test-data [--allow-existing-bookings]

Creates, on top of leads that are already imported: follow-up calls (CRE and PBA), quotations, bookings with payments, owner approvals,
insurance, RTO, invoices, deliveries, after-delivery reviews and a few ATW requests. Dates run in a believable order, all in the past.
Every booking it makes is numbered BKDEMO-xxxx.

SAFE-GUARDS: it refuses to run if (a) the flag above is missing, (b) any booking that is NOT a BKDEMO booking already exists (that would be
real data), or (c) the demo has already been loaded. It never deletes or changes existing bookings.
"""
import random
import sys
from datetime import date, datetime, timedelta
from decimal import Decimal

from app.core.database import SessionLocal, now_ist
from app.db import base as _base  # noqa: F401  (registers all models)
from app.modules.final_review.models import FinalReview
from app.modules.handoffs.models import AtwApproval, InsuranceCase, InvoiceDetail, RtoCase
from app.modules.leads.models import BikeModel, EnquiryStage as S, Lead, LeadFollowup, StageHistory
from app.modules.owner_flow.models import OwnerStageApproval
from app.modules.payments.models import Booking, Payment
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.users.models import AppUser, Role

random.seed(21)
REMARKS = ["Interested, wants a test ride this week", "Asked for the on-road price", "Comparing with another brand", "Will visit the showroom on the weekend",
           "Needs finance, sharing documents", "Busy, asked to call in the evening", "Price is a little high, wants a discount", "Ready to book, checking the colour",
           "Spoke to the family, will confirm", "Phone not reachable, will retry", ""]
OUTCOME = ["INTERESTED", "CALL_LATER", "NOT_REACHABLE", "INTERESTED", "VISIT_PLANNED"]
POLICY = ["ACKO", "BAGIC", "NATIONAL", "POLICYBAZAR"]
BANKS = ["HDFC Bank", "ICICI Bank", "Bajaj Finserv", "Axis Bank"]
FEEDBACK = ["Very happy with the bike and the handover", "Delivery was smooth, thank you", "Bike is great, wanted the delivery a bit sooner", "Good service from the PBA"]
# days needed after the enquiry for each tier to be fully in the past
NEED = {"DELIVERED": 14, "RTO_DONE": 10, "INSURANCE_DONE": 7, "INVOICED": 4, "BOOKED": 3}


def price_for(name):
    n = (name or "").upper()
    base = 200000 if "125" in n or "160" in n else 240000 if "200" in n or "250" in n else 330000 if "390" in n else 280000
    return Decimal(base + random.randint(0, 9) * 5000)


def main():
    if "--yes-this-is-test-data" not in sys.argv:
        print("Refusing to run: add --yes-this-is-test-data (this fills the database with DEMO bookings, payments, insurance, RTO, etc.)")
        return
    db = SessionLocal()
    try:
        real = db.query(Booking).filter(~Booking.booking_no.like("BKDEMO-%")).count()
        if real and "--allow-existing-bookings" not in sys.argv:
            print(f"Refusing to run: {real} real booking(s) already exist. This loader is for test databases only.")
            print("If this is your own LOCAL test database (the existing bookings are only test entries), add --allow-existing-bookings.")
            print("Existing bookings are never changed; the demo only works on leads that are still OPEN.")
            return
        if db.query(Booking).filter(Booking.booking_no.like("BKDEMO-%")).count():
            print("The demo pipeline is already loaded. Nothing changed.")
            return
        now = now_ist().replace(tzinfo=None) if now_ist().tzinfo else now_ist()
        cres = db.query(AppUser).filter(AppUser.role == Role.CRE, AppUser.is_active.is_(True)).all()
        owner = db.query(AppUser).filter(AppUser.role == Role.OWNER).first()
        names = {m.id: m.name for m in db.query(BikeModel).all()}
        leads = (db.query(Lead).filter(Lead.enquiry_stage == S.OPEN, Lead.model_id.isnot(None), Lead.enquiry_at < now - timedelta(days=3))
                 .order_by(Lead.assigned_user_id.is_(None), Lead.enquiry_at.asc()).all())
        # leads that already carry any hand-over / approval / booking row (leftover test entries) are left alone: those tables allow one row per lead
        taken = set()
        for M in (Booking, OwnerStageApproval, InsuranceCase, RtoCase, InvoiceDetail, FinalReview, AtwApproval):
            taken |= {r[0] for r in db.query(M.lead_id).all()}
        leads = [l for l in leads if l.lead_id not in taken]
        if len(leads) < 15:
            print("Not enough open leads. Import the demo leads Excel first (Admin > Import Leads), then run this again.")
            return

        # ---- 1. follow-up calls on most leads
        calls = 0
        allv = db.query(Lead).filter(Lead.enquiry_at < now - timedelta(hours=2)).all()
        for l in allv:
            if random.random() < 0.28: continue
            for k in range(random.choice([1, 1, 2, 3, 4])):
                who = random.choice(cres) if cres and random.random() < 0.65 else (db.get(AppUser, l.assigned_user_id) if l.assigned_user_id else (cres[0] if cres else None))
                at = min(l.enquiry_at + timedelta(hours=random.choice([0.5, 1, 2, 5, 20]) + k * random.randint(20, 60)), now - timedelta(hours=1))
                db.add(LeadFollowup(lead_id=l.lead_id, user_id=who.user_id if who else None, remark=random.choice(REMARKS), contacted=random.random() > 0.15,
                                    call_outcome=random.choice(OUTCOME), customer_feedback=None, created_at=at,
                                    next_followup_at=l.next_followup_at if k == 0 else None))
                calls += 1

        # ---- 2. pipeline: highest tier first for the oldest leads
        plan = [("DELIVERED", 9), ("RTO_DONE", 5), ("INSURANCE_DONE", 6), ("INVOICED", 5), ("BOOKED", 11)]
        pool = list(leads)
        made, seq, quo_only = [], 0, 0
        for tier, want in plan:
            got = 0
            for l in list(pool):
                if got >= want: break
                if (now - l.enquiry_at).days < NEED[tier]: continue
                pool.remove(l); got += 1; seq += 1
                pba = db.get(AppUser, l.assigned_user_id) if l.assigned_user_id else None
                cre = random.choice(cres) if cres else None
                e = l.enquiry_at
                t_quote = e + timedelta(days=random.randint(0, 1), hours=random.randint(2, 8))
                t_book = t_quote + timedelta(days=random.randint(1, 2), hours=random.randint(0, 5))
                t_inv = t_book + timedelta(hours=random.randint(1, 20))          # NEW FLOW: invoice details are entered with the payment receipt
                t_ins = t_inv + timedelta(days=random.randint(1, 2), hours=3)    # insurance starts only after the invoice details
                t_fin = t_ins + timedelta(hours=random.randint(5, 30))
                t_rto = t_fin + timedelta(days=random.randint(1, 3))
                t_dlv = t_rto + timedelta(days=random.randint(0, 1), hours=4)
                price = price_for(names.get(l.model_id))
                q = Quotation(quotation_no=f"QDEMO-{seq:04d}", lead_id=l.lead_id, customer_id=l.customer_id, branch_id=l.branch_id, created_by_user_id=pba.user_id if pba else None,
                              customer_name=l.customer.full_name, contact_no=l.customer.phone, model_id=l.model_id, color=l.color, on_road_price=price,
                              status=QuotationStatus.ACCEPTED, created_at=t_quote)
                db.add(q); db.flush()
                fin = random.random() < 0.3
                b = Booking(booking_no=f"BKDEMO-{seq:04d}", lead_id=l.lead_id, customer_id=l.customer_id, branch_id=l.branch_id, quotation_id=q.quotation_id,
                            created_by_user_id=pba.user_id if pba else None, created_at=t_book, finance_bank_name=random.choice(BANKS) if fin else None)
                db.add(b); db.flush()
                full = tier in ("DELIVERED", "RTO_DONE")
                parts = [Decimal(5000 if not full else int(price * Decimal("0.1")) // 1000 * 1000)]
                if tier != "BOOKED" or random.random() < .4: parts.append(Decimal(int(price * Decimal("0.35")) // 1000 * 1000))
                if full: parts.append(price - sum(parts))
                for s, amt in enumerate(parts, 1):
                    mode = "FINANCE" if (fin and s == len(parts) and full) else random.choice(["UPI", "CASH", "BANK_TRANSFER", "CARD"])
                    db.add(Payment(booking_id=b.booking_id, lead_id=l.lead_id, receipt_seq=s, payment_date=(t_book + timedelta(days=s - 1)).date(), amount=amt, mode=mode,
                                   reference=f"DEMO{seq:03d}{s}", finance_bank_name=b.finance_bank_name if mode == "FINANCE" else None))
                db.add(OwnerStageApproval(lead_id=l.lead_id, stage="INITIAL", status="APPROVED", customer_processing=True, atw_allowed=random.random() < 0.5, quoted_price=price, discounted_price=price - Decimal(random.choice([0, 0, 2000, 5000])),
                                          requested_at=t_book, decided_by_user_id=owner.user_id if owner else None, decided_at=t_book + timedelta(hours=random.randint(1, 6))))
                hist = [("BOOKED", t_book)]
                stage = S.BOOKED
                if tier != "BOOKED":
                    db.add(InvoiceDetail(lead_id=l.lead_id, invoice_no=f"INVDEMO-{seq:04d}", invoice_date=t_inv.date(), chassis_no=f"MD2DEMO{seq:08d}", engine_no=f"ENGDEMO{seq:07d}",
                                         registration_type="REGULAR"))
                    hist.append(("INVOICED", t_inv)); stage = S.INVOICED
                if tier in ("INSURANCE_DONE", "RTO_DONE", "DELIVERED"):
                    db.add(InsuranceCase(lead_id=l.lead_id, status="COMPLETED", policy_type=random.choice(POLICY), policy_no=f"DEMOPOL{seq:05d}", premium=Decimal(random.randint(9, 16) * 1000),
                                         policy_start=t_ins.date(), policy_expiry=(t_ins + timedelta(days=365 * 5 - 1)).date(), completed_at=t_ins))
                    hist.append(("INSURANCE_DONE", t_ins)); stage = S.INSURANCE_DONE
                    db.add(OwnerStageApproval(lead_id=l.lead_id, stage="FINAL", status="APPROVED", quoted_price=price, discounted_price=price, requested_at=t_ins,
                                              decided_by_user_id=owner.user_id if owner else None, decided_at=t_fin))
                if tier in ("RTO_DONE", "DELIVERED"):
                    db.add(RtoCase(lead_id=l.lead_id, status="REGISTERED", registration_type="REGULAR", registration_no=f"MH05DM{1000 + seq}", registration_date=t_rto.date(),
                                   delivery_date=t_dlv.date(), created_at=t_ins))
                    hist.append(("RTO_DONE", t_rto)); stage = S.RTO_DONE
                if tier == "DELIVERED":
                    hist.append(("DELIVERED", t_dlv)); stage = S.DELIVERED
                    if random.random() < 0.6 and cre:
                        db.add(FinalReview(lead_id=l.lead_id, review_date=(t_dlv + timedelta(days=3)).date(), customer_feedback=random.choice(FEEDBACK),
                                           product_satisfaction=random.choice([4, 5, 5]), customer_experience=random.choice([3, 4, 5]), cre_remarks="Customer happy",
                                           status="COMPLETED", attempts=1, reviewed_by_user_id=cre.user_id, closed_at=t_dlv + timedelta(days=3), created_at=t_dlv + timedelta(days=3)))
                prev = None
                for st, at in hist:
                    db.add(StageHistory(lead_id=l.lead_id, from_stage=prev, to_stage=st, changed_at=at, changed_by_user_id=pba.user_id if pba else None)); prev = st
                l.enquiry_stage = stage
                if not l.first_contact_at: l.first_contact_at = e + timedelta(hours=1.5)
                made.append((l, tier))
        # a few ATW requests on invoiced / delivered bikes
        for k, (l, tier) in enumerate([m for m in made if m[1] in ("INVOICED", "DELIVERED")][:4]):
            db.add(AtwApproval(lead_id=l.lead_id, status=["PENDING", "APPROVED", "PENDING", "APPROVED"][k], model_name=names.get(l.model_id), requested_at=now - timedelta(days=2 + k),
                               decided_at=(now - timedelta(days=1)) if k % 2 else None, decided_by_user_id=owner.user_id if (owner and k % 2) else None))
        # ---- 3. quotations only (customers still deciding)
        for l in pool[:22]:
            seq += 1; quo_only += 1
            pba = db.get(AppUser, l.assigned_user_id) if l.assigned_user_id else None
            db.add(Quotation(quotation_no=f"QDEMO-{seq:04d}", lead_id=l.lead_id, customer_id=l.customer_id, branch_id=l.branch_id, created_by_user_id=pba.user_id if pba else None,
                             customer_name=l.customer.full_name, contact_no=l.customer.phone, model_id=l.model_id, color=l.color, on_road_price=price_for(names.get(l.model_id)),
                             status=QuotationStatus.SHARED, created_at=l.enquiry_at + timedelta(days=1)))
        db.commit()
        by = {}
        for _, t in made: by[t] = by.get(t, 0) + 1
        print(f"Demo pipeline loaded: {calls} follow-up calls, {len(made)} bookings {by}, {quo_only} quotations only.")
        print("Booking numbers start with BKDEMO-. Refresh the app.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()

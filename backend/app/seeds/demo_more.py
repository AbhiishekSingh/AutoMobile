"""MORE DEMO DATA for a TEST / LOCAL database only. Run it AFTER demo_pipeline.py:

  python -m app.seeds.demo_more --yes-this-is-test-data [--allow-existing-bookings]

Adds a second wave that favours THIS month's leads (so the Lead Reports / Dashboard for the current month are full): test rides (completed,
cancelled, upcoming), quotations, bookings, owner approvals (some pending), insurance and RTO (some pending), delivered bikes and CRE
feedback (some due, some call-back-needed). Timelines are squeezed to fit between the enquiry date and now, so even a lead from 5 days ago
can be delivered. Existing rows are never changed; leads that already carry any booking/approval/insurance/RTO row are skipped.
Safe-guards: flag required; refuses if real (non-BKDEMO) bookings exist unless --allow-existing-bookings; refuses to run twice (QDEMO2- numbers).
"""
import random
import re
import sys
from datetime import timedelta
from decimal import Decimal

from app.core.database import SessionLocal, now_ist
from app.db import base as _base  # noqa: F401
from app.modules.final_review.models import FinalReview
from app.modules.handoffs.models import AtwApproval, InsuranceCase, InvoiceDetail, RtoCase
from app.modules.leads.models import BikeModel, EnquiryStage as S, Lead, StageHistory, TestRide, TestRideStatus
from app.modules.owner_flow.models import OwnerStageApproval
from app.modules.payments.models import Booking, Payment
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.users.models import AppUser, Role
from app.seeds.demo_pipeline import BANKS, FEEDBACK, POLICY, price_for

random.seed(77)
# (tier, how many, extra flavour)  - flavour: what is still pending
PLAN = [("DELIVERED", 12, None), ("INVOICED", 7, None), ("RTO_DONE", 5, None), ("RTO_DONE", 4, "RTO_PENDING"),
        ("INSURANCE_DONE", 5, None), ("BOOKED", 6, "INSURANCE_PENDING"), ("BOOKED", 5, "APPROVAL_PENDING"), ("BOOKED", 6, None)]
# gap in hours before each step: quote, book, insurance, final approval, rto, invoice, delivery
GAPS = [(2, 30), (24, 72), (27, 51), (5, 30), (24, 72), (24, 48), (4, 28)]
UPTO = {"BOOKED": 2, "INSURANCE_DONE": 4, "RTO_DONE": 5, "INVOICED": 6, "DELIVERED": 7}


def times(e, now, steps):
    """Cumulative times for the first `steps` steps, squeezed so the last one is before now."""
    g = [random.uniform(*GAPS[i]) for i in range(steps)]
    span = (now - e).total_seconds() / 3600 - 3
    k = min(1.0, max(span, 1) / sum(g))
    out, t = [], 0.0
    for x in g:
        t += x * k; out.append(e + timedelta(hours=t))
    return out


def main():
    if "--yes-this-is-test-data" not in sys.argv:
        print("Refusing to run: add --yes-this-is-test-data")
        return
    db = SessionLocal()
    try:
        real = db.query(Booking).filter(~Booking.booking_no.like("BKDEMO-%")).count()
        if real and "--allow-existing-bookings" not in sys.argv:
            print(f"Refusing to run: {real} real booking(s) exist. On your own LOCAL test database add --allow-existing-bookings.")
            return
        if db.query(Quotation).filter(Quotation.quotation_no.like("QDEMO2-%")).count():
            print("The second demo wave is already loaded. Nothing changed.")
            return
        now = now_ist().replace(tzinfo=None) if now_ist().tzinfo else now_ist()
        cres = db.query(AppUser).filter(AppUser.role == Role.CRE, AppUser.is_active.is_(True)).all()
        owner = db.query(AppUser).filter(AppUser.role == Role.OWNER).first()
        names = {m.id: m.name for m in db.query(BikeModel).all()}
        taken = set()
        for M in (Booking, OwnerStageApproval, InsuranceCase, RtoCase, InvoiceDetail, FinalReview, AtwApproval):
            taken |= {r[0] for r in db.query(M.lead_id).all()}
        mx = 0
        for (no,) in db.query(Booking.booking_no).filter(Booking.booking_no.like("BKDEMO-%")).all():
            m = re.search(r"(\d+)$", no or ""); mx = max(mx, int(m.group(1)) if m else 0)
        seq = mx + 100
        pool = [l for l in db.query(Lead).filter(Lead.enquiry_stage == S.OPEN, Lead.model_id.isnot(None), Lead.enquiry_at < now - timedelta(days=1)).all()
                if l.lead_id not in taken]
        random.shuffle(pool)
        pool.sort(key=lambda l: (l.enquiry_at.year, l.enquiry_at.month) != (now.year, now.month))      # this month's leads first
        if len(pool) < 10:
            print("Not enough open leads left. Import more leads (or the demo Excel) first.")
            return
        made, rides, q_only = [], 0, 0
        for tier, want, flavour in PLAN:
            got = 0
            while got < want and pool:
                l = pool.pop(0); got += 1; seq += 1
                pba = db.get(AppUser, l.assigned_user_id) if l.assigned_user_id else None
                cre = random.choice(cres) if cres else None
                steps = UPTO[tier]
                T = times(l.enquiry_at, now, steps)
                t_quote, t_book = T[0], T[1]
                t_ins = T[2] if steps > 2 else None
                t_fin = T[3] if steps > 3 else None
                t_rto = T[4] if steps > 4 else None
                t_inv = T[5] if steps > 5 else None
                t_dlv = T[6] if steps > 6 else None
                price = price_for(names.get(l.model_id))
                if random.random() < 0.8:        # most buyers took a test ride first
                    db.add(TestRide(lead_id=l.lead_id, model_id=l.model_id, color=l.color, status=TestRideStatus.COMPLETED, completed=True,
                                    scheduled_at=l.enquiry_at + (t_quote - l.enquiry_at) * 0.5, preferred_location=random.choice(["Showroom", "Showroom", "Home Test Ride"]),
                                    slot=random.choice(["10 AM - 12 PM", "12 PM - 2 PM", "4 PM - 6 PM"]), created_at=l.enquiry_at))
                    rides += 1
                q = Quotation(quotation_no=f"QDEMO2-{seq:04d}", lead_id=l.lead_id, customer_id=l.customer_id, branch_id=l.branch_id,
                              created_by_user_id=pba.user_id if pba else None, customer_name=l.customer.full_name, contact_no=l.customer.phone,
                              model_id=l.model_id, color=l.color, on_road_price=price, discounted_price=price - Decimal(random.choice([0, 3000, 5000, 8000])),
                              payment_type=random.choice(["CASH", "EMI"]), down_payment=Decimal(random.choice([30000, 40000, 60000])),
                              acc_helmet=True, acc_parking_cover=random.random() < .6, rsa_one_year=True, engine_warranty_years=random.choice([5, 10]),
                              status=QuotationStatus.ACCEPTED, created_at=t_quote)
                db.add(q); db.flush()
                fin = random.random() < 0.3
                b = Booking(booking_no=f"BKDEMO-{seq:04d}", lead_id=l.lead_id, customer_id=l.customer_id, branch_id=l.branch_id, quotation_id=q.quotation_id,
                            created_by_user_id=pba.user_id if pba else None, created_at=t_book, finance_bank_name=random.choice(BANKS) if fin else None)
                db.add(b); db.flush()
                full = tier in ("INVOICED", "DELIVERED")
                parts = [Decimal(5000 if not full else int(price * Decimal("0.1")) // 1000 * 1000)]
                if tier != "BOOKED" or random.random() < .5: parts.append(Decimal(int(price * Decimal("0.35")) // 1000 * 1000))
                if full: parts.append(price - sum(parts))
                for s, amt in enumerate(parts, 1):
                    mode = "FINANCE" if (fin and s == len(parts) and full) else random.choice(["UPI", "CASH", "BANK_TRANSFER", "CARD"])
                    db.add(Payment(booking_id=b.booking_id, lead_id=l.lead_id, receipt_seq=s, payment_date=min((t_book + timedelta(hours=6 * (s - 1))).date(), now.date()),
                                   amount=amt, mode=mode, reference=f"DEMO2{seq:03d}{s}", finance_bank_name=b.finance_bank_name if mode == "FINANCE" else None))
                pending_appr = flavour == "APPROVAL_PENDING"
                db.add(OwnerStageApproval(lead_id=l.lead_id, stage="INITIAL", status="PENDING" if pending_appr else "APPROVED", quoted_price=price,
                                          discounted_price=q.discounted_price, requested_at=t_book,
                                          decided_by_user_id=None if pending_appr else (owner.user_id if owner else None),
                                          decided_at=None if pending_appr else t_book + timedelta(hours=random.randint(1, 5))))
                hist, stage = [("BOOKED", t_book)], S.BOOKED
                if tier == "BOOKED" and flavour == "INSURANCE_PENDING":
                    db.add(InsuranceCase(lead_id=l.lead_id, status=random.choice(["PENDING", "IN_PROGRESS"]), policy_type=random.choice(POLICY)))
                if t_ins:
                    db.add(InsuranceCase(lead_id=l.lead_id, status="COMPLETED", policy_type=random.choice(POLICY), policy_no=f"DEMOPOL2{seq:05d}", premium=Decimal(random.randint(9, 16) * 1000),
                                         policy_start=t_ins.date(), policy_expiry=(t_ins + timedelta(days=365 * 5 - 1)).date(), completed_at=t_ins))
                    hist.append(("INSURANCE_DONE", t_ins)); stage = S.INSURANCE_DONE
                    db.add(OwnerStageApproval(lead_id=l.lead_id, stage="FINAL", status="APPROVED", quoted_price=price, discounted_price=q.discounted_price, requested_at=t_ins,
                                              decided_by_user_id=owner.user_id if owner else None, decided_at=t_fin))
                if tier == "RTO_DONE" and flavour == "RTO_PENDING":
                    db.add(RtoCase(lead_id=l.lead_id, status=random.choice(["PENDING", "IN_PROCESS"]), registration_type=random.choice(["REGULAR", "CHOICE", "BH_PASSING"]), created_at=t_ins))
                elif t_rto:
                    db.add(RtoCase(lead_id=l.lead_id, status="REGISTERED", registration_type="REGULAR", registration_no=f"MH05DN{2000 + seq}", registration_date=t_rto.date(),
                                   delivery_date=(t_dlv or t_rto + timedelta(days=2)).date(), created_at=t_ins))
                    hist.append(("RTO_DONE", t_rto)); stage = S.RTO_DONE
                if t_inv:
                    db.add(InvoiceDetail(lead_id=l.lead_id, invoice_no=f"INVDEMO2-{seq:04d}", invoice_date=t_inv.date(), chassis_no=f"MD2DEMO2{seq:07d}", engine_no=f"ENGDEMO2{seq:06d}",
                                         registration_type="REGULAR"))
                    hist.append(("INVOICED", t_inv)); stage = S.INVOICED
                if t_dlv:
                    hist.append(("DELIVERED", t_dlv)); stage = S.DELIVERED
                    if cre and random.random() < 0.75:      # the rest stay "review due"
                        st = random.choices(["COMPLETED", "COMPLETED", "COMPLETED", "CALLBACK_NEEDED", "NOT_REACHABLE"], k=1)[0]
                        at = min(t_dlv + timedelta(hours=random.randint(20, 60)), now - timedelta(minutes=30))
                        db.add(FinalReview(lead_id=l.lead_id, review_date=at.date(), customer_feedback=random.choice(FEEDBACK) if st == "COMPLETED" else "Could not take feedback yet",
                                           product_satisfaction=random.choice([3, 4, 5, 5]), customer_experience=random.choice([3, 4, 4, 5]),
                                           cre_remarks={"COMPLETED": "Customer happy", "CALLBACK_NEEDED": "Asked to call again tomorrow", "NOT_REACHABLE": "Phone switched off"}[st],
                                           status=st, attempts=1 if st == "COMPLETED" else 2, reviewed_by_user_id=cre.user_id,
                                           closed_at=at if st == "COMPLETED" else None, created_at=at))
                prev = None
                for st_, at_ in hist:
                    db.add(StageHistory(lead_id=l.lead_id, from_stage=prev, to_stage=st_, changed_at=at_, changed_by_user_id=pba.user_id if pba else None)); prev = st_
                l.enquiry_stage = stage
                if not l.first_contact_at: l.first_contact_at = l.enquiry_at + timedelta(hours=1.5)
                made.append((l, tier))
        # ATW requests: a few pending for the Owner
        inv = [m[0] for m in made if m[1] in ("INVOICED", "DELIVERED")]
        have = {r[0] for r in db.query(AtwApproval.lead_id).all()}
        for k, l in enumerate([x for x in inv if x.lead_id not in have][:5]):
            db.add(AtwApproval(lead_id=l.lead_id, status=["PENDING", "PENDING", "APPROVED", "REJECTED", "PENDING"][k], model_name=names.get(l.model_id), requested_at=now - timedelta(days=1 + k),
                               decided_at=(now - timedelta(hours=5)) if k in (2, 3) else None, decided_by_user_id=owner.user_id if (owner and k in (2, 3)) else None))
        # quotation-only customers + test rides of customers who have not bought (completed / cancelled / upcoming)
        for i, l in enumerate(pool[:34]):
            pba = db.get(AppUser, l.assigned_user_id) if l.assigned_user_id else None
            if i < 20:
                seq += 1; q_only += 1
                db.add(Quotation(quotation_no=f"QDEMO2-{seq:04d}", lead_id=l.lead_id, customer_id=l.customer_id, branch_id=l.branch_id, created_by_user_id=pba.user_id if pba else None,
                                 customer_name=l.customer.full_name, contact_no=l.customer.phone, model_id=l.model_id, color=l.color, on_road_price=price_for(names.get(l.model_id)),
                                 payment_type=random.choice(["CASH", "EMI"]), status=random.choice([QuotationStatus.SHARED, QuotationStatus.SHARED, QuotationStatus.REJECTED]),
                                 created_at=l.enquiry_at + timedelta(hours=random.randint(5, 30))))
            kind = random.choice(["COMPLETED", "COMPLETED", "CANCELLED", "UPCOMING", "UPCOMING"])
            if kind == "UPCOMING":
                at, stt, done = now + timedelta(days=random.randint(1, 6), hours=random.randint(0, 5)), TestRideStatus.BOOKED, False
            else:
                at = min(l.enquiry_at + timedelta(days=random.randint(1, 3)), now - timedelta(hours=3))
                stt, done = (TestRideStatus.COMPLETED, True) if kind == "COMPLETED" else (TestRideStatus.CANCELLED, False)
            db.add(TestRide(lead_id=l.lead_id, model_id=l.model_id, color=l.color, status=stt, completed=done, scheduled_at=at,
                            preferred_location=random.choice(["Showroom", "Home Test Ride", "Office TD"]), slot=random.choice(["10 AM - 12 PM", "12 PM - 2 PM", "4 PM - 6 PM"]), created_at=l.enquiry_at))
            rides += 1
        db.commit()
        by = {}
        for _, t in made: by[t] = by.get(t, 0) + 1
        print(f"Second demo wave loaded: {len(made)} bookings {by}, {q_only} quotations only, {rides} test rides.")
        print("Refresh the app (and set Lead Reports / Dashboard to this month).")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()

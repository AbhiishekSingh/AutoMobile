"""A PBA's request for a bike. Statuses: PENDING -> ALLOCATED (a chassis is held for the customer) / ON_ORDER / REJECTED,
or CANCELLED by the PBA while it is still pending."""
from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base, now_ist

STATUSES = ("PENDING", "ALLOCATED", "ON_ORDER", "REJECTED", "CANCELLED")


class StockRequest(Base):
    __tablename__ = "stock_request"
    id = Column(Integer, primary_key=True)
    requested_by_user_id = Column(Integer, ForeignKey("app_user.user_id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branch.branch_id"), index=True)     # the showroom the bike is wanted at
    lead_id = Column(Integer, ForeignKey("lead.lead_id"), index=True)
    model_name = Column(String, nullable=False)       # as in the stock list (supplier name)
    color = Column(String, nullable=False, default="")
    note = Column(Text)
    status = Column(String, nullable=False, default="PENDING", index=True)
    unit_id = Column(Integer, ForeignKey("stock_unit.id"))        # the chassis held, when ALLOCATED
    decided_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    decided_at = Column(DateTime)
    decision_note = Column(Text)
    created_at = Column(DateTime, default=now_ist, nullable=False, index=True)

    requested_by = relationship("AppUser", foreign_keys=[requested_by_user_id])
    decided_by = relationship("AppUser", foreign_keys=[decided_by_user_id])
    branch = relationship("Branch", foreign_keys=[branch_id])
    lead = relationship("Lead", foreign_keys=[lead_id])
    unit = relationship("StockUnit", foreign_keys=[unit_id])

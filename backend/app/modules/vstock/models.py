"""Vehicle stock, one row per bike (chassis number). Counts per family / model / colour are worked out from these rows.

Location: branch_id NULL = the warehouse, otherwise a showroom (branch). Status: IN_STOCK or SOLD.
Supplier cost is stored but never sent to the screen (the client has not decided who may see it). NDP is the showroom selling price (later)."""
from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base, now_ist

STATUSES = ("IN_STOCK", "SOLD")
EVENTS = ("ADDED", "ALLOCATED", "TRANSFERRED", "SOLD", "EDITED", "REMOVED", "RESTORED")


class StockUnit(Base):
    __tablename__ = "stock_unit"
    id = Column(Integer, primary_key=True)
    chassis_no = Column(String, unique=True, nullable=False, index=True)    # upper case, no spaces
    engine_no = Column(String)
    model_code = Column(String)                  # supplier model code, e.g. 00JG67
    model_name = Column(String, nullable=False)  # as the supplier writes it, e.g. KTM 390 Adventure S
    family = Column(String, nullable=False, index=True)   # DUKE / ADVENTURE / RC / ENDURO / OTHER (worked out from the name)
    color_code = Column(String)
    color = Column(String, nullable=False, default="")
    branch_id = Column(Integer, ForeignKey("branch.branch_id"), index=True)   # NULL = warehouse
    status = Column(String, nullable=False, default="IN_STOCK", index=True)
    supplier = Column(String)                    # who the bike was bought from, e.g. KTM India
    supplier_invoice_no = Column(String)
    supplier_invoice_date = Column(Date)
    received_on = Column(Date)                   # creation date in the supplier report
    cost = Column(Numeric(12, 2))                # buying price from the supplier - shown to Owner / GM / Admin only (Stock page preview)
    ndp = Column(Numeric(12, 2))                 # showroom selling price - to be filled later
    lead_id = Column(Integer, ForeignKey("lead.lead_id"))   # the customer it was sold to (set when the invoice chassis matches)
    sold_at = Column(DateTime)
    note = Column(Text)
    is_active = Column(Boolean, default=True, nullable=False)    # false = removed by the GM (kept for history)
    created_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    created_at = Column(DateTime, default=now_ist, nullable=False)
    updated_at = Column(DateTime, default=now_ist, onupdate=now_ist)

    branch = relationship("Branch", foreign_keys=[branch_id])


class StockUnitEvent(Base):
    """History of every change to a bike: who added it, where it moved, when it was sold."""
    __tablename__ = "stock_unit_event"
    id = Column(Integer, primary_key=True)
    unit_id = Column(Integer, ForeignKey("stock_unit.id"), nullable=False, index=True)
    event = Column(String, nullable=False)
    from_branch_id = Column(Integer, ForeignKey("branch.branch_id"))
    to_branch_id = Column(Integer, ForeignKey("branch.branch_id"))
    note = Column(Text)
    by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    created_at = Column(DateTime, default=now_ist, nullable=False, index=True)

    unit = relationship("StockUnit")
    by_user = relationship("AppUser", foreign_keys=[by_user_id])

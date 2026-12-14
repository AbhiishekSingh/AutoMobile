"""Price master: one row per price VERSION of a model (and optionally a colour).

A price is never edited. A new price is a new row with its own "effective from" date, so old
quotations / bookings keep the price they were made at and the history shows who changed what.
color = '' means the price applies to every colour of that model; a colour row beats the model row."""
from sqlalchemy import Boolean, Column, Date, DateTime, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base, now_ist


class PriceMaster(Base):
    __tablename__ = "price_master"
    id = Column(Integer, primary_key=True)
    model_id = Column(Integer, ForeignKey("bike_model.id"), nullable=False, index=True)
    color = Column(String, nullable=False, default="")
    ex_showroom = Column(Numeric(12, 2), nullable=False, default=0)
    rto = Column(Numeric(12, 2), nullable=False, default=0)
    insurance = Column(Numeric(12, 2), nullable=False, default=0)
    other_charges = Column(Numeric(12, 2), nullable=False, default=0)    # handling, HSRP, etc.
    on_road = Column(Numeric(12, 2), nullable=False, default=0)          # sum of the four above
    effective_from = Column(Date, nullable=False, index=True)
    note = Column(Text)
    is_active = Column(Boolean, nullable=False, default=True)            # false = removed by mistake (kept for history)
    created_by_user_id = Column(Integer, ForeignKey("app_user.user_id"))
    created_at = Column(DateTime, default=now_ist, nullable=False)

    model = relationship("BikeModel")
    created_by = relationship("AppUser", foreign_keys=[created_by_user_id])

from datetime import date
from io import BytesIO
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.modules.lead_reports import service as svc
from app.modules.users.models import AppUser

router = APIRouter(prefix="/lead-reports", tags=["lead-reports"], dependencies=[Depends(require_roles("OWNER", "ADMIN", "GM", "CRE"))])


def _data(db, user: AppUser, date_from, date_to, branch_id, pba_id, cre_id, model_id):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(400, "From date is after the To date")
    only = None
    if user.role.value == "CRE":          # a CRE sees the leads of the branches they cover
        only = list(user.branch_ids)
    return svc.build(db, date_from, date_to, branch_id, pba_id, cre_id, model_id, only)


@router.get("")
def landing(date_from: Optional[date] = None, date_to: Optional[date] = None, branch_id: Optional[int] = None, pba_id: Optional[int] = None,
            cre_id: Optional[int] = None, model_id: Optional[int] = None, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    return svc.landing(_data(db, user, date_from, date_to, branch_id, pba_id, cre_id, model_id))


@router.get("/section/{group}")
def section(group: int, view: str = "pba_cre", date_from: Optional[date] = None, date_to: Optional[date] = None, branch_id: Optional[int] = None,
            pba_id: Optional[int] = None, cre_id: Optional[int] = None, model_id: Optional[int] = None,
            user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    if group not in {g["id"] for g in svc.GROUPS}:
        raise HTTPException(404, "Unknown section")
    return svc.section(_data(db, user, date_from, date_to, branch_id, pba_id, cre_id, model_id), group, view)


@router.get("/leads")
def leads(card: str, row: Optional[str] = None, date_from: Optional[date] = None, date_to: Optional[date] = None, branch_id: Optional[int] = None,
          pba_id: Optional[int] = None, cre_id: Optional[int] = None, model_id: Optional[int] = None,
          user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    r = svc.leads(_data(db, user, date_from, date_to, branch_id, pba_id, cre_id, model_id), card, row)
    if r is None:
        raise HTTPException(404, "Unknown card")
    return r


@router.get("/lead/{lead_id}")
def lead(lead_id: int, user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    r = svc.timeline(db, lead_id)
    if r is None:
        raise HTTPException(404, "Lead not found")
    return r


@router.get("/export")
def export(group: int = 0, view: str = "pba_cre", date_from: Optional[date] = None, date_to: Optional[date] = None, branch_id: Optional[int] = None,
           pba_id: Optional[int] = None, cre_id: Optional[int] = None, model_id: Optional[int] = None,
           user: AppUser = Depends(get_current_user), db: Session = Depends(get_db)):
    from openpyxl import Workbook
    from openpyxl.styles import Font
    data = _data(db, user, date_from, date_to, branch_id, pba_id, cre_id, model_id)
    wb = Workbook(); first = True
    for g in svc.GROUPS:
        if group and g["id"] != group: continue
        s = svc.section(data, g["id"], view)
        ws = wb.active if first else wb.create_sheet(); first = False
        ws.title = g["title"].replace("&", "and")[:31]
        ws.append(["Name", "CRE"] + [c["label"] for c in s["columns"]])
        for c in ws[1]: c.font = Font(bold=True)
        for r in s["rows"]: ws.append([r["name"], r["cre"] or ""] + [r["cells"][c["key"]] for c in s["columns"]])
        ws.append(["All", ""] + [s["totals"][c["key"]] for c in s["columns"]])
        for col in ws.columns: ws.column_dimensions[col[0].column_letter].width = min(max(len(str(c.value or "")) for c in col) + 2, 36)
    buf = BytesIO(); wb.save(buf); buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="lead-reports-{data["from"]}-{data["to"]}.xlsx"'})

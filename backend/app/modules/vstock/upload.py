"""Read the supplier's 'Vehicle Stock Position' Excel (or any sheet with the same column names) and turn it into bikes.

The sheet is grouped by dealer location with a heading row (e.g. 'S.K.KTM BHIWANDI'); every bike row has a chassis number.
All bikes go to the WAREHOUSE (the GM allocates them to showrooms afterwards). Locations in SKIP_LOCATIONS are left out for now
(KTM Vashi - the client will confirm). A chassis already in the system is skipped, so the same file can be uploaded again."""
import csv
import io
import re
from datetime import date, datetime

from fastapi import HTTPException
from openpyxl import load_workbook

from app.modules.vstock import service as svc
from app.modules.vstock.models import StockUnit

SKIP_LOCATIONS = ("VASHI",)
MAX_ROWS = 3000
ALIASES = {
    "chassis no": "chassis_no", "chassis": "chassis_no", "chassis number": "chassis_no", "chasis no": "chassis_no", "vin": "chassis_no",
    "engine no": "engine_no", "engine": "engine_no", "engine number": "engine_no",
    "model": "model_code", "model code": "model_code",
    "model name": "model_name", "vehicle": "model_name", "variant": "model_name",
    "color code": "color_code", "colour code": "color_code",
    "color": "color", "colour": "color",
    "creation date": "received_on", "received on": "received_on", "received date": "received_on",
    "supplier invoice date": "supplier_invoice_date", "invoice date": "supplier_invoice_date",
    "supplier invoice no": "supplier_invoice_no", "invoice no": "supplier_invoice_no", "invoice number": "supplier_invoice_no",
    "cost": "cost",
    "supplier": "supplier", "supplier name": "supplier", "vendor": "supplier",
}


def _d(v):
    if isinstance(v, datetime): return v.date()
    if isinstance(v, date): return v
    s = str(v or "").strip()
    for f in ("%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y", "%d.%m.%Y"):
        try: return datetime.strptime(s, f).date()
        except ValueError: pass
    return None


def _first_date(cells):
    """The supplier sheet puts the creation date a few columns right of its header, so fall back to the first date left of the chassis."""
    for c in cells:
        if isinstance(c, (datetime, date)): return _d(c)
    return None


def _num(v):
    try: return float(str(v).replace(",", "")) if v not in (None, "") else None
    except ValueError: return None


def _rows(filename: str, content: bytes):
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(400, "File is too large (max 8 MB)")
    name = (filename or "").lower()
    if name.endswith(".csv"):
        text = content.decode("utf-8-sig", errors="replace")
        return [tuple(r) for r in csv.reader(io.StringIO(text))]
    if name.endswith(".xlsx"):
        try:
            wb = load_workbook(io.BytesIO(content), data_only=True, read_only=True)
        except Exception:
            raise HTTPException(400, "Could not open the Excel file")
        return [tuple(r) for r in wb.active.iter_rows(values_only=True)]
    raise HTTPException(400, "Upload an Excel (.xlsx) or CSV file")


def parse(db, filename: str, content: bytes):
    rows = _rows(filename, content)
    hdr = next((i for i, r in enumerate(rows[:30]) if any(re.sub(r"\s+", " ", str(c or "")).strip().lower() in ("chassis no", "chassis", "chassis number", "chasis no", "vin") for c in r)), None)
    if hdr is None:
        raise HTTPException(400, "Could not find a 'Chassis No' column in the first rows of the file")
    cols = {}
    for j, c in enumerate(rows[hdr]):
        k = ALIASES.get(re.sub(r"\s+", " ", str(c or "")).strip().lower())
        if k and k not in cols: cols[k] = j
    for need in ("chassis_no", "model_name"):
        if need not in cols:
            raise HTTPException(400, "The file needs a 'Chassis No' and a 'Model Name' column")
    existing = {u.chassis_no: u for u in db.query(StockUnit).all()}
    seen, results, loc = set(), [], ""
    for i, r in enumerate(rows[hdr + 1:], start=hdr + 2):
        if i - hdr > MAX_ROWS: raise HTTPException(400, f"Too many rows (max {MAX_ROWS})")
        g = lambda k: (r[cols[k]] if k in cols and cols[k] < len(r) else None)
        ch_raw = g("chassis_no")
        if not str(ch_raw or "").strip():
            first = next((str(c).strip() for c in r if c not in (None, "")), "")
            if first and not re.fullmatch(r"[\d.]+", first) and first.upper() != "KTM":   # a location heading row; totals and brand rows are ignored
                loc = first
            continue
        res = {"line": i, "chassis": str(ch_raw).strip().upper(), "model": svc.clean(g("model_name")), "color": svc.clean(g("color")), "location": loc}
        if any(s in loc.upper() for s in SKIP_LOCATIONS):
            res.update(status="skipped", message=f"Skipped ({loc} - to be confirmed)"); results.append(res); continue
        try:
            ch = svc.norm_chassis(ch_raw)
        except HTTPException as e:
            res.update(status="error", message=e.detail); results.append(res); continue
        res["chassis"] = ch
        if not res["model"]:
            res.update(status="error", message="Model name is missing"); results.append(res); continue
        if ch in seen:
            res.update(status="duplicate", message="Repeated in this file"); results.append(res); continue
        seen.add(ch)
        old = existing.get(ch)
        if old:
            res.update(status="duplicate", message="Already in the system" + (" (sold)" if old.status == "SOLD" else f" ({svc.place_name(db, old.branch_id)})")); results.append(res); continue
        res.update(status="new", message="", data={"chassis_no": ch, "engine_no": svc.clean(g("engine_no")), "model_code": svc.clean(g("model_code")), "model_name": res["model"],
                                                    "color_code": svc.clean(g("color_code")), "color": res["color"], "branch_id": None,
                                                    "supplier": str(g("supplier") or "").strip() or None, "supplier_invoice_no": str(g("supplier_invoice_no") or "").strip() or None,
                                                    "supplier_invoice_date": _d(g("supplier_invoice_date")), "received_on": _d(g("received_on")) or _first_date(r[:cols["chassis_no"]]), "cost": _num(g("cost"))})
        results.append(res)
    return results


def run(db, user, filename, content, apply):
    results = parse(db, filename, content)
    cnt = {k: sum(1 for r in results if r["status"] == k) for k in ("new", "duplicate", "skipped", "error")}
    by = {}
    for r in results:
        if r["status"] == "new":
            k = (svc.family_of(r["model"]), r["model"], r["color"]); by[k] = by.get(k, 0) + 1
    applied = False
    if apply:
        if cnt["error"]:
            raise HTTPException(400, "The file has problems - nothing was saved")
        for r in results:
            if r["status"] == "new":
                svc.create_unit(db, user, {**r["data"], "note": "Excel upload"})
        db.commit(); applied = True
    out_rows = [{k: v for k, v in r.items() if k != "data"} for r in results]
    return {"rows": len(results), "counts": cnt, "applied": applied, "errors": cnt["error"], "results": out_rows,
            "by_model": [{"family": svc.FAMILY_LABEL.get(f, f), "model": m, "color": c, "count": n} for (f, m, c), n in sorted(by.items(), key=lambda x: (-x[1], x[0]))]}

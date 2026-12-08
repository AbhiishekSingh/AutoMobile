"""Excel and PDF writers for the GM reports (same sections as the screen)."""
import io
import re
from datetime import datetime

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill


def _cell(v):
    return "" if v is None else v


def to_xlsx(data, sections):
    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    ws.append([f'{data["title"]} - {data["from"]} to {data["to"]}'])
    ws["A1"].font = Font(bold=True, size=13)
    ws.append([f'Generated {datetime.now():%d-%m-%Y %H:%M}'])
    ws.append([])
    ws.append(["Heading", "Rows"])
    for c in ws[4]:
        c.font = Font(bold=True)
    for s in sections:
        ws.append([s["title"], s["count"]])
    ws.column_dimensions["A"].width = 46
    used = {"Summary"}
    for s in sections:
        t = re.sub(r"[\[\]\*\?/\\:]", "-", s["title"])[:31]
        n, i = t, 2
        while n in used:
            n = f"{t[:28]}-{i}"; i += 1
        used.add(n)
        w = wb.create_sheet(n)
        w.append([s["title"]])
        w["A1"].font = Font(bold=True, size=12)
        w.append([s["note"] or ""])
        w.append([c["label"] for c in s["columns"]])
        for c in w[3]:
            c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="0F2A5C")
        for r in s["rows"]:
            w.append([_cell(r.get(c["key"])) for c in s["columns"]])
        if s["rows"] and str(s["rows"][-1].get("name")) == "TOTAL":
            for c in w[w.max_row]:
                c.font = Font(bold=True)
        for col in w.columns:
            w.column_dimensions[col[0].column_letter].width = min(max(len(str(x.value or "")) for x in col[2:]) + 2 if len(col) > 2 else 12, 45)
        w.freeze_panes = "A4"
    buf = io.BytesIO(); wb.save(buf); buf.seek(0)
    return buf


def to_pdf(data, sections):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=10 * mm, rightMargin=10 * mm, topMargin=10 * mm, bottomMargin=10 * mm,
                            title=data["title"])
    st = getSampleStyleSheet()
    cell = ParagraphStyle("c", parent=st["Normal"], fontSize=7, leading=8.5)
    head = ParagraphStyle("h", parent=cell, textColor=colors.white, fontName="Helvetica-Bold")
    story = [Paragraph(f'S.K. Automobiles - {data["title"]}', st["Title"]),
             Paragraph(f'Period {data["from"]} to {data["to"]} - generated {datetime.now():%d-%m-%Y %H:%M}', st["Normal"]), Spacer(1, 6)]
    esc = lambda v: str("" if v is None else v).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    width = landscape(A4)[0] - 20 * mm
    for i, s in enumerate(sections):
        story.append(Paragraph(f'{s["title"]} ({s["count"]})', st["Heading3"]))
        if s["note"]:
            story.append(Paragraph(esc(s["note"]), cell))
        if not s["rows"]:
            story += [Paragraph("No records.", cell), Spacer(1, 8)]; continue
        cols = s["columns"]
        rows = [[Paragraph(esc(c["label"]), head) for c in cols]] + [[Paragraph(esc(r.get(c["key"])), cell) for c in cols] for r in s["rows"]]
        t = Table(rows, colWidths=[width / len(cols)] * len(cols), repeatRows=1)
        sty = [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f2a5c")), ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cbd5e1")),
               ("VALIGN", (0, 0), (-1, -1), "TOP"), ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f6fa")])]
        if str(s["rows"][-1].get("name")) == "TOTAL":
            sty.append(("BACKGROUND", (0, len(rows) - 1), (-1, len(rows) - 1), colors.HexColor("#e5e7eb")))
        t.setStyle(TableStyle(sty))
        story += [t, Spacer(1, 10)]
    doc.build(story)
    buf.seek(0)
    return buf

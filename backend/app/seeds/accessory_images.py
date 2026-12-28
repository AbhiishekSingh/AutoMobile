"""Attach the KTM accessory pictures (and fill missing prices) on the accessories you ALREADY have.

    python -m app.seeds.accessory_images            # DRY RUN: only shows what it would do, changes nothing
    python -m app.seeds.accessory_images --apply    # does it
    python -m app.seeds.accessory_images --apply --create   # also ADDS the products that were not found

It matches by type + name (so "KTM Mesh" matches the "KTM Mesh Jacket" picture). It never deletes anything, never
changes a price that is already set (a different price is only reported), and never touches customers, leads or bikes.
Whatever it cannot match is listed - attach those pictures by hand: Stock > Accessories > click the picture.
"""
import os
import re
import shutil
import sys
import uuid

from app.core.config import settings
from app.db import base as _all_models  # noqa: F401  (registers every table so the relationships resolve)
from app.core.database import SessionLocal, engine
from app.modules.stock.models import StockItem, StockProductImage

HERE = os.path.join(os.path.dirname(__file__), "accessory_images")
# kind, helmet type, name on the picture, price on the picture (Rs), picture file, matching key
PRODUCTS = [
    ("GLOVES", "", "Tourrain Glove", 4490, "tourrain-glove.jpg", "tourrain"),
    ("GLOVES", "", "Mesh Glove", 2300, "mesh-glove.jpg", "mesh"),
    ("GLOVES", "", "ADV Glove", 4700, "adv-glove.jpg", "adv"),
    ("HELMET", "KTM Branding", "KTM ADV Helmet", 7990, "ktm-adv-helmet.jpg", "adv"),
    ("HELMET", "KTM Branding", "Street 2.0 Helmet", 4550, "street-2-helmet.jpg", "street20"),
    ("HELMET", "KTM Branding", "Street 1.0 Helmet", 4080, "street-1-helmet.jpg", "street10"),
    ("JACKET", "", "KTM Mesh Jacket", 6740, "ktm-mesh-jacket.jpg", "mesh"),
    ("JACKET", "", "Street Evo Jacket", 17130, "street-evo-jacket.jpg", "streetevo"),
    ("JACKET", "", "ADV S Jacket", 19800, "adv-s-jacket.jpg", "advs"),
]


def norm(name: str) -> str:
    """'KTM Mesh Jacket' -> 'mesh', 'Street 2.0 Helmet' -> 'street20' (drops ktm / the type word / spaces / punctuation)."""
    w = [x for x in re.findall(r"[a-z0-9.]+", (name or "").lower()) if x not in ("ktm", "helmet", "jacket", "glove", "gloves")]
    return re.sub(r"[^a-z0-9]", "", "".join(w))


def run(apply=False, create=False):
    StockProductImage.__table__.create(engine, checkfirst=True)
    root = os.path.join(os.path.abspath(settings.UPLOAD_DIR), "accessories")
    db = SessionLocal()
    try:
        existing = db.query(StockItem).filter(StockItem.is_active == True).all()  # noqa: E712
        products = {}                                   # (kind, sub_type, name) -> rows
        for r in existing:
            products.setdefault((r.kind, r.sub_type or "", r.name), []).append(r)
        used, report = set(), []
        for kind, sub, pname, price, fname, key in PRODUCTS:
            hit = next((pk for pk in products if pk[0] == kind and pk not in used and norm(pk[2]) == key), None)
            if not hit:
                if create:
                    if apply:
                        db.add(StockItem(kind=kind, name=pname, variant="", color="", sub_type=sub, price=price)); db.flush()
                        hit = (kind, sub, pname); products[hit] = []
                    report.append(f"  ADD     {kind:7} {pname} (₹{price:,}) - new product")
                else:
                    report.append(f"  NOT FOUND {kind:7} '{pname}' - no existing {kind.lower()} with a matching name; attach its picture by hand (or use --create)")
                    continue
                if not hit: continue
            used.add(hit)
            rows = products.get(hit, [])
            have = [r.price for r in rows if r.price is not None]
            msg = f"  MATCH   {kind:7} '{hit[2]}'  <-  picture '{pname}'"
            if not have:
                msg += f"; price empty -> ₹{price:,}"
                if apply:
                    for r in rows: r.price = price
            elif have[0] != price:
                msg += f"; price kept ₹{have[0]:,} (picture says ₹{price:,} - change it by hand if needed)"
            if db.query(StockProductImage).filter_by(kind=hit[0], sub_type=hit[1], name=hit[2]).first():
                msg += "; already has a picture - left as is"
            else:
                msg += "; picture attached" if apply else "; picture would be attached"
                if apply:
                    os.makedirs(root, exist_ok=True)
                    rel = os.path.join("accessories", f"{uuid.uuid4().hex}.jpg")
                    shutil.copyfile(os.path.join(HERE, fname), os.path.join(os.path.abspath(settings.UPLOAD_DIR), rel))
                    db.add(StockProductImage(kind=hit[0], sub_type=hit[1], name=hit[2], stored_path=rel, content_type="image/jpeg"))
            report.append(msg)
        if apply: db.commit()
        print(("APPLIED" if apply else "DRY RUN - nothing was changed") + "\n" + "\n".join(report))
        if not apply: print("\nRun again with --apply to do this.")
    finally:
        db.close()


if __name__ == "__main__":
    run(apply="--apply" in sys.argv, create="--create" in sys.argv)

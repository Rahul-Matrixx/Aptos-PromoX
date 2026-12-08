"""Idempotent catalog seed utility for Aptos PromoX (categories and products in integer paise)."""
import argparse
from uuid import uuid4

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.db import Base, SessionLocal, engine
from app.models import Category, Product

SAMPLE_CATEGORIES = [
    {
        "name": "Clothing",
        "slug": "clothing",
        "description": "Everyday apparel, outerwear, and seasonal wardrobe essentials.",
    },
    {
        "name": "Footwear",
        "slug": "footwear",
        "description": "Performance sneakers, casual trainers, and leather footwear.",
    },
    {
        "name": "Accessories",
        "slug": "accessories",
        "description": "Caps, belts, backpacks, and everyday carry essentials.",
    },
    {
        "name": "Electronics",
        "slug": "electronics",
        "description": "Audio gear, mechanical keyboards, and smart workspace hardware.",
    },
    {
        "name": "Home & Living",
        "slug": "home-living",
        "description": "Minimalist deskware, ceramics, and home lifestyle goods.",
    },
]

SAMPLE_PRODUCTS = [
    {
        "sku": "shirt-classic-oxford",
        "name": "Classic Oxford Cotton Shirt",
        "description": "Tailored 100% combed cotton shirt designed for all-day comfort.",
        "category_slug": "clothing",
        "price_minor": 149900,
        "stock_quantity": 45,
        "image_url": "https://placehold.co/600x480/f1f5f9/0f172a?text=Oxford+Shirt",
        "active": True,
    },
    {
        "sku": "jacket-indigo-denim",
        "name": "Indigo Selvedge Denim Jacket",
        "description": "Structured heavyweight denim jacket with brushed metal hardware.",
        "category_slug": "clothing",
        "price_minor": 349900,
        "stock_quantity": 24,
        "image_url": "https://placehold.co/600x480/e2e8f0/0f172a?text=Denim+Jacket",
        "active": True,
    },
    {
        "sku": "tee-essential-crew",
        "name": "Essential Heavyweight Crew Tee",
        "description": "240 GSM organic cotton crew neck t-shirt with relaxed fit.",
        "category_slug": "clothing",
        "price_minor": 79900,
        "stock_quantity": 90,
        "image_url": "https://placehold.co/600x480/f8fafc/0f172a?text=Crew+Tee",
        "active": True,
    },
    {
        "sku": "shoe-aero-runner",
        "name": "AeroStride Knit Running Shoes",
        "description": "Breathable engineered mesh runner with responsive EVA cushioning.",
        "category_slug": "footwear",
        "price_minor": 499900,
        "stock_quantity": 30,
        "image_url": "https://placehold.co/600x480/ecfeff/0f172a?text=AeroStride+Shoes",
        "active": True,
    },
    {
        "sku": "shoe-court-leather",
        "name": "Minimal Court Leather Sneakers",
        "description": "Low-top full-grain leather sneakers with stitched cupsole.",
        "category_slug": "footwear",
        "price_minor": 399900,
        "stock_quantity": 18,
        "image_url": "https://placehold.co/600x480/f1f5f9/0f172a?text=Court+Sneakers",
        "active": True,
    },
    {
        "sku": "cap-canvas-heritage",
        "name": "Heritage Twill Canvas Cap",
        "description": "Six-panel washed cotton twill cap with brass buckle strap.",
        "category_slug": "accessories",
        "price_minor": 79900,
        "stock_quantity": 65,
        "image_url": "https://placehold.co/600x480/fef3c7/0f172a?text=Canvas+Cap",
        "active": True,
    },
    {
        "sku": "bag-commuter-pack",
        "name": "Urban 20L Commuter Backpack",
        "description": "Water-resistant ballistic nylon backpack with 16-inch laptop sleeve.",
        "category_slug": "accessories",
        "price_minor": 279900,
        "stock_quantity": 28,
        "image_url": "https://placehold.co/600x480/e0e7ff/0f172a?text=Commuter+Pack",
        "active": True,
    },
    {
        "sku": "audio-anc-earbuds",
        "name": "Pulse ANC Wireless Earbuds",
        "description": "Active noise-cancelling earbuds with 32-hour USB-C charging case.",
        "category_slug": "electronics",
        "price_minor": 299900,
        "stock_quantity": 40,
        "image_url": "https://placehold.co/600x480/dbeafe/0f172a?text=ANC+Earbuds",
        "active": True,
    },
    {
        "sku": "kbd-tactile-75",
        "name": "Aptos 75% Mechanical Keyboard",
        "description": "Hot-swappable aluminum mechanical keyboard with tactile switches.",
        "category_slug": "electronics",
        "price_minor": 549900,
        "stock_quantity": 15,
        "image_url": "https://placehold.co/600x480/e2e8f0/0f172a?text=Mechanical+Keyboard",
        "active": True,
    },
    {
        "sku": "home-ceramic-mugs",
        "name": "Matte Stoneware Mug Set (2-Pack)",
        "description": "Kiln-fired 320ml ceramic coffee mugs in matte slate glaze.",
        "category_slug": "home-living",
        "price_minor": 89900,
        "stock_quantity": 55,
        "image_url": "https://placehold.co/600x480/f3f4f6/0f172a?text=Ceramic+Mugs",
        "active": True,
    },
]


def seed_catalog(db: Session) -> dict[str, int]:
    """Insert sample categories and products if not already present."""
    categories_created = 0
    products_created = 0
    slug_map: dict[str, Category] = {}

    for entry in SAMPLE_CATEGORIES:
        existing = db.scalar(select(Category).where(Category.slug == entry["slug"]))
        if existing is None:
            existing = Category(id="CAT-" + uuid4().hex, **entry)
            db.add(existing)
            categories_created += 1
        slug_map[entry["slug"]] = existing
    db.flush()

    for item in SAMPLE_PRODUCTS:
        existing = db.scalar(select(Product).where(Product.sku == item["sku"]))
        if existing is None:
            category = slug_map[item["category_slug"]]
            db.add(
                Product(
                    id="P-" + uuid4().hex,
                    sku=item["sku"],
                    name=item["name"],
                    description=item["description"],
                    category_id=category.id,
                    price_minor=item["price_minor"],
                    stock_quantity=item["stock_quantity"],
                    image_url=item["image_url"],
                    active=item["active"],
                )
            )
            products_created += 1

    db.commit()
    return {"categories_created": categories_created, "products_created": products_created}


def seed_catalog_if_empty(db: Session) -> dict[str, int]:
    """Seed sample categories and products only when both tables are empty."""
    bind = db.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(71342028)"))
    has_category = db.scalar(select(Category.id).limit(1))
    has_product = db.scalar(select(Product.id).limit(1))
    if has_category is not None or has_product is not None:
        return {"categories_created": 0, "products_created": 0}
    return seed_catalog(db)


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed Aptos PromoX sample catalog.")
    parser.add_argument(
        "--if-empty",
        action="store_true",
        help="Seed only when both categories and products tables are empty.",
    )
    args = parser.parse_args()

    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        summary = seed_catalog_if_empty(session) if args.if_empty else seed_catalog(session)
    print(f"Seed complete: {summary}")


if __name__ == "__main__":
    main()

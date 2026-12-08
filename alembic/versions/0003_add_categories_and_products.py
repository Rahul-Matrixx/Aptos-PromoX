"""add categories and products tables"""
from alembic import op
import sqlalchemy as sa

revision = "0003_add_categories_and_products"
down_revision = "0002_add_users"
branch_labels = None
depends_on = None


def _ensure_index(inspector: sa.Inspector, table: str, name: str, columns: list[str], unique: bool = False) -> None:
    existing = inspector.get_indexes(table)
    index_names = {idx["name"] for idx in existing}
    has_equivalent_unique = unique and any(
        idx.get("unique") and idx.get("column_names") == columns for idx in existing
    )
    if name not in index_names and not has_equivalent_unique:
        op.create_index(name, table, columns, unique=unique)


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("categories"):
        op.create_table(
            "categories",
            sa.Column("id", sa.String(length=40), nullable=False),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("slug", sa.String(length=120), nullable=False),
            sa.Column("description", sa.Text(), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("name"),
        )
        inspector = sa.inspect(bind)
    _ensure_index(inspector, "categories", "ix_categories_slug", ["slug"], unique=True)

    if not inspector.has_table("products"):
        op.create_table(
            "products",
            sa.Column("id", sa.String(length=40), nullable=False),
            sa.Column("sku", sa.String(length=80), nullable=False),
            sa.Column("name", sa.String(length=200), nullable=False),
            sa.Column("description", sa.Text(), nullable=False, server_default=""),
            sa.Column("category_id", sa.String(length=40), nullable=False),
            sa.Column("price_minor", sa.Integer(), nullable=False),
            sa.Column("stock_quantity", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("image_url", sa.String(length=500), nullable=True),
            sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["category_id"], ["categories.id"], ondelete="RESTRICT"),
            sa.PrimaryKeyConstraint("id"),
        )
        inspector = sa.inspect(bind)
    _ensure_index(inspector, "products", "ix_products_sku", ["sku"], unique=True)
    _ensure_index(inspector, "products", "ix_products_category_id", ["category_id"], unique=False)
    _ensure_index(inspector, "products", "ix_products_active", ["active"], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if inspector.has_table("products"):
        index_names = {idx["name"] for idx in inspector.get_indexes("products")}
        for idx_name in ("ix_products_active", "ix_products_category_id", "ix_products_sku"):
            if idx_name in index_names:
                op.drop_index(idx_name, table_name="products")
        op.drop_table("products")

    if inspector.has_table("categories"):
        index_names = {idx["name"] for idx in inspector.get_indexes("categories")}
        if "ix_categories_slug" in index_names:
            op.drop_index("ix_categories_slug", table_name="categories")
        op.drop_table("categories")

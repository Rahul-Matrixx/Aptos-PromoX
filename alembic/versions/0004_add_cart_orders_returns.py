"""add cart_items, orders, order_items, and order_returns tables"""
from alembic import op
import sqlalchemy as sa

revision = "0004_add_cart_orders_returns"
down_revision = "0003_add_categories_and_products"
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

    if not inspector.has_table("cart_items"):
        op.create_table(
            "cart_items",
            sa.Column("id", sa.String(length=40), nullable=False),
            sa.Column("user_id", sa.String(length=40), nullable=False),
            sa.Column("product_id", sa.String(length=40), nullable=False),
            sa.Column("quantity", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("user_id", "product_id", name="uq_cart_user_product"),
        )
        inspector = sa.inspect(bind)
    _ensure_index(inspector, "cart_items", "ix_cart_items_user_id", ["user_id"], unique=False)
    _ensure_index(inspector, "cart_items", "ix_cart_items_product_id", ["product_id"], unique=False)

    if not inspector.has_table("orders"):
        op.create_table(
            "orders",
            sa.Column("id", sa.String(length=40), nullable=False),
            sa.Column("order_number", sa.String(length=40), nullable=False),
            sa.Column("user_id", sa.String(length=40), nullable=False),
            sa.Column("quote_id", sa.String(length=40), nullable=False),
            sa.Column("rule_version", sa.Integer(), nullable=False),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="confirmed"),
            sa.Column("original_total_minor", sa.Integer(), nullable=False),
            sa.Column("total_discount_minor", sa.Integer(), nullable=False),
            sa.Column("final_total_minor", sa.Integer(), nullable=False),
            sa.Column("refunded_total_minor", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("applied_promotions", sa.JSON(), nullable=False),
            sa.Column("rejected_promotions", sa.JSON(), nullable=False),
            sa.Column("shipping_address", sa.JSON(), nullable=False),
            sa.Column("notes", sa.Text(), nullable=False, server_default=""),
            sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["quote_id"], ["quotes.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("quote_id"),
        )
        inspector = sa.inspect(bind)
    _ensure_index(inspector, "orders", "ix_orders_order_number", ["order_number"], unique=True)
    _ensure_index(inspector, "orders", "ix_orders_user_id", ["user_id"], unique=False)
    _ensure_index(inspector, "orders", "ix_orders_status", ["status"], unique=False)

    if not inspector.has_table("order_items"):
        op.create_table(
            "order_items",
            sa.Column("id", sa.String(length=40), nullable=False),
            sa.Column("order_id", sa.String(length=40), nullable=False),
            sa.Column("product_id", sa.String(length=40), nullable=False),
            sa.Column("line_number", sa.Integer(), nullable=False),
            sa.Column("sku", sa.String(length=80), nullable=False),
            sa.Column("product_name", sa.String(length=200), nullable=False),
            sa.Column("category_slug", sa.String(length=120), nullable=False),
            sa.Column("quantity", sa.Integer(), nullable=False),
            sa.Column("returned_quantity", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("unit_price_minor", sa.Integer(), nullable=False),
            sa.Column("original_minor", sa.Integer(), nullable=False),
            sa.Column("discount_minor", sa.Integer(), nullable=False),
            sa.Column("final_minor", sa.Integer(), nullable=False),
            sa.Column("unit_allocations", sa.JSON(), nullable=False),
            sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="RESTRICT"),
            sa.PrimaryKeyConstraint("id"),
        )
        inspector = sa.inspect(bind)
    _ensure_index(inspector, "order_items", "ix_order_items_order_id", ["order_id"], unique=False)

    if not inspector.has_table("order_returns"):
        op.create_table(
            "order_returns",
            sa.Column("id", sa.String(length=40), nullable=False),
            sa.Column("order_id", sa.String(length=40), nullable=False),
            sa.Column("user_id", sa.String(length=40), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False, server_default=""),
            sa.Column("items", sa.JSON(), nullable=False),
            sa.Column("refund_minor", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT"),
            sa.PrimaryKeyConstraint("id"),
        )
        inspector = sa.inspect(bind)
    _ensure_index(inspector, "order_returns", "ix_order_returns_order_id", ["order_id"], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    for table, indexes in (
        ("order_returns", ("ix_order_returns_order_id",)),
        ("order_items", ("ix_order_items_order_id",)),
        ("orders", ("ix_orders_status", "ix_orders_user_id", "ix_orders_order_number")),
        ("cart_items", ("ix_cart_items_product_id", "ix_cart_items_user_id")),
    ):
        if inspector.has_table(table):
            existing = {idx["name"] for idx in inspector.get_indexes(table)}
            for idx_name in indexes:
                if idx_name in existing:
                    op.drop_index(idx_name, table_name=table)
            op.drop_table(table)

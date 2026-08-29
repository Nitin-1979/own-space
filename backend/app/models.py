"""Data model for own-space.

Everything is organized as a tree of user-defined **categories**. Each category
defines its own **custom fields** (stored as JSON), can have an icon and a
color, and can be password-protected. **Entries** live inside a category and
store their values as a JSON object keyed by field key.
"""

from typing import Any

from sqlalchemy import Boolean, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, backref, mapped_column, relationship

from app.database import Base


class Category(Base):
    __tablename__ = "categories"

    name: Mapped[str] = mapped_column(String(200))
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="CASCADE"), nullable=True
    )
    # Symbol/icon: an Iconify id like "mdi:food" or a plain emoji. Optional.
    icon: Mapped[str | None] = mapped_column(String(100), nullable=True)
    color: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Behavior template: how this category's entries render/behave in the UI
    # (e.g. "todo", "tracker", "journal", "plain"). Also seeds default fields.
    act_like: Mapped[str | None] = mapped_column(String(30), nullable=True)

    # Custom field definitions for entries in this category. A list of objects:
    # {"key": str, "label": str, "type": "text|textarea|number|date|select|checkbox",
    #  "options": [str], "required": bool}
    fields: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, default=list, server_default="[]"
    )

    # Password-protection (client-side crypto). The password is never stored;
    # only a PBKDF2 salt and a key-check verifier are kept.
    encrypted: Mapped[bool] = mapped_column(Boolean, default=False)
    kdf_salt: Mapped[str | None] = mapped_column(String(64), nullable=True)
    key_check: Mapped[str | None] = mapped_column(Text, nullable=True)

    children: Mapped[list["Category"]] = relationship(
        "Category",
        cascade="all, delete-orphan",
        backref=backref("parent", remote_side="Category.id"),
    )
    entries: Mapped[list["Entry"]] = relationship(
        "Entry", cascade="all, delete-orphan", back_populates="category"
    )


class Entry(Base):
    __tablename__ = "entries"

    category_id: Mapped[int] = mapped_column(
        ForeignKey("categories.id", ondelete="CASCADE"), index=True
    )
    # Values keyed by the category's field keys. Encrypted text fields are stored
    # as ciphertext strings (see frontend crypto).
    data: Mapped[dict[str, Any]] = mapped_column(
        JSONB, default=dict, server_default="{}"
    )
    # Free-form tags for cross-cutting organization / filtering.
    tags: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")

    category: Mapped["Category"] = relationship("Category", back_populates="entries")

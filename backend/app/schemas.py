"""Pydantic schemas for categories and entries."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

FieldType = Literal["text", "textarea", "number", "date", "select", "checkbox", "rating", "color"]


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime
    updated_at: datetime


class FieldDef(BaseModel):
    key: str
    label: str
    type: FieldType = "text"
    options: list[str] = Field(default_factory=list)  # for select
    required: bool = False


# ---------- Categories ----------
class CategoryBase(BaseModel):
    name: str
    parent_id: int | None = None
    icon: str | None = None
    color: str | None = None
    act_like: str | None = None
    fields: list[FieldDef] = Field(default_factory=list)


class CategoryCreate(CategoryBase):
    encrypted: bool = False
    kdf_salt: str | None = None
    key_check: str | None = None


class CategoryUpdate(BaseModel):
    name: str | None = None
    parent_id: int | None = None
    icon: str | None = None
    color: str | None = None
    act_like: str | None = None
    fields: list[FieldDef] | None = None
    encrypted: bool | None = None
    kdf_salt: str | None = None
    key_check: str | None = None


class CategoryRead(ORMBase):
    name: str
    parent_id: int | None
    icon: str | None
    color: str | None
    act_like: str | None
    fields: list[FieldDef]
    encrypted: bool
    kdf_salt: str | None
    key_check: str | None


class CategoryTreeNode(CategoryRead):
    children: list["CategoryTreeNode"] = Field(default_factory=list)


# ---------- Entries ----------
class EntryCreate(BaseModel):
    category_id: int
    data: dict[str, Any] = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)


class EntryUpdate(BaseModel):
    category_id: int | None = None
    data: dict[str, Any] | None = None
    tags: list[str] | None = None


class EntryRead(ORMBase):
    category_id: int
    data: dict[str, Any]
    tags: list[str]


CategoryTreeNode.model_rebuild()

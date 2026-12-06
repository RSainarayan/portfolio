"""`/v1/documents`: upload, list, read and delete a tenant's documents."""

from __future__ import annotations

import uuid
from collections.abc import AsyncGenerator
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

from app.core.context import ToolContext
from app.core.security import tool_context
from app.db.models import Conversation, Document, DocumentRole, DocumentStatus
from app.ingestion.documents import (
    UploadTooLargeError,
    delete_document,
    get_document,
    list_documents,
    read_capped,
    store_upload,
)
from app.storage.base import ObjectStorage

router = APIRouter(prefix="/v1/documents", tags=["documents"])

# Room for multipart boundaries, part headers and the small form fields.
MULTIPART_OVERHEAD_BYTES = 64 * 1024
MAX_FORM_FIELD_BYTES = 1024

Ctx = Annotated[ToolContext, Depends(tool_context)]


class DocumentAccepted(BaseModel):
    id: uuid.UUID
    status: DocumentStatus
    duplicate: bool = False


class DocumentOut(BaseModel):
    id: uuid.UUID
    filename: str
    content_type: str | None
    size_bytes: int
    sha256: str
    role: DocumentRole
    modality: str | None
    conversation_id: uuid.UUID | None
    status: DocumentStatus
    status_detail: str | None
    metadata: dict[str, Any]
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(cls, doc: Document) -> DocumentOut:
        return cls(
            id=doc.id,
            filename=doc.filename,
            content_type=doc.content_type,
            size_bytes=doc.size_bytes,
            sha256=doc.file_hash,
            role=doc.role,
            modality=doc.modality,
            conversation_id=doc.conversation_id,
            status=doc.status,
            status_detail=doc.status_detail,
            metadata=doc.doc_metadata or {},
            created_at=doc.created_at,
            updated_at=doc.updated_at,
        )


def _too_large(limit: int) -> HTTPException:
    return HTTPException(
        status.HTTP_413_CONTENT_TOO_LARGE, detail=f"File is larger than {limit} bytes"
    )


def _storage(request: Request) -> ObjectStorage:
    storage: ObjectStorage = request.app.state.storage
    return storage


async def _capped_body(request: Request, cap: int) -> AsyncGenerator[bytes, None]:
    seen = 0
    async for chunk in request.stream():
        seen += len(chunk)
        if seen > cap:
            raise UploadTooLargeError
        yield chunk


@router.post(
    "",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=DocumentAccepted,
    responses={
        200: {"description": "Same bytes already uploaded: the existing document"},
        413: {"description": "File larger than the upload limit"},
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "multipart/form-data": {
                    "schema": {
                        "type": "object",
                        "required": ["file"],
                        "properties": {
                            "file": {"type": "string", "format": "binary"},
                            "role": {"type": "string", "enum": [r.value for r in DocumentRole]},
                            "conversation_id": {"type": "string", "format": "uuid"},
                        },
                    }
                }
            },
        }
    },
)
async def upload_document(request: Request, response: Response, ctx: Ctx) -> DocumentAccepted:
    """Multipart upload (`file`, optional `role`, optional `conversation_id`).

    202 with a new document queued for ingestion, or 200 with the existing
    document when this tenant already uploaded the same bytes (202 with
    `duplicate: true` if that document had FAILED and was queued again).
    With `role=cv`, an existing document is promoted to the tenant's CV.
    """
    limit = ctx.settings.max_upload_bytes
    body_cap = limit + MULTIPART_OVERHEAD_BYTES
    content_type = request.headers.get("content-type", "")
    if not content_type.lower().startswith("multipart/form-data"):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Expected multipart/form-data")
    declared_length = request.headers.get("content-length")
    if declared_length and declared_length.isdigit() and int(declared_length) > body_cap:
        raise _too_large(limit)

    parser = MultiPartParser(
        request.headers,
        _capped_body(request, body_cap),
        max_files=1,
        max_fields=4,
        max_part_size=MAX_FORM_FIELD_BYTES,
    )
    try:
        form = await parser.parse()
    except UploadTooLargeError:
        raise _too_large(limit) from None
    except MultiPartException as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid multipart body") from exc

    try:
        upload = form.get("file")
        if not isinstance(upload, UploadFile):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Missing `file` part")
        role = _parse_role(form.get("role"))
        conversation_id = await _parse_conversation(ctx, form.get("conversation_id"))
        try:
            data = await read_capped(upload, limit)
        except UploadTooLargeError:
            raise _too_large(limit) from None
        if not data:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "File is empty")
        stored = await store_upload(
            ctx.db,
            _storage(request),
            tenant_id=ctx.tenant_id,
            data=data,
            filename=upload.filename,
            declared_mime=upload.content_type,
            role=role,
            conversation_id=conversation_id,
            max_attempts=ctx.settings.job_max_attempts,
        )
    finally:
        await form.close()

    if not stored.created and not stored.requeued:
        response.status_code = status.HTTP_200_OK
    return DocumentAccepted(
        id=stored.document.id, status=stored.document.status, duplicate=not stored.created
    )


def _parse_role(value: object) -> DocumentRole:
    if value is None or value == "":
        return DocumentRole.OTHER
    try:
        return DocumentRole(str(value))
    except ValueError:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"role must be one of {', '.join(r.value for r in DocumentRole)}",
        ) from None


async def _parse_conversation(ctx: ToolContext, value: object) -> uuid.UUID | None:
    if value is None or value == "":
        return None
    try:
        conversation_id = uuid.UUID(str(value))
    except ValueError:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "conversation_id must be a UUID"
        ) from None
    found = await ctx.db.scalar(
        select(Conversation.id).where(
            Conversation.id == conversation_id, Conversation.tenant_id == ctx.tenant_id
        )
    )
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    return conversation_id


@router.get("", response_model=list[DocumentOut])
async def list_tenant_documents(
    ctx: Ctx, limit: Annotated[int, Query(ge=1, le=500)] = 100
) -> list[DocumentOut]:
    return [DocumentOut.of(d) for d in await list_documents(ctx.db, ctx.tenant_id, limit=limit)]


@router.get("/{doc_id}", response_model=DocumentOut)
async def read_document(doc_id: uuid.UUID, ctx: Ctx) -> DocumentOut:
    doc = await get_document(ctx.db, ctx.tenant_id, doc_id)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return DocumentOut.of(doc)


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_document(doc_id: uuid.UUID, request: Request, ctx: Ctx) -> Response:
    if not await delete_document(ctx.db, _storage(request), ctx.tenant_id, doc_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)

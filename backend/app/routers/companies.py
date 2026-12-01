import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy import text

from ..config import settings
from ..deps import NOT_FOUND, Ctx, audit, current_ctx, require_consultant
from ..security import new_token

router = APIRouter(prefix="/companies", tags=["companies"])


def _uuid(v: str) -> bool:
    try:
        uuid.UUID(v); return True
    except ValueError:
        return False


class NewCompany(BaseModel):
    name: str
    nit: str | None = None
    admin_email: EmailStr


@router.post("", status_code=201)
def invite_company(body: NewCompany, ctx: Ctx = Depends(require_consultant)):
    s = ctx.session
    try:
        cid = s.execute(text("insert into company(name, nit) values (:n, :nit) returning id"),
                        {"n": body.name, "nit": body.nit}).scalar_one()
    except Exception:
        raise HTTPException(status_code=409, detail="Ya existe una empresa con ese NIT")
    raw, h = new_token()
    exp = datetime.now(timezone.utc) + timedelta(days=settings.invitation_days)
    s.execute(text("insert into invitation(company_id, email, token_hash, expires_at) values (:c,:e,:h,:x)"),
              {"c": cid, "e": body.admin_email, "h": h, "x": exp})
    audit(ctx, "company.invited", "company", str(cid), str(cid), email=body.admin_email)
    # No se envía correo: el consultor copia el enlace y se lo manda él mismo a admin_email.
    link = f"{settings.public_url}/?invitacion={raw}"
    return {"id": str(cid), "status": "invited", "invitation_token": raw, "link": link, "email": body.admin_email}


@router.get("")
def list_companies(ctx: Ctx = Depends(current_ctx)):
    rows = ctx.session.execute(text("select id, name, nit, status from company order by name")).mappings().all()
    return [{**r, "id": str(r["id"])} for r in rows]


@router.get("/{company_id}")
def get_company(company_id: str, ctx: Ctx = Depends(current_ctx)):
    try:
        row = ctx.session.execute(text("select id, name, nit, status from company where id = cast(:i as uuid)"),
                                  {"i": company_id}).mappings().first()
    except Exception:
        raise NOT_FOUND
    if not row:
        raise NOT_FOUND  # misma respuesta exista o no en otra empresa
    return {**row, "id": str(row["id"])}


def _exists(ctx: Ctx, company_id: str) -> bool:
    return _uuid(company_id) and bool(
        ctx.session.execute(text("select 1 from company where id = cast(:i as uuid)"), {"i": company_id}).first())


@router.get("/{company_id}/detail")
def company_detail(company_id: str, ctx: Ctx = Depends(require_consultant)):
    if not _exists(ctx, company_id):
        raise NOT_FOUND
    s = ctx.session
    profile = s.execute(text(
        "select id, name, nit, sector, size_range, city, website, status, created_at from company where id = cast(:c as uuid)"),
        {"c": company_id}).mappings().one()
    users = s.execute(text(
        "select id, email, role, created_at from app_user where company_id = cast(:c as uuid) order by created_at"),
        {"c": company_id}).mappings().all()
    invitations = s.execute(text(
        "select id, email, created_at, expires_at, accepted_at from invitation where company_id = cast(:c as uuid) order by created_at desc"),
        {"c": company_id}).mappings().all()
    return {
        "profile": {**profile, "id": str(profile["id"])},
        "users": [{**u, "id": str(u["id"])} for u in users],
        "invitations": [{**i, "id": str(i["id"]),
                         "status": "aceptada" if i["accepted_at"] else "vencida" if i["expires_at"] < datetime.now(timezone.utc) else "pendiente"}
                        for i in invitations],
    }


class NewInvitation(BaseModel):
    email: EmailStr


@router.post("/{company_id}/invitations", status_code=201)
def invite_person(company_id: str, body: NewInvitation, ctx: Ctx = Depends(require_consultant)):
    if not _exists(ctx, company_id):
        raise NOT_FOUND
    raw, h = new_token()
    exp = datetime.now(timezone.utc) + timedelta(days=settings.invitation_days)
    iid = ctx.session.execute(
        text("insert into invitation(company_id, email, token_hash, expires_at) values (cast(:c as uuid),:e,:h,:x) returning id"),
        {"c": company_id, "e": body.email, "h": h, "x": exp}).scalar_one()
    audit(ctx, "company.user_invited", "company", company_id, company_id, email=body.email)
    link = f"{settings.public_url}/?invitacion={raw}"
    return {"id": str(iid), "link": link, "email": body.email}


class StatusBody(BaseModel):
    status: str


@router.post("/{company_id}/status")
def set_company_status(company_id: str, body: StatusBody, ctx: Ctx = Depends(require_consultant)):
    if body.status not in ("active", "disabled"):
        raise HTTPException(status_code=422, detail="Estado no válido")
    if not _exists(ctx, company_id):
        raise NOT_FOUND
    ctx.session.execute(text("update company set status = :s where id = cast(:c as uuid)"), {"s": body.status, "c": company_id})
    audit(ctx, "company.disabled" if body.status == "disabled" else "company.activated", "company", company_id, company_id)
    return {"status": body.status}


@router.post("/{company_id}/users/{user_id}/reset-link")
def reset_link(company_id: str, user_id: str, ctx: Ctx = Depends(require_consultant)):
    if not _uuid(user_id):
        raise NOT_FOUND
    row = ctx.session.execute(
        text("select email from app_user where id = cast(:u as uuid) and company_id = cast(:c as uuid)"),
        {"u": user_id, "c": company_id}).mappings().first() if _uuid(company_id) else None
    if not row:
        raise NOT_FOUND
    raw, h = new_token()
    exp = datetime.now(timezone.utc) + timedelta(hours=settings.password_reset_hours)
    ctx.session.execute(
        text("insert into password_reset(user_id, token_hash, expires_at) values (cast(:u as uuid), :h, :x)"),
        {"u": user_id, "h": h, "x": exp})
    audit(ctx, "password.reset_link_created", "app_user", user_id, company_id, email=row["email"])
    link = f"{settings.public_url}/?reset={raw}"
    return {"link": link, "email": row["email"]}

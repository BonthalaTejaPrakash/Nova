from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, Depends
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import asyncio
import json
import logging
import resend
import bcrypt
import jwt
import httpx
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

RESEND_API_KEY = os.environ.get('RESEND_API_KEY', '')
SENDER_EMAIL = os.environ.get('SENDER_EMAIL', 'onboarding@resend.dev')
if RESEND_API_KEY:
    resend.api_key = RESEND_API_KEY

JWT_SECRET = os.environ['JWT_SECRET']
JWT_ALGORITHM = "HS256"
ADMIN_EMAIL = os.environ.get('ADMIN_EMAIL', '')
ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', '')
OPENROUTER_API_KEY = os.environ.get('OPENROUTER_API_KEY', '')
OPENROUTER_MODEL = os.environ.get('OPENROUTER_MODEL', 'openrouter/free')
EMERGENT_SESSION_URL = "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data"

app = FastAPI(title="NOVA AI OS API")

api_router = APIRouter(prefix="/api")


class WaitlistEntry(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    email: EmailStr
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class WaitlistCreate(BaseModel):
    email: EmailStr


@api_router.get("/")
async def root():
    return {"message": "NOVA AI OS API", "status": "online"}


WAITLIST_EMAIL_HTML = """
<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#050505;padding:40px 0;">
  <tr><td align="center">
    <table width="520" cellpadding="0" cellspacing="0" style="background-color:#111111;border:1px solid #2a2a2a;border-radius:4px;padding:40px;font-family:Arial,Helvetica,sans-serif;">
      <tr><td style="color:#ffffff;font-size:13px;letter-spacing:4px;padding-bottom:24px;">&#9679; NOVA AI OS</td></tr>
      <tr><td style="color:#ffffff;font-size:24px;font-weight:300;padding-bottom:16px;">You're on the waitlist.</td></tr>
      <tr><td style="color:#a3a3a3;font-size:14px;line-height:22px;padding-bottom:24px;">
        Thanks for requesting access to NOVA AI OS &mdash; your always-on personal AI operating environment.
        We're rolling out access in waves, and you'll receive an invite as capacity grows.
      </td></tr>
      <tr><td style="color:#737373;font-size:12px;font-family:'Courier New',monospace;border-top:1px solid #2a2a2a;padding-top:20px;">
        STATUS: ACCESS REQUEST RECEIVED<br/>QUEUE: CONFIRMED
      </td></tr>
    </table>
  </td></tr>
</table>
"""


def _send_confirmation_email(recipient: str):
    params = {
        "from": SENDER_EMAIL,
        "to": [recipient],
        "subject": "You're on the NOVA AI OS waitlist",
        "html": WAITLIST_EMAIL_HTML,
    }
    email = resend.Emails.send(params)
    logger.info(f"Waitlist confirmation email sent to {recipient} (id={email.get('id')})")


async def send_confirmation_email(recipient: str):
    if not RESEND_API_KEY:
        logger.warning("RESEND_API_KEY not configured - skipping confirmation email")
        return
    try:
        await asyncio.to_thread(_send_confirmation_email, recipient)
    except Exception as e:
        logger.error(f"Failed to send confirmation email to {recipient}: {e}")


def _send_admin_alert(new_email: str):
    params = {
        "from": SENDER_EMAIL,
        "to": [ADMIN_EMAIL],
        "subject": f"NOVA waitlist: new signup ({new_email})",
        "html": f"<p><b>{new_email}</b> just joined the NOVA AI OS waitlist.</p>",
    }
    email = resend.Emails.send(params)
    logger.info(f"Admin alert sent to {ADMIN_EMAIL} (id={email.get('id')})")


async def send_admin_alert(new_email: str):
    if not RESEND_API_KEY or not ADMIN_EMAIL:
        logger.warning("Resend/admin email not configured - skipping admin alert")
        return
    try:
        await asyncio.to_thread(_send_admin_alert, new_email)
    except Exception as e:
        logger.error(f"Failed to send admin alert: {e}")


@api_router.post("/waitlist", response_model=WaitlistEntry)
async def join_waitlist(input: WaitlistCreate):
    existing = await db.waitlist.find_one({"email": input.email.lower()})
    if existing:
        raise HTTPException(status_code=409, detail="This email is already on the waitlist")

    entry = WaitlistEntry(email=input.email.lower())
    doc = entry.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    await db.waitlist.insert_one(doc)
    asyncio.create_task(send_confirmation_email(entry.email))
    asyncio.create_task(send_admin_alert(entry.email))
    return entry


@api_router.get("/waitlist/count")
async def waitlist_count():
    count = await db.waitlist.count_documents({})
    return {"count": count}


# ==================== AUTH ====================

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email, "exp": datetime.now(timezone.utc) + timedelta(minutes=60), "type": "access"}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id, "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "refresh"}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, user_id: str, email: str):
    response.set_cookie("access_token", create_access_token(user_id, email), httponly=True, secure=True, samesite="none", max_age=3600, path="/")
    response.set_cookie("refresh_token", create_refresh_token(user_id), httponly=True, secure=True, samesite="none", max_age=604800, path="/")


class RegisterInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=1, max_length=60)


class LoginInput(BaseModel):
    email: EmailStr
    password: str


class SessionInput(BaseModel):
    session_id: str


class ChatInput(BaseModel):
    session_id: Optional[str] = None
    message: str = Field(min_length=1, max_length=8000)


class MemoryInput(BaseModel):
    content: str = Field(min_length=1, max_length=2000)
    category: str = Field(default="fact", max_length=40)


async def get_current_user(request: Request) -> dict:
    access = request.cookies.get("access_token")
    session_token = request.cookies.get("session_token")
    auth_header = request.headers.get("Authorization", "")
    bearer = auth_header[7:] if auth_header.startswith("Bearer ") else None

    for tok in (access, bearer):
        if not tok:
            continue
        try:
            payload = jwt.decode(tok, JWT_SECRET, algorithms=[JWT_ALGORITHM])
            if payload.get("type") == "access":
                user = await db.users.find_one({"user_id": payload["sub"]}, {"_id": 0, "password_hash": 0})
                if user:
                    return user
        except jwt.InvalidTokenError:
            pass

    for tok in (session_token, bearer):
        if not tok:
            continue
        sess = await db.user_sessions.find_one({"session_token": tok}, {"_id": 0})
        if not sess:
            continue
        expires_at = sess["expires_at"]
        if isinstance(expires_at, str):
            expires_at = datetime.fromisoformat(expires_at)
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            continue
        user = await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0, "password_hash": 0})
        if user:
            return user

    raise HTTPException(status_code=401, detail="Not authenticated")


async def record_login(user_id: str):
    user = await db.users.find_one({"user_id": user_id}, {"_id": 0})
    await db.users.update_one({"user_id": user_id}, {"$set": {
        "previous_login_at": user.get("last_login_at"),
        "last_login_at": datetime.now(timezone.utc).isoformat(),
    }})


MAX_ATTEMPTS = 5
LOCKOUT_MINUTES = 15


async def check_brute_force(identifier: str):
    doc = await db.login_attempts.find_one({"identifier": identifier}, {"_id": 0})
    if doc and doc.get("count", 0) >= MAX_ATTEMPTS:
        last = datetime.fromisoformat(doc["last_failed_at"])
        if datetime.now(timezone.utc) - last < timedelta(minutes=LOCKOUT_MINUTES):
            raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in 15 minutes.")
        await db.login_attempts.delete_one({"identifier": identifier})


async def record_failed_login(identifier: str):
    await db.login_attempts.update_one(
        {"identifier": identifier},
        {"$inc": {"count": 1}, "$set": {"last_failed_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )


def public_user(user: dict) -> dict:
    user.pop("password_hash", None)
    user.pop("_id", None)
    return user


@api_router.post("/auth/register")
async def register(input: RegisterInput, response: Response):
    email = input.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    now = datetime.now(timezone.utc).isoformat()
    user = {
        "user_id": f"user_{uuid.uuid4().hex[:12]}",
        "email": email,
        "name": input.name,
        "role": "user",
        "password_hash": hash_password(input.password),
        "created_at": now,
        "previous_login_at": None,
        "last_login_at": now,
    }
    await db.users.insert_one(dict(user))
    set_auth_cookies(response, user["user_id"], email)
    return public_user(user)


@api_router.post("/auth/login")
async def login(input: LoginInput, request: Request, response: Response):
    email = input.email.lower()
    identifier = f"{request.client.host if request.client else 'unknown'}:{email}"
    await check_brute_force(identifier)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    if not user or not user.get("password_hash") or not verify_password(input.password, user["password_hash"]):
        await record_failed_login(identifier)
        raise HTTPException(status_code=401, detail="Invalid email or password")
    await db.login_attempts.delete_one({"identifier": identifier})
    await record_login(user["user_id"])
    set_auth_cookies(response, user["user_id"], email)
    return await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})


@api_router.post("/auth/session")
async def google_session(input: SessionInput, response: Response):
    async with httpx.AsyncClient(timeout=15.0) as http_client:
        r = await http_client.get(EMERGENT_SESSION_URL, headers={"X-Session-ID": input.session_id})
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid session")
    data = r.json()
    email = data["email"].lower()
    now = datetime.now(timezone.utc)
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        await db.users.update_one({"email": email}, {"$set": {"name": data.get("name") or existing.get("name"), "picture": data.get("picture")}})
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        await db.users.insert_one({
            "user_id": user_id, "email": email, "name": data.get("name") or email,
            "picture": data.get("picture"), "role": "user",
            "created_at": now.isoformat(), "previous_login_at": None, "last_login_at": now.isoformat(),
        })
    await db.user_sessions.insert_one({
        "user_id": user_id,
        "session_token": data["session_token"],
        "expires_at": (now + timedelta(days=7)).isoformat(),
        "created_at": now.isoformat(),
    })
    await record_login(user_id)
    response.set_cookie("session_token", data["session_token"], httponly=True, secure=True, samesite="none", max_age=604800, path="/")
    return await db.users.find_one({"user_id": user_id}, {"_id": 0, "password_hash": 0})


@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user


@api_router.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(status_code=401, detail="No refresh token")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    if payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid token type")
    user = await db.users.find_one({"user_id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    response.set_cookie("access_token", create_access_token(user["user_id"], user["email"]), httponly=True, secure=True, samesite="none", max_age=3600, path="/")
    return {"status": "refreshed"}


@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    session_token = request.cookies.get("session_token")
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    for name in ("access_token", "refresh_token", "session_token"):
        response.delete_cookie(name, path="/", secure=True, samesite="none")
    return {"status": "logged_out"}


# ==================== CHAT ====================

NOVA_SYSTEM_PROMPT = (
    "You are NOVA, an always-on personal AI operating system. Be concise, practical and helpful. "
    "You are in early preview: conversational AI and memory are live; tools, automations and device "
    "control are not enabled yet - if asked about them, say so honestly rather than pretending."
)


@api_router.post("/chat/stream")
async def chat_stream(input: ChatInput, user: dict = Depends(get_current_user)):
    user_id = user["user_id"]
    now = datetime.now(timezone.utc).isoformat()

    sid = input.session_id
    if sid:
        session = await db.chat_sessions.find_one({"session_id": sid, "user_id": user_id}, {"_id": 0})
        if not session:
            raise HTTPException(status_code=404, detail="Session not found")
    else:
        sid = f"sess_{uuid.uuid4().hex[:12]}"
        await db.chat_sessions.insert_one({
            "session_id": sid, "user_id": user_id,
            "title": input.message[:60], "created_at": now, "updated_at": now,
        })

    history = await db.messages.find({"session_id": sid}, {"_id": 0}).sort("created_at", 1).to_list(40)
    memories = await db.memories.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1).to_list(10)

    system = NOVA_SYSTEM_PROMPT
    if memories:
        notes = "\n".join(f"- [{m['category']}] {m['content']}" for m in memories)
        system += f"\n\nKnown facts about this user (from their NOVA memory):\n{notes}"

    llm_messages = [{"role": "system", "content": system}]
    llm_messages += [{"role": m["role"], "content": m["content"]} for m in history[-20:]]
    llm_messages.append({"role": "user", "content": input.message})

    task_id = f"tsk_{uuid.uuid4().hex[:8]}"
    await db.tasks.insert_one({
        "task_id": task_id, "user_id": user_id, "type": "chat",
        "title": input.message[:60], "status": "RUNNING",
        "created_at": now, "completed_at": None, "error": None, "session_id": sid,
    })

    model_settings = await get_model_settings(user_id)

    async def events():
        parts = []
        errors = []
        for att in [model_settings.get("primary"), model_settings.get("fallback")]:
            if not att or parts:
                continue
            try:
                async for text in stream_provider(att["provider"], att["model"], llm_messages):
                    parts.append(text)
                    yield f"data: {json.dumps({'text': text})}\n\n"
            except (RuntimeError, httpx.HTTPError, KeyError) as e:
                if not parts:
                    errors.append(str(e))
        error_msg = None if parts else ("; ".join(errors) or None)

        finished = datetime.now(timezone.utc).isoformat()
        if error_msg or not parts:
            error_msg = error_msg or "Empty response from model"
            await db.tasks.update_one({"task_id": task_id}, {"$set": {"status": "FAILED", "error": error_msg, "completed_at": finished}})
            await db.notifications.insert_one({
                "notification_id": f"ntf_{uuid.uuid4().hex[:8]}", "user_id": user_id,
                "text": f"Chat task failed: {error_msg}", "level": "error", "created_at": finished,
            })
            yield f"event: error\ndata: {json.dumps({'message': error_msg})}\n\n"
            return

        answer = "".join(parts)
        await db.messages.insert_many([
            {"message_id": f"msg_{uuid.uuid4().hex[:12]}", "session_id": sid, "user_id": user_id, "role": "user", "content": input.message, "created_at": now},
            {"message_id": f"msg_{uuid.uuid4().hex[:12]}", "session_id": sid, "user_id": user_id, "role": "assistant", "content": answer, "created_at": finished},
        ])
        await db.chat_sessions.update_one({"session_id": sid}, {"$set": {"updated_at": finished}})
        await db.tasks.update_one({"task_id": task_id}, {"$set": {"status": "COMPLETED", "completed_at": finished}})
        await db.notifications.insert_one({
            "notification_id": f"ntf_{uuid.uuid4().hex[:8]}", "user_id": user_id,
            "text": f"Chat task completed: {input.message[:50]}", "level": "info", "created_at": finished,
        })
        yield f"event: done\ndata: {json.dumps({'session_id': sid})}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@api_router.get("/chat/sessions")
async def list_sessions(user: dict = Depends(get_current_user)):
    return await db.chat_sessions.find({"user_id": user["user_id"]}, {"_id": 0}).sort("updated_at", -1).to_list(50)


@api_router.get("/chat/sessions/{session_id}/messages")
async def session_messages(session_id: str, user: dict = Depends(get_current_user)):
    session = await db.chat_sessions.find_one({"session_id": session_id, "user_id": user["user_id"]}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return await db.messages.find({"session_id": session_id}, {"_id": 0}).sort("created_at", 1).to_list(200)


# ==================== WORKSPACE ====================

@api_router.get("/tasks")
async def list_tasks(user: dict = Depends(get_current_user)):
    return await db.tasks.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)


@api_router.get("/memory")
async def list_memory(user: dict = Depends(get_current_user)):
    return await db.memories.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)


@api_router.post("/memory")
async def add_memory(input: MemoryInput, user: dict = Depends(get_current_user)):
    memory = {
        "memory_id": f"mem_{uuid.uuid4().hex[:12]}", "user_id": user["user_id"],
        "content": input.content, "category": input.category,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.memories.insert_one(dict(memory))
    return memory


@api_router.delete("/memory/{memory_id}")
async def delete_memory(memory_id: str, user: dict = Depends(get_current_user)):
    result = await db.memories.delete_one({"memory_id": memory_id, "user_id": user["user_id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Memory not found")
    return {"status": "deleted"}


@api_router.get("/devices")
async def list_devices(user: dict = Depends(get_current_user)):
    devices = await db.devices.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(20)
    return {"devices": devices, "device_agent_status": "COMING_SOON"}


@api_router.get("/dashboard/away")
async def while_you_were_away(user: dict = Depends(get_current_user)):
    since = user.get("previous_login_at")
    if not since:
        return {"since": None, "tasks": [], "notifications": []}
    tasks = await db.tasks.find(
        {"user_id": user["user_id"], "status": {"$in": ["COMPLETED", "FAILED"]}, "completed_at": {"$gte": since}},
        {"_id": 0},
    ).sort("completed_at", -1).to_list(20)
    notifications = await db.notifications.find(
        {"user_id": user["user_id"], "created_at": {"$gte": since}}, {"_id": 0}
    ).sort("created_at", -1).to_list(20)
    return {"since": since, "tasks": tasks, "notifications": notifications}


async def seed_admin():
    if not ADMIN_EMAIL or not ADMIN_PASSWORD:
        return
    email = ADMIN_EMAIL.lower()
    existing = await db.users.find_one({"email": email}, {"_id": 0})
    if existing is None:
        await db.users.insert_one({
            "user_id": f"user_{uuid.uuid4().hex[:12]}", "email": email,
            "name": "Admin", "role": "admin", "password_hash": hash_password(ADMIN_PASSWORD),
            "created_at": datetime.now(timezone.utc).isoformat(),
            "previous_login_at": None, "last_login_at": None,
        })
        logger.info("Admin user seeded")
    elif not existing.get("password_hash") or not verify_password(ADMIN_PASSWORD, existing["password_hash"]):
        await db.users.update_one({"email": email}, {"$set": {"password_hash": hash_password(ADMIN_PASSWORD), "role": "admin"}})


# ==================== MODEL PROVIDERS ====================

NVIDIA_API_KEY = os.environ.get('NVIDIA_API_KEY', '')

PROVIDERS = {
    "openrouter": {"base_url": "https://openrouter.ai/api/v1"},
    "nvidia": {"base_url": "https://integrate.api.nvidia.com/v1"},
}

AVAILABLE_MODELS = {
    "openrouter": [
        "openrouter/free",
        "deepseek/deepseek-chat-v3-0324:free",
        "meta-llama/llama-3.3-70b-instruct:free",
        "meta-llama/llama-3.2-3b-instruct:free",
        "qwen/qwen-2.5-72b-instruct:free",
        "mistralai/mistral-small-3.1-24b-instruct:free",
    ],
    "nvidia": [
        "meta/llama-3.3-70b-instruct",
        "meta/llama-3.1-8b-instruct",
        "deepseek-ai/deepseek-r1",
        "qwen/qwen2.5-coder-32b-instruct",
        "mistralai/mixtral-8x22b-instruct-v0.1",
    ],
}


def provider_key(provider: str) -> str:
    return OPENROUTER_API_KEY if provider == "openrouter" else NVIDIA_API_KEY


def default_model_settings() -> dict:
    return {
        "primary": {"provider": "openrouter", "model": OPENROUTER_MODEL},
        "fallback": {"provider": "nvidia", "model": "meta/llama-3.3-70b-instruct"},
    }


async def get_model_settings(user_id: str) -> dict:
    doc = await db.model_settings.find_one({"user_id": user_id}, {"_id": 0})
    return doc["settings"] if doc else default_model_settings()


async def stream_provider(provider: str, model: str, llm_messages: list):
    key = provider_key(provider)
    if not key:
        raise RuntimeError(f"{provider}: API key not configured")
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    body = {"model": model, "messages": llm_messages, "stream": True, "temperature": 0.7, "max_tokens": 1200}
    async with httpx.AsyncClient(timeout=httpx.Timeout(90.0, connect=15.0)) as http_client:
        async with http_client.stream("POST", f"{PROVIDERS[provider]['base_url']}/chat/completions", headers=headers, json=body) as r:
            if r.status_code != 200:
                raw = await r.aread()
                try:
                    msg = json.loads(raw).get("error", {}).get("message") or f"HTTP {r.status_code}"
                except ValueError:
                    msg = f"HTTP {r.status_code}"
                raise RuntimeError(f"{provider}: {msg}")
            async for line in r.aiter_lines():
                if not line.startswith("data: "):
                    continue
                data = line[6:]
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                    text = chunk["choices"][0].get("delta", {}).get("content") or ""
                except (ValueError, KeyError, IndexError):
                    continue
                if text:
                    yield text


async def call_llm(llm_messages: list, settings: dict, max_tokens: int = 2500) -> tuple:
    errors = []
    for att in [settings.get("primary"), settings.get("fallback")]:
        if not att:
            continue
        key = provider_key(att["provider"])
        if not key:
            errors.append(f"{att['provider']}: API key not configured")
            continue
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(150.0, connect=15.0)) as http_client:
                r = await http_client.post(
                    f"{PROVIDERS[att['provider']]['base_url']}/chat/completions",
                    headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                    json={"model": att["model"], "messages": llm_messages, "temperature": 0.7, "max_tokens": max_tokens},
                )
            if r.status_code != 200:
                errors.append(f"{att['provider']}: HTTP {r.status_code}")
                continue
            content = r.json()["choices"][0]["message"]["content"]
            if content:
                return content, att
            errors.append(f"{att['provider']}: empty response")
        except (httpx.HTTPError, KeyError, IndexError, ValueError) as e:
            errors.append(f"{att['provider']}: {e}")
    raise RuntimeError("; ".join(errors) or "All providers failed")


class ModelChoice(BaseModel):
    provider: str = Field(pattern="^(openrouter|nvidia)$")
    model: str = Field(min_length=1, max_length=120)


class ModelSettingsInput(BaseModel):
    primary: ModelChoice
    fallback: Optional[ModelChoice] = None


@api_router.get("/settings/models")
async def get_settings_models(user: dict = Depends(get_current_user)):
    return {
        "settings": await get_model_settings(user["user_id"]),
        "available": AVAILABLE_MODELS,
        "providers_configured": {"openrouter": bool(OPENROUTER_API_KEY), "nvidia": bool(NVIDIA_API_KEY)},
    }


@api_router.put("/settings/models")
async def put_settings_models(input: ModelSettingsInput, user: dict = Depends(get_current_user)):
    settings = input.model_dump()
    await db.model_settings.update_one({"user_id": user["user_id"]}, {"$set": {"settings": settings}}, upsert=True)
    return settings


# ==================== BACKGROUND RESEARCH TASKS ====================

class ResearchInput(BaseModel):
    prompt: str = Field(min_length=3, max_length=2000)


def _ddg_search(query: str, max_results: int = 8) -> list:
    from ddgs import DDGS
    with DDGS() as d:
        return list(d.text(query, max_results=max_results))


async def add_task_event(task_id: str, text: str):
    await db.tasks.update_one(
        {"task_id": task_id},
        {"$push": {"events": {"text": text, "created_at": datetime.now(timezone.utc).isoformat()}}},
    )


async def run_research_task(task_id: str, user_id: str, prompt: str):
    try:
        await db.tasks.update_one({"task_id": task_id}, {"$set": {"status": "RUNNING"}})
        await add_task_event(task_id, "Understanding request")
        settings = await get_model_settings(user_id)

        await add_task_event(task_id, "Searching the web")
        try:
            results = await asyncio.to_thread(_ddg_search, prompt)
        except Exception as e:
            logger.warning(f"Web search failed for task {task_id}: {e}")
            results = []
        sources = [{"title": r.get("title", ""), "url": r.get("href", ""), "snippet": r.get("body", "")} for r in results]
        await add_task_event(task_id, f"Read {len(sources)} sources" if sources else "Web search unavailable - using model knowledge")

        await add_task_event(task_id, "Analyzing and writing report")
        context = "\n\n".join(f"[{i+1}] {s['title']}\n{s['url']}\n{s['snippet']}" for i, s in enumerate(sources))
        sys_p = (
            "You are NOVA's research agent. Write a clear, well-structured plain-text report "
            "with short headings and bullet points. Cite sources as [n] where relevant. Be factual and concise."
        )
        user_p = f"Research request: {prompt}"
        if context:
            user_p += f"\n\nWeb search results:\n{context}"
        report, used = await call_llm(
            [{"role": "system", "content": sys_p}, {"role": "user", "content": user_p}], settings
        )

        finished = datetime.now(timezone.utc).isoformat()
        await db.tasks.update_one({"task_id": task_id}, {"$set": {
            "status": "COMPLETED", "completed_at": finished, "result": report,
            "sources": sources, "model_used": f"{used['provider']} · {used['model']}",
        }})
        await add_task_event(task_id, "Report ready")
        await db.notifications.insert_one({
            "notification_id": f"ntf_{uuid.uuid4().hex[:8]}", "user_id": user_id,
            "text": f"Research completed: {prompt[:50]}", "level": "info", "created_at": finished,
        })
    except Exception as e:
        logger.error(f"Research task {task_id} failed: {e}")
        finished = datetime.now(timezone.utc).isoformat()
        await db.tasks.update_one({"task_id": task_id}, {"$set": {"status": "FAILED", "error": str(e), "completed_at": finished}})
        await db.notifications.insert_one({
            "notification_id": f"ntf_{uuid.uuid4().hex[:8]}", "user_id": user_id,
            "text": f"Research failed: {prompt[:50]}", "level": "error", "created_at": finished,
        })


@api_router.post("/tasks/research")
async def create_research_task(input: ResearchInput, user: dict = Depends(get_current_user)):
    task_id = f"tsk_{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc).isoformat()
    task = {
        "task_id": task_id, "user_id": user["user_id"], "type": "research",
        "title": input.prompt[:60], "prompt": input.prompt, "status": "QUEUED",
        "created_at": now, "completed_at": None, "error": None,
        "result": None, "sources": [], "events": [],
    }
    await db.tasks.insert_one(dict(task))
    asyncio.create_task(run_research_task(task_id, user["user_id"], input.prompt))
    return task


@api_router.get("/tasks/{task_id}")
async def get_task(task_id: str, user: dict = Depends(get_current_user)):
    task = await db.tasks.find_one({"task_id": task_id, "user_id": user["user_id"]}, {"_id": 0})
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


# ==================== AUTOMATIONS ====================

class AutomationInput(BaseModel):
    prompt: str = Field(min_length=3, max_length=1000)
    schedule_type: str = Field(pattern="^(hourly|daily|weekly)$")
    run_at_utc: Optional[str] = Field(default=None, pattern="^([01][0-9]|2[0-3]):[0-5][0-9]$")
    weekday: Optional[int] = Field(default=None, ge=0, le=6)


def compute_next_run(schedule_type: str, run_at_utc: Optional[str], weekday: Optional[int]) -> datetime:
    now = datetime.now(timezone.utc)
    if schedule_type == "hourly":
        return now.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    h, m = map(int, (run_at_utc or "08:00").split(":"))
    candidate = now.replace(hour=h, minute=m, second=0, microsecond=0)
    if schedule_type == "daily":
        if candidate <= now:
            candidate += timedelta(days=1)
        return candidate
    wd = weekday if weekday is not None else 0
    candidate += timedelta(days=(wd - candidate.weekday()) % 7)
    if candidate <= now:
        candidate += timedelta(days=7)
    return candidate


async def run_automation(auto: dict):
    task_id = f"tsk_{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc).isoformat()
    await db.tasks.insert_one({
        "task_id": task_id, "user_id": auto["user_id"], "type": "automation",
        "title": auto["prompt"][:60], "prompt": auto["prompt"], "status": "QUEUED",
        "created_at": now, "completed_at": None, "error": None,
        "result": None, "sources": [], "events": [], "automation_id": auto["automation_id"],
    })
    await run_research_task(task_id, auto["user_id"], auto["prompt"])


async def automation_loop():
    while True:
        try:
            now_iso = datetime.now(timezone.utc).isoformat()
            due = await db.automations.find({"status": "active", "next_run_at": {"$lte": now_iso}}, {"_id": 0}).to_list(20)
            for auto in due:
                next_run = compute_next_run(auto["schedule_type"], auto.get("run_at_utc"), auto.get("weekday"))
                await db.automations.update_one(
                    {"automation_id": auto["automation_id"]},
                    {"$set": {"last_run_at": now_iso, "next_run_at": next_run.isoformat()}},
                )
                asyncio.create_task(run_automation(auto))
        except Exception as e:
            logger.error(f"Automation loop error: {e}")
        await asyncio.sleep(60)


@api_router.get("/automations")
async def list_automations(user: dict = Depends(get_current_user)):
    return await db.automations.find({"user_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)


@api_router.post("/automations")
async def create_automation(input: AutomationInput, user: dict = Depends(get_current_user)):
    if input.schedule_type in ("daily", "weekly") and not input.run_at_utc:
        raise HTTPException(status_code=422, detail="run_at_utc is required for daily/weekly schedules")
    now = datetime.now(timezone.utc).isoformat()
    auto = {
        "automation_id": f"auto_{uuid.uuid4().hex[:10]}", "user_id": user["user_id"],
        "prompt": input.prompt, "schedule_type": input.schedule_type,
        "run_at_utc": input.run_at_utc, "weekday": input.weekday,
        "status": "active", "created_at": now, "last_run_at": None,
        "next_run_at": compute_next_run(input.schedule_type, input.run_at_utc, input.weekday).isoformat(),
    }
    await db.automations.insert_one(dict(auto))
    return auto


@api_router.post("/automations/{automation_id}/toggle")
async def toggle_automation(automation_id: str, user: dict = Depends(get_current_user)):
    auto = await db.automations.find_one({"automation_id": automation_id, "user_id": user["user_id"]}, {"_id": 0})
    if not auto:
        raise HTTPException(status_code=404, detail="Automation not found")
    new_status = "paused" if auto["status"] == "active" else "active"
    update = {"status": new_status}
    if new_status == "active":
        update["next_run_at"] = compute_next_run(auto["schedule_type"], auto.get("run_at_utc"), auto.get("weekday")).isoformat()
    await db.automations.update_one({"automation_id": automation_id}, {"$set": update})
    return {**auto, **update}


@api_router.delete("/automations/{automation_id}")
async def delete_automation(automation_id: str, user: dict = Depends(get_current_user)):
    result = await db.automations.delete_one({"automation_id": automation_id, "user_id": user["user_id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Automation not found")
    return {"status": "deleted"}


@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.login_attempts.create_index("identifier")
    await db.user_sessions.create_index("session_token")
    await seed_admin()
    asyncio.create_task(automation_loop())


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

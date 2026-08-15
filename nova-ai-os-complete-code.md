# NOVA AI OS — Complete Source Code (single-file bundle)
Stack: React 19 (CRA + craco + Tailwind + shadcn/ui) frontend, FastAPI + MongoDB (motor) backend.

## Backend Python deps
```
pip install fastapi uvicorn motor python-dotenv pydantic[email] resend bcrypt pyjwt httpx ddgs
```

## Frontend deps (yarn)
```
react react-dom react-router-dom axios framer-motion lucide-react react-icons sonner tailwindcss (+ shadcn/ui accordion & sonner components)
```

## Environment variables
```env
# ===== backend/.env.example (fill with YOUR keys) =====
MONGO_URL="mongodb://localhost:27017"
DB_NAME="nova_database"
CORS_ORIGINS="https://your-frontend-domain.com"
RESEND_API_KEY="re_XXXXXXXXXXXX"
SENDER_EMAIL="onboarding@resend.dev"
ADMIN_EMAIL="you@example.com"
ADMIN_PASSWORD="ChangeMe@123"
JWT_SECRET="generate-a-long-random-hex-string"
OPENROUTER_API_KEY="sk-or-v1-XXXXXXXXXXXX"
OPENROUTER_MODEL="openrouter/free"
NVIDIA_API_KEY="nvapi-XXXXXXXXXXXX"

# ===== frontend/.env.example =====
REACT_APP_BACKEND_URL="https://your-backend-domain.com"
```

Note: shadcn/ui stock components (accordion.jsx, sonner.tsx, etc. in src/components/ui/) are standard — install via shadcn CLI, not included here.

---

## FILE: backend/server.py

```python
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

```

---

## FILE: frontend/package.json

```json
{
  "name": "frontend",
  "version": "0.1.0",
  "private": true,
  "dependencies": {
    "@hookform/resolvers": "5.0.1",
    "@radix-ui/react-accordion": "1.2.8",
    "@radix-ui/react-alert-dialog": "1.1.11",
    "@radix-ui/react-aspect-ratio": "1.1.4",
    "@radix-ui/react-avatar": "1.1.7",
    "@radix-ui/react-checkbox": "1.2.3",
    "@radix-ui/react-collapsible": "1.1.8",
    "@radix-ui/react-context-menu": "2.2.12",
    "@radix-ui/react-dialog": "1.1.11",
    "@radix-ui/react-dropdown-menu": "2.1.12",
    "@radix-ui/react-hover-card": "1.1.11",
    "@radix-ui/react-label": "2.1.4",
    "@radix-ui/react-menubar": "1.1.12",
    "@radix-ui/react-navigation-menu": "1.2.10",
    "@radix-ui/react-popover": "1.1.11",
    "@radix-ui/react-progress": "1.1.4",
    "@radix-ui/react-radio-group": "1.3.4",
    "@radix-ui/react-scroll-area": "1.2.6",
    "@radix-ui/react-select": "2.2.2",
    "@radix-ui/react-separator": "1.1.4",
    "@radix-ui/react-slider": "1.3.2",
    "@radix-ui/react-slot": "1.2.0",
    "@radix-ui/react-switch": "1.2.2",
    "@radix-ui/react-tabs": "1.1.9",
    "@radix-ui/react-toast": "1.2.11",
    "@radix-ui/react-toggle": "1.1.6",
    "@radix-ui/react-toggle-group": "1.1.7",
    "@radix-ui/react-tooltip": "1.2.4",
    "@tanstack/react-query": "5.56.2",
    "axios": "1.18.0",
    "class-variance-authority": "0.7.1",
    "clsx": "2.1.1",
    "cmdk": "1.1.1",
    "cra-template": "1.2.0",
    "date-fns": "4.1.0",
    "dayjs": "1.11.13",
    "embla-carousel-react": "8.6.0",
    "framer-motion": "11.18.0",
    "input-otp": "1.4.2",
    "lodash": "4.18.1",
    "lucide-react": "0.516.0",
    "next-themes": "0.4.6",
    "react": "19.0.0",
    "react-day-picker": "8.10.1",
    "react-dom": "19.0.0",
    "react-hook-form": "7.56.2",
    "react-icons": "^5.7.0",
    "react-resizable-panels": "3.0.1",
    "react-router-dom": "7.15.0",
    "react-scripts": "5.0.1",
    "recharts": "3.6.0",
    "sonner": "2.0.3",
    "swr": "2.3.8",
    "tailwind-merge": "3.2.0",
    "tailwindcss-animate": "1.0.7",
    "vaul": "1.1.2",
    "zod": "3.24.4"
  },
  "scripts": {
    "start": "craco start",
    "build": "craco build",
    "test": "craco test"
  },
  "browserslist": {
    "production": [
      ">0.2%",
      "not dead",
      "not op_mini all"
    ],
    "development": [
      "last 1 chrome version",
      "last 1 firefox version",
      "last 1 safari version"
    ]
  },
  "devDependencies": {
    "@babel/plugin-proposal-private-property-in-object": "7.21.11",
    "@craco/craco": "7.1.0",
    "@emergentbase/visual-edits": "https://assets.emergent.sh/npm/emergentbase-visual-edits-1.0.13.tgz",
    "@eslint/js": "9.23.0",
    "@types/lodash": "4.17.24",
    "autoprefixer": "10.4.20",
    "dotenv": "16.4.5",
    "eslint": "9.23.0",
    "eslint-plugin-import": "2.31.0",
    "eslint-plugin-jsx-a11y": "6.10.2",
    "eslint-plugin-react": "7.37.4",
    "eslint-plugin-react-hooks": "5.2.0",
    "globals": "15.15.0",
    "postcss": "8.5.10",
    "tailwindcss": "3.4.17"
  },
  "resolutions": {
    "react-router": "7.15.1",
    "node-forge": "1.4.0",
    "fast-uri": "3.1.2",
    "flatted": "3.4.2",
    "qs": "6.15.2",
    "diff": "4.0.4",
    "follow-redirects": "1.16.0",
    "path-to-regexp": "0.1.13",
    "rollup": "2.80.0",
    "underscore": "1.13.8",
    "@babel/plugin-transform-modules-systemjs": "7.29.4",
    "@eslint/plugin-kit": "0.3.4",
    "shell-quote": "1.9.0",
    "jsonpath": "1.3.0",
    "nth-check": "2.0.1",
    "serialize-javascript": "7.0.5",
    "uuid": "11.1.1",
    "@tootallnate/once": "2.0.1",
    "webpack-dev-server": "5.2.6",
    "resolve-url-loader": "5.0.0",
    "**/resolve-url-loader/postcss": "8.5.10",
    "**/axios/form-data": "4.0.6",
    "**/jsdom/form-data": "3.0.5",
    "**/postcss-svgo/svgo": "2.8.1",
    "**/webpack-dev-server/ws": "8.21.0",
    "**/postcss-load-config/yaml": "2.8.3",
    "**/cosmiconfig/yaml": "1.10.3",
    "**/cssnano/yaml": "1.10.3",
    "**/eslint/js-yaml": "4.3.0",
    "**/@eslint/eslintrc/js-yaml": "4.3.0",
    "**/svgo/js-yaml": "3.15.0",
    "**/@istanbuljs/load-nyc-config/js-yaml": "3.15.0",
    "**/css-loader/postcss": "8.5.10",
    "**/css-minimizer-webpack-plugin/postcss": "8.5.10",
    "**/react-scripts/postcss": "8.5.10",
    "**/filelist/minimatch": "5.1.8",
    "**/anymatch/picomatch": "2.3.2",
    "**/micromatch/picomatch": "2.3.2",
    "**/readdirp/picomatch": "2.3.2",
    "**/jest-util/picomatch": "2.3.2",
    "**/tinyglobby/picomatch": "4.0.4",
    "http-proxy-middleware": "2.0.10"
  },
  "packageManager": "yarn@1.22.22+sha512.a6b2f7906b721bba3d67d4aff083df04dad64c399707841b7acf00f6b133b7ac24255f2652fa22ae3534329dc6180534e98d17432037ff6fd140556e2bb3137e"
}

```

---

## FILE: frontend/tailwind.config.js

```javascript
/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: ["class"],
    content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html"
  ],
  theme: {
    extend: {
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)'
      },
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))'
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))'
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))'
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))'
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))'
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))'
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))'
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))'
        }
      },
      keyframes: {
        'accordion-down': {
          from: {
            height: '0'
          },
          to: {
            height: 'var(--radix-accordion-content-height)'
          }
        },
        'accordion-up': {
          from: {
            height: 'var(--radix-accordion-content-height)'
          },
          to: {
            height: '0'
          }
        }
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out'
      }
    }
  },
  plugins: [require("tailwindcss-animate")],
};
```

---

## FILE: frontend/src/index.js

```javascript
import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/index.css";
import App from "@/App";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
  },
});

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);

```

---

## FILE: frontend/src/index.css

```css
@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap');

@tailwind base;
@tailwind components;
@tailwind utilities;

html {
    scroll-behavior: smooth;
}

body {
    margin: 0;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    background-color: #050505;
}

code {
    font-family: 'JetBrains Mono', Menlo, Monaco, Consolas, monospace;
}

@layer base {
    :root {
        --background: 0 0% 2%;
        --foreground: 0 0% 98%;
        --card: 0 0% 6.7%;
        --card-foreground: 0 0% 98%;
        --popover: 0 0% 4%;
        --popover-foreground: 0 0% 98%;
        --primary: 0 0% 98%;
        --primary-foreground: 0 0% 4%;
        --secondary: 0 0% 10%;
        --secondary-foreground: 0 0% 98%;
        --muted: 0 0% 10%;
        --muted-foreground: 0 0% 64%;
        --accent: 0 0% 12%;
        --accent-foreground: 0 0% 98%;
        --destructive: 0 62.8% 30.6%;
        --destructive-foreground: 0 0% 98%;
        --border: 0 0% 100% / 0.08;
        --input: 0 0% 100% / 0.12;
        --ring: 0 0% 83.1%;
        --radius: 0.25rem;
    }
}

@layer base {
    * {
        @apply border-border;
    }
    body {
        @apply bg-background text-foreground;
    }
    ::selection {
        background: #ffffff;
        color: #050505;
    }
}

@layer base {
    [data-debug-wrapper="true"] {
        display: contents !important;
    }

    [data-debug-wrapper="true"] > * {
        margin-left: inherit;
        margin-right: inherit;
        margin-top: inherit;
        margin-bottom: inherit;
        padding-left: inherit;
        padding-right: inherit;
        padding-top: inherit;
        padding-bottom: inherit;
        column-gap: inherit;
        row-gap: inherit;
        gap: inherit;
        border-left-width: inherit;
        border-right-width: inherit;
        border-top-width: inherit;
        border-bottom-width: inherit;
        border-left-style: inherit;
        border-right-style: inherit;
        border-top-style: inherit;
        border-bottom-style: inherit;
        border-left-color: inherit;
        border-right-color: inherit;
        border-top-color: inherit;
        border-bottom-color: inherit;
    }
}

```

---

## FILE: frontend/src/App.js

```javascript
import "@/App.css";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import Landing from "@/pages/Landing";
import AuthPage from "@/pages/AuthPage";
import Dashboard from "@/pages/Dashboard";
import { AuthProvider } from "@/context/AuthContext";
import { AuthCallback } from "@/components/auth/AuthCallback";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";

function AppRouter() {
  const location = useLocation();
  // Detect OAuth callback synchronously during render (must use useLocation().hash)
  if (location.hash?.includes("session_id=")) return <AuthCallback />;
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
      <Toaster position="bottom-right" theme="dark" />
    </BrowserRouter>
  );
}

export default App;

```

---

## FILE: frontend/src/App.css

```css
.font-heading {
    font-family: 'Outfit', sans-serif;
}

.font-mono-tech {
    font-family: 'JetBrains Mono', monospace;
}

.nova-orb {
    position: relative;
    width: 220px;
    height: 220px;
    border-radius: 50%;
    background: radial-gradient(circle at 50% 40%, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.06) 45%, transparent 70%);
    animation: orb-pulse 4s ease-in-out infinite;
}

.nova-orb::before {
    content: '';
    position: absolute;
    inset: 30%;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 255, 255, 0.85) 0%, rgba(255, 255, 255, 0.15) 60%, transparent 100%);
    filter: blur(6px);
}

.nova-orb::after {
    content: '';
    position: absolute;
    inset: -1px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.12);
}

@keyframes orb-pulse {
    0%, 100% {
        transform: scale(1);
        opacity: 0.9;
    }
    50% {
        transform: scale(1.05);
        opacity: 1;
    }
}

.orb-ring {
    position: absolute;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.08);
    animation: ring-expand 6s ease-in-out infinite;
}

@keyframes ring-expand {
    0%, 100% {
        transform: scale(1);
        opacity: 0.6;
    }
    50% {
        transform: scale(1.12);
        opacity: 0.2;
    }
}

.grid-bg {
    background-image:
        linear-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255, 255, 255, 0.03) 1px, transparent 1px);
    background-size: 64px 64px;
}

.hero-glow {
    background: radial-gradient(ellipse 60% 45% at 50% 0%, rgba(255, 255, 255, 0.07) 0%, transparent 70%);
}

.card-hover {
    transition: transform 0.25s ease, border-color 0.25s ease, background-color 0.25s ease;
}

.card-hover:hover {
    transform: translateY(-2px);
    border-color: rgba(255, 255, 255, 0.2);
}

.status-dot {
    animation: dot-blink 2s ease-in-out infinite;
}

@keyframes dot-blink {
    0%, 100% {
        opacity: 1;
    }
    50% {
        opacity: 0.35;
    }
}

.marquee-track {
    animation: marquee 32s linear infinite;
}

@keyframes marquee {
    0% {
        transform: translateX(0);
    }
    100% {
        transform: translateX(-50%);
    }
}

```

---

## FILE: frontend/src/lib/api.js

```javascript
import axios from "axios";

const api = axios.create({
  baseURL: `${process.env.REACT_APP_BACKEND_URL}/api`,
  withCredentials: true,
});

const NO_RETRY = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/session", "/auth/logout"];

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const original = error.config;
    const skip = NO_RETRY.some((p) => original?.url?.includes(p));
    if (error.response?.status === 401 && original && !original._retry && !skip) {
      original._retry = true;
      try {
        await api.post("/auth/refresh");
        return api(original);
      } catch (e) {
        // refresh failed, fall through
      }
    }
    return Promise.reject(error);
  }
);

export default api;

```

---

## FILE: frontend/src/context/AuthContext.jsx

```jsx
import { createContext, useContext, useState, useEffect, useCallback } from "react";
import api from "@/lib/api";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  // null = checking, false = not authenticated, object = authenticated
  const [user, setUser] = useState(null);

  const checkAuth = useCallback(async () => {
    try {
      const { data } = await api.get("/auth/me");
      setUser(data);
    } catch {
      setUser(false);
    }
  }, []);

  useEffect(() => {
    // CRITICAL: If returning from OAuth callback, skip the /me check.
    // AuthCallback will exchange the session_id and establish the session first.
    if (window.location.hash?.includes("session_id=")) {
      setUser(false);
      return;
    }
    checkAuth();
  }, [checkAuth]);

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch (e) {
      // ignore
    }
    setUser(false);
  };

  return <AuthContext.Provider value={{ user, setUser, logout }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);

```

---

## FILE: frontend/src/pages/Landing.jsx

```jsx
import { Header } from "@/components/landing/Header";
import { Hero } from "@/components/landing/Hero";
import { Showcase } from "@/components/landing/Showcase";
import { Features } from "@/components/landing/Features";
import { Architecture } from "@/components/landing/Architecture";
import { Integrations } from "@/components/landing/Integrations";
import { Pricing } from "@/components/landing/Pricing";
import { Faq } from "@/components/landing/Faq";
import { Footer } from "@/components/landing/Footer";

export default function Landing() {
  return (
    <div className="bg-[#050505] text-white min-h-screen" data-testid="landing-page">
      <Header />
      <main>
        <Hero />
        <Showcase />
        <Features />
        <Architecture />
        <Integrations />
        <Pricing />
        <Faq />
      </main>
      <Footer />
    </div>
  );
}

```

---

## FILE: frontend/src/pages/AuthPage.jsx

```jsx
import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { FaGoogle } from "react-icons/fa6";
import { Loader2 } from "lucide-react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

function formatApiErrorDetail(detail) {
  if (detail == null) return "Something went wrong. Please try again.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail.map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e))).filter(Boolean).join(" ");
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

const inputCls =
  "w-full bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow";

export default function AuthPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user && user !== false) navigate("/dashboard", { replace: true });
  }, [user, navigate]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const url = mode === "login" ? "/auth/login" : "/auth/register";
      const payload = mode === "login" ? { email: form.email, password: form.password } : form;
      const { data } = await api.post(url, payload);
      setUser(data);
      navigate("/dashboard");
    } catch (err) {
      setError(formatApiErrorDetail(err.response?.data?.detail) || "Request failed");
    } finally {
      setBusy(false);
    }
  };

  const loginWithGoogle = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white grid-bg flex items-center justify-center px-6" data-testid="auth-page">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-10" data-testid="auth-logo">
          <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
          <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
        </Link>

        <div className="border border-white/10 bg-[#0A0A0A] rounded-sm p-8">
          <div className="flex border border-white/10 rounded-sm mb-8 font-mono-tech text-xs">
            <button
              onClick={() => { setMode("login"); setError(""); }}
              data-testid="auth-tab-login"
              className={`flex-1 py-2.5 transition-colors ${mode === "login" ? "bg-white text-black" : "text-white/50 hover:text-white"}`}
            >
              SIGN IN
            </button>
            <button
              onClick={() => { setMode("register"); setError(""); }}
              data-testid="auth-tab-register"
              className={`flex-1 py-2.5 transition-colors ${mode === "register" ? "bg-white text-black" : "text-white/50 hover:text-white"}`}
            >
              CREATE ACCOUNT
            </button>
          </div>

          <form onSubmit={submit} className="space-y-4" data-testid="auth-form">
            {mode === "register" && (
              <input type="text" required placeholder="Your name" value={form.name} onChange={set("name")} className={inputCls} data-testid="auth-name-input" />
            )}
            <input type="email" required placeholder="you@domain.com" value={form.email} onChange={set("email")} className={inputCls} data-testid="auth-email-input" />
            <input type="password" required minLength={6} placeholder="Password (min 6 characters)" value={form.password} onChange={set("password")} className={inputCls} data-testid="auth-password-input" />
            {error && (
              <p className="text-sm text-red-400" data-testid="auth-error">{error}</p>
            )}
            <button
              type="submit"
              disabled={busy}
              data-testid="auth-submit-button"
              className="w-full inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-60 transition-colors"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : mode === "login" ? "Sign In" : "Create Account"}
            </button>
          </form>

          <div className="flex items-center gap-3 my-6">
            <span className="flex-1 h-px bg-white/10" />
            <span className="font-mono-tech text-[10px] text-white/35">OR</span>
            <span className="flex-1 h-px bg-white/10" />
          </div>

          <button
            onClick={loginWithGoogle}
            data-testid="google-login-button"
            className="w-full inline-flex items-center justify-center gap-3 border border-white/20 text-sm text-white px-6 py-3 rounded-sm hover:bg-white/10 transition-colors"
          >
            <FaGoogle size={14} /> Continue with Google
          </button>
        </div>

        <p className="mt-6 text-center font-mono-tech text-[11px] text-white/35">
          Your workspace lives in the cloud. Log in from any device.
        </p>
      </div>
    </div>
  );
}

```

---

## FILE: frontend/src/pages/Dashboard.jsx

```jsx
import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { MessageSquare, ListTodo, Brain, Laptop, LogOut, Clock, Settings } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ChatPanel } from "@/components/dashboard/ChatPanel";
import { TasksPanel } from "@/components/dashboard/TasksPanel";
import { MemoryPanel } from "@/components/dashboard/MemoryPanel";
import { DevicesPanel } from "@/components/dashboard/DevicesPanel";
import { AwayPanel } from "@/components/dashboard/AwayPanel";
import { AutomationsPanel } from "@/components/dashboard/AutomationsPanel";
import { SettingsPanel } from "@/components/dashboard/SettingsPanel";

const tabs = [
  { id: "chat", label: "NOVA Chat", icon: MessageSquare },
  { id: "tasks", label: "Tasks", icon: ListTodo },
  { id: "automations", label: "Automations", icon: Clock },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "devices", label: "Devices", icon: Laptop },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("chat");

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <div className="h-screen bg-[#050505] text-white flex flex-col" data-testid="dashboard-page">
      <header className="h-14 border-b border-white/10 flex items-center justify-between px-4 sm:px-6 shrink-0">
        <Link to="/" className="flex items-center gap-2.5" data-testid="dashboard-logo">
          <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
          <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
        </Link>
        <div className="flex items-center gap-4">
          <span className="font-mono-tech text-xs text-white/50 hidden sm:block" data-testid="dashboard-user-email">
            {user?.email}
          </span>
          <button
            onClick={handleLogout}
            data-testid="logout-button"
            className="flex items-center gap-2 text-sm text-white/60 hover:text-white transition-colors"
          >
            <LogOut size={15} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <aside className="w-14 lg:w-56 border-r border-white/10 flex flex-col py-4 shrink-0" data-testid="dashboard-sidebar">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              data-testid={`sidebar-tab-${t.id}`}
              className={`flex items-center gap-3 px-4 lg:px-5 py-3 text-sm transition-colors ${
                tab === t.id ? "text-white bg-white/5 border-r-2 border-white" : "text-white/50 hover:text-white"
              }`}
            >
              <t.icon size={17} className="shrink-0" />
              <span className="hidden lg:inline">{t.label}</span>
            </button>
          ))}
        </aside>

        <main className="flex-1 overflow-hidden flex flex-col">
          <AwayPanel />
          {tab === "chat" && <ChatPanel />}
          {tab === "tasks" && <TasksPanel />}
          {tab === "automations" && <AutomationsPanel />}
          {tab === "memory" && <MemoryPanel />}
          {tab === "devices" && <DevicesPanel />}
          {tab === "settings" && <SettingsPanel />}
        </main>
      </div>
    </div>
  );
}

```

---

## FILE: frontend/src/components/auth/AuthCallback.jsx

```jsx
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

// REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH

export const AuthCallback = () => {
  const hasProcessed = useRef(false);
  const { setUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (hasProcessed.current) return;
    hasProcessed.current = true;

    const sessionId = new URLSearchParams(window.location.hash.substring(1)).get("session_id");
    (async () => {
      try {
        const { data } = await api.post("/auth/session", { session_id: sessionId });
        window.history.replaceState(null, "", window.location.pathname);
        setUser(data);
        navigate("/dashboard", { replace: true, state: { user: data } });
      } catch {
        navigate("/auth", { replace: true });
      }
    })();
  }, [navigate, setUser]);

  return (
    <div className="min-h-screen bg-[#050505] flex flex-col items-center justify-center gap-4" data-testid="auth-callback-loading">
      <Loader2 className="animate-spin text-white/60" size={26} />
      <p className="font-mono-tech text-xs tracking-[0.2em] text-white/40">SIGNING YOU IN</p>
    </div>
  );
};

```

---

## FILE: frontend/src/components/auth/ProtectedRoute.jsx

```jsx
import { Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();

  if (user === null) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center" data-testid="auth-loading">
        <Loader2 className="animate-spin text-white/50" size={24} />
      </div>
    );
  }
  if (user === false) return <Navigate to="/auth" replace />;
  return children;
};

```

---

## FILE: frontend/src/components/landing/Header.jsx

```jsx
import { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";

const links = [
  { label: "Product", href: "#showcase" },
  { label: "Features", href: "#features" },
  { label: "Architecture", href: "#architecture" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
];

export const Header = () => {
  const [open, setOpen] = useState(false);

  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-[#050505]/80 border-b border-white/10"
      data-testid="site-header"
    >
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <a href="#top" className="flex items-center gap-2.5" data-testid="header-logo">
          <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
          <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
        </a>

        <nav className="hidden md:flex items-center gap-8">
          {links.map((l) => (
            <a
              key={l.label}
              href={l.href}
              data-testid={`nav-link-${l.label.toLowerCase()}`}
              className="text-sm text-white/60 hover:text-white transition-colors"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <Link
            to="/auth"
            data-testid="header-signin-link"
            className="hidden sm:inline text-sm text-white/60 hover:text-white transition-colors"
          >
            Sign In
          </Link>
          <a
            href="#waitlist"
            data-testid="header-waitlist-cta"
            className="hidden sm:inline-flex items-center bg-white text-black text-sm font-medium px-5 py-2 rounded-sm hover:bg-white/85 transition-colors"
          >
            Join Waitlist
          </a>
          <button
            className="md:hidden text-white/70"
            onClick={() => setOpen(!open)}
            data-testid="mobile-menu-toggle"
            aria-label="Toggle menu"
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="md:hidden border-t border-white/10 bg-[#050505] px-6 py-4 flex flex-col gap-4" data-testid="mobile-menu">
          {links.map((l) => (
            <a
              key={l.label}
              href={l.href}
              onClick={() => setOpen(false)}
              className="text-sm text-white/70 hover:text-white transition-colors"
            >
              {l.label}
            </a>
          ))}
          <a href="#waitlist" onClick={() => setOpen(false)} className="text-sm font-medium text-white">
            Join Waitlist →
          </a>
        </nav>
      )}
    </header>
  );
};

```

---

## FILE: frontend/src/components/landing/Hero.jsx

```jsx
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import axios from "axios";
import { WaitlistForm } from "@/components/landing/WaitlistForm";

export const Hero = () => {
  const [count, setCount] = useState(null);

  useEffect(() => {
    axios
      .get(`${process.env.REACT_APP_BACKEND_URL}/api/waitlist/count`)
      .then((r) => setCount(r.data.count))
      .catch(() => {});
  }, []);

  return (
    <section id="top" className="relative overflow-hidden grid-bg" data-testid="hero-section">
      <div className="absolute inset-0 hero-glow pointer-events-none" />
      <img
        src="https://images.unsplash.com/photo-1709625862266-014ef072fd93?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjY2NzV8MHwxfHNlYXJjaHwyfHxhYnN0cmFjdCUyMGRhcmslMjB0ZWNofGVufDB8fHx8MTc4Njc4MzY1M3ww&ixlib=rb-4.1.0&q=85"
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-10 mix-blend-screen pointer-events-none"
      />

      <div className="relative max-w-7xl mx-auto px-6 pt-36 pb-24 lg:pt-44 lg:pb-32 grid lg:grid-cols-12 gap-16 items-center">
        <motion.div
          className="lg:col-span-7"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: "easeOut" }}
        >
          <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-6 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 status-dot" />
            ALWAYS-ON AUTONOMOUS AGENT PLATFORM
          </p>
          <h1 className="font-heading font-light text-4xl sm:text-5xl lg:text-6xl tracking-tighter leading-[1.05]">
            Your personal AI
            <br />
            operating system.
            <br />
            <span className="text-white/40">Running even when you're not.</span>
          </h1>
          <p className="mt-8 text-base leading-relaxed text-white/60 max-w-xl">
            NOVA plans, researches, executes and automates on an always-on cloud backend.
            Close your laptop — tasks keep running. Log back in from any device and pick
            up exactly where the agent left off.
          </p>

          <div id="waitlist" className="mt-10 scroll-mt-28">
            <WaitlistForm />
            {count !== null && count > 0 && (
              <p className="mt-4 font-mono-tech text-xs text-white/50 flex items-center gap-2" data-testid="waitlist-counter">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 status-dot" />
                {count} builder{count === 1 ? "" : "s"} already waiting
              </p>
            )}
          </div>

          <div className="mt-12 flex flex-wrap gap-x-10 gap-y-4 font-mono-tech text-xs text-white/40">
            <span>● VPS-NATIVE EXECUTION</span>
            <span>● BACKGROUND TASK ENGINE</span>
            <span>● MULTI-CHANNEL GATEWAY</span>
          </div>
        </motion.div>

        <motion.div
          className="lg:col-span-5 hidden lg:flex items-center justify-center"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.2, ease: "easeOut" }}
        >
          <div className="relative flex items-center justify-center" data-testid="jarvis-orb">
            <div className="orb-ring w-[340px] h-[340px]" />
            <div className="orb-ring w-[420px] h-[420px]" style={{ animationDelay: "1.5s" }} />
            <div className="nova-orb" />
            <span className="absolute -bottom-10 font-mono-tech text-xs tracking-[0.3em] text-white/40">
              STATE: IDLE
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

```

---

## FILE: frontend/src/components/landing/WaitlistForm.jsx

```jsx
import { useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { ArrowRight, Check, Loader2 } from "lucide-react";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export const WaitlistForm = () => {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    try {
      await axios.post(`${API}/waitlist`, { email });
      setDone(true);
      toast.success("You're on the waitlist. We'll be in touch.");
    } catch (err) {
      if (err.response?.status === 409) {
        toast.info("This email is already on the waitlist.");
      } else if (err.response?.status === 422) {
        toast.error("Please enter a valid email address.");
      } else {
        toast.error("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <div
        className="flex items-center gap-3 border border-white/15 bg-white/5 rounded-sm px-5 py-3.5 max-w-md"
        data-testid="waitlist-success-message"
      >
        <Check size={16} className="text-emerald-400" />
        <span className="text-sm text-white/80 font-mono-tech">ACCESS REQUEST RECEIVED</span>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col sm:flex-row gap-3 max-w-md" data-testid="waitlist-form">
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@domain.com"
        data-testid="waitlist-email-input"
        className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
      />
      <button
        type="submit"
        disabled={loading}
        data-testid="waitlist-submit-button"
        className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-60 transition-colors"
      >
        {loading ? <Loader2 size={15} className="animate-spin" /> : <>Request Access <ArrowRight size={15} /></>}
      </button>
    </form>
  );
};

```

---

## FILE: frontend/src/components/landing/Showcase.jsx

```jsx
import { motion } from "framer-motion";
import { Check, Loader2, Circle, WifiOff } from "lucide-react";

const steps = [
  { label: "Understanding request", state: "done" },
  { label: "Planning · 4 subtasks created", state: "done" },
  { label: "Searching web · 18 sources", state: "done" },
  { label: "Reading sources", state: "done" },
  { label: "Analyzing findings", state: "running" },
  { label: "Creating report", state: "pending" },
  { label: "Sending to Telegram @ 20:00", state: "pending" },
];

const StepIcon = ({ state }) => {
  if (state === "done") return <Check size={13} className="text-emerald-400" />;
  if (state === "running") return <Loader2 size={13} className="text-white animate-spin" />;
  return <Circle size={11} className="text-white/25" />;
};

export const Showcase = () => {
  return (
    <section id="showcase" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="showcase-section">
      <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12 items-start">
        <div className="lg:col-span-5">
          <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">01 / ALWAYS-ON</p>
          <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium">
            Close the browser.
            <br />
            <span className="text-white/40">The task doesn't care.</span>
          </h2>
          <p className="mt-6 text-base leading-relaxed text-white/60">
            Every task runs on NOVA's cloud core, not in your tab. Queue a 30-minute research
            job, shut your laptop, and come back to a finished report — with the full plan,
            tool calls and sources logged.
          </p>
          <div className="mt-8 border border-white/10 rounded-sm p-5 bg-[#0A0A0A]" data-testid="offline-callout">
            <div className="flex items-center gap-2 font-mono-tech text-xs text-white/50 mb-3">
              <WifiOff size={13} />
              YOUR DEVICE: OFFLINE
            </div>
            <div className="font-mono-tech text-xs space-y-1.5">
              <p className="text-white/70">CLOUD TASK <span className="text-emerald-400">→ CONTINUE</span></p>
              <p className="text-white/70">DEVICE TASK <span className="text-amber-400">→ WAITING_FOR_DEVICE</span></p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="border border-white/10 rounded-sm bg-[#0A0A0A] overflow-hidden" data-testid="task-terminal">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#111111]">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
              </div>
              <span className="font-mono-tech text-xs text-white/50">nova://tasks/tsk_8f2a</span>
              <span className="font-mono-tech text-[10px] px-2 py-0.5 border border-white/20 rounded-sm text-white/70">RUNNING</span>
            </div>
            <div className="p-5 font-mono-tech text-sm">
              <p className="text-white/40 text-xs mb-4">
                &gt; "Research today's AI news, create a summary, save it to my workspace and send it to Telegram at 8 PM."
              </p>
              <div className="space-y-3">
                {steps.map((s, i) => (
                  <motion.div
                    key={s.label}
                    className="flex items-center gap-3"
                    initial={{ opacity: 0, x: -8 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.12, duration: 0.4 }}
                  >
                    <StepIcon state={s.state} />
                    <span className={s.state === "pending" ? "text-white/30" : s.state === "running" ? "text-white" : "text-white/70"}>
                      {s.label}
                    </span>
                  </motion.div>
                ))}
              </div>
              <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-white/40">
                <span>elapsed 12m 41s</span>
                <span className="text-white/60">browser session: <span className="text-white/30 line-through">disconnected</span> · task unaffected</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

```

---

## FILE: frontend/src/components/landing/Features.jsx

```jsx
import { motion } from "framer-motion";
import {
  Infinity as InfinityIcon, Brain, GitBranch, TerminalSquare,
  Laptop, Mic, Clock, ShieldCheck, Route,
} from "lucide-react";

const features = [
  {
    icon: InfinityIcon,
    title: "Always-On Task Engine",
    desc: "Tasks live on the VPS with full lifecycle states — QUEUED, RUNNING, WAITING_APPROVAL, WAITING_FOR_DEVICE, COMPLETED. Browser disconnects never kill work.",
    span: "lg:col-span-8",
  },
  {
    icon: Brain,
    title: "Persistent Memory",
    desc: "Remembers preferences, facts, projects and decisions. Recall, search, update, forget — no context lost between sessions.",
    span: "lg:col-span-4",
  },
  {
    icon: GitBranch,
    title: "Subagents",
    desc: "Delegate to specialized research, coding and data agents. Run 10 workers in parallel, aggregate one report.",
    span: "lg:col-span-4",
  },
  {
    icon: TerminalSquare,
    title: "Sandboxed Tools",
    desc: "Terminal, files, browser and web tools execute in isolated containers with CPU, memory and network limits. Never raw on the host.",
    span: "lg:col-span-4",
  },
  {
    icon: Route,
    title: "Model Router",
    desc: "Bring any provider — OpenAI-compatible, Anthropic, Gemini, OpenRouter, local. Primary → fallback → second fallback, per task type.",
    span: "lg:col-span-4",
  },
  {
    icon: Laptop,
    title: "Device Network",
    desc: "Optional device agents let NOVA reach your laptop's terminal, files and apps — only when online, only with permission. Offline tasks queue honestly.",
    span: "lg:col-span-4",
  },
  {
    icon: Clock,
    title: "Automations",
    desc: "\"Every morning at 8, check AI jobs and send me the important ones.\" One-time, cron, or conditional monitoring.",
    span: "lg:col-span-4",
  },
  {
    icon: ShieldCheck,
    title: "Human Approval",
    desc: "Destructive commands, bulk messages and financial actions pause for your explicit approve / deny.",
    span: "lg:col-span-4",
  },
  {
    icon: Mic,
    title: "Jarvis Mode",
    desc: "Speak to NOVA from the browser. Push-to-talk or hands-free, with live agent states: LISTENING, THINKING, WORKING, SPEAKING.",
    span: "lg:col-span-12 lg:flex-row lg:items-center lg:gap-12",
  },
];

export const Features = () => {
  return (
    <section id="features" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="features-section">
      <div className="max-w-7xl mx-auto px-6">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">02 / CAPABILITIES</p>
        <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium max-w-2xl">
          Not a chatbot. <span className="text-white/40">An operating environment for autonomous work.</span>
        </h2>

        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
          {features.map((f, i) => (
            <motion.div
              key={f.title}
              className={`card-hover border border-white/10 bg-[#111111] rounded-sm p-6 flex flex-col gap-4 ${f.span}`}
              data-testid={`feature-card-${i}`}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: (i % 3) * 0.08, duration: 0.45 }}
            >
              <f.icon size={20} className="text-white/70 shrink-0" />
              <div>
                <h3 className="font-heading text-lg font-medium">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/55">{f.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

```

---

## FILE: frontend/src/components/landing/Architecture.jsx

```jsx
import { ArrowDown } from "lucide-react";

const layers = [
  { name: "USER", note: "any device, any browser" },
  { name: "WEB APPLICATION", note: "control interface only" },
  { name: "SECURE CONNECTION", note: "encrypted · authenticated" },
  { name: "VPS — ALWAYS ONLINE", note: "the permanent backend" },
  { name: "NOVA CORE", note: "sessions · routing · gateway" },
  { name: "AGENT ENGINE", note: "plan → tools → observe → act" },
];

const leaves = ["TOOLS", "MEMORY", "SKILLS", "AUTOMATIONS", "SUBAGENTS", "INTEGRATIONS"];

export const Architecture = () => {
  return (
    <section id="architecture" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="architecture-section">
      <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-12">
        <div className="lg:col-span-5">
          <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">03 / ARCHITECTURE</p>
          <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium">
            Your laptop is not the server.
          </h2>
          <p className="mt-6 text-base leading-relaxed text-white/60">
            The browser is just a window. All execution, memory and scheduling live on an
            always-on VPS. Turn off your machine, switch devices, travel — log back in and
            the same workspace, tasks and state are waiting.
          </p>
          <ul className="mt-8 space-y-3 font-mono-tech text-xs text-white/50">
            <li>→ Tasks survive browser restarts and device shutdowns</li>
            <li>→ Same state from every device you log in with</li>
            <li>→ Device-specific actions queue until the device returns</li>
            <li>→ Never fakes availability — honest task states, always</li>
          </ul>
        </div>

        <div className="lg:col-span-7">
          <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-6 sm:p-8" data-testid="architecture-diagram">
            <div className="flex flex-col items-stretch gap-1.5">
              {layers.map((l, i) => (
                <div key={l.name}>
                  <div className="border border-white/12 bg-[#111111] rounded-sm px-4 py-3 flex items-center justify-between card-hover">
                    <span className="font-mono-tech text-sm text-white/90">{l.name}</span>
                    <span className="font-mono-tech text-[10px] text-white/35 hidden sm:block">{l.note}</span>
                  </div>
                  {i < layers.length - 1 && (
                    <div className="flex justify-center py-1">
                      <ArrowDown size={12} className="text-white/25" />
                    </div>
                  )}
                </div>
              ))}
              <div className="flex justify-center py-1">
                <ArrowDown size={12} className="text-white/25" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {leaves.map((leaf) => (
                  <div key={leaf} className="border border-white/12 bg-[#0d0d0d] rounded-sm px-3 py-2.5 text-center">
                    <span className="font-mono-tech text-[11px] text-white/60">{leaf}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

```

---

## FILE: frontend/src/components/landing/Integrations.jsx

```jsx
import {
  FaTelegram, FaSlack, FaDiscord, FaGithub, FaGoogle, FaGitlab,
  FaSalesforce, FaMicrosoft, FaWhatsapp, FaEnvelope, FaPlug, FaServer,
} from "react-icons/fa6";
import { FaEnvelopeOpenText } from "react-icons/fa";

const items = [
  { icon: FaTelegram, name: "Telegram" },
  { icon: FaSlack, name: "Slack" },
  { icon: FaDiscord, name: "Discord" },
  { icon: FaWhatsapp, name: "WhatsApp" },
  { icon: FaEnvelopeOpenText, name: "Email" },
  { icon: FaGithub, name: "GitHub" },
  { icon: FaGitlab, name: "GitLab" },
  { icon: FaGoogle, name: "Google" },
  { icon: FaMicrosoft, name: "Microsoft" },
  { icon: FaSalesforce, name: "Salesforce" },
  { icon: FaServer, name: "MCP Servers" },
  { icon: FaPlug, name: "Webhooks" },
];

export const Integrations = () => {
  const doubled = [...items, ...items];
  return (
    <section className="py-20 border-t border-white/10 overflow-hidden" data-testid="integrations-section">
      <div className="max-w-7xl mx-auto px-6 mb-10">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-3">04 / GATEWAY</p>
        <h2 className="font-heading text-2xl sm:text-3xl tracking-tight font-medium">
          One agent. Every channel.
        </h2>
        <p className="mt-4 text-sm text-white/50 max-w-xl">
          A normalized message gateway means NOVA doesn't care where the message came from —
          Telegram, Slack, Discord, email, web or MCP tool calls.
        </p>
      </div>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#050505] to-transparent z-10 pointer-events-none" />
        <div className="absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#050505] to-transparent z-10 pointer-events-none" />
        <div className="flex marquee-track w-max" data-testid="integrations-marquee">
          {doubled.map((it, i) => (
            <div
              key={`${it.name}-${i}`}
              className="flex items-center gap-3 border border-white/10 bg-[#0A0A0A] rounded-sm px-6 py-4 mx-2 shrink-0"
            >
              <it.icon size={18} className="text-white/60" />
              <span className="font-mono-tech text-xs text-white/60">{it.name}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

```

---

## FILE: frontend/src/components/landing/Pricing.jsx

```jsx
import { Check } from "lucide-react";

const plans = [
  {
    name: "FREE",
    price: "$0",
    period: "/mo",
    tagline: "Try the agent core",
    features: ["1 workspace", "Bring your own API keys", "50 tasks / month", "Basic memory", "Web chat only"],
    cta: "Join Waitlist",
    featured: false,
  },
  {
    name: "STARTER",
    price: "$12",
    period: "/mo",
    tagline: "For daily personal use",
    features: ["Everything in Free", "500 tasks / month", "5 automations", "Telegram + email channels", "Skills library"],
    cta: "Join Waitlist",
    featured: false,
  },
  {
    name: "PRO",
    price: "$39",
    period: "/mo",
    tagline: "For power users & builders",
    features: ["Everything in Starter", "Unlimited tasks", "Unlimited automations", "Subagents & parallel workers", "Device agents", "All channels + MCP"],
    cta: "Join Waitlist",
    featured: true,
  },
  {
    name: "BUSINESS",
    price: "Custom",
    period: "",
    tagline: "Teams & organizations",
    features: ["Everything in Pro", "Organizations & roles", "Audit logs & SSO", "Business integrations", "Priority support"],
    cta: "Contact Us",
    featured: false,
  },
];

export const Pricing = () => {
  return (
    <section id="pricing" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="pricing-section">
      <div className="max-w-7xl mx-auto px-6">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">05 / PLANS</p>
        <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium">
          Simple plans. <span className="text-white/40">Launch pricing.</span>
        </h2>

        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {plans.map((p) => (
            <div
              key={p.name}
              data-testid={`pricing-card-${p.name.toLowerCase()}`}
              className={`card-hover rounded-sm p-6 flex flex-col border ${
                p.featured
                  ? "bg-white text-black border-white"
                  : "bg-[#111111] border-white/10 text-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-xs tracking-[0.2em]">{p.name}</span>
                {p.featured && (
                  <span className="font-mono-tech text-[10px] px-2 py-0.5 bg-black text-white rounded-sm">POPULAR</span>
                )}
              </div>
              <div className="mt-5 flex items-baseline gap-1">
                <span className="font-heading text-3xl font-medium">{p.price}</span>
                <span className={`text-sm ${p.featured ? "text-black/50" : "text-white/40"}`}>{p.period}</span>
              </div>
              <p className={`mt-1 text-sm ${p.featured ? "text-black/60" : "text-white/50"}`}>{p.tagline}</p>
              <ul className="mt-6 space-y-2.5 flex-1">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <Check size={14} className={`mt-0.5 shrink-0 ${p.featured ? "text-black" : "text-emerald-400"}`} />
                    <span className={p.featured ? "text-black/75" : "text-white/65"}>{f}</span>
                  </li>
                ))}
              </ul>
              <a
                href="#waitlist"
                data-testid={`pricing-cta-${p.name.toLowerCase()}`}
                className={`mt-8 inline-flex justify-center text-sm font-medium px-5 py-2.5 rounded-sm transition-colors ${
                  p.featured
                    ? "bg-black text-white hover:bg-black/80"
                    : "border border-white/20 text-white hover:bg-white/10"
                }`}
              >
                {p.cta}
              </a>
            </div>
          ))}
        </div>
        <p className="mt-6 font-mono-tech text-[11px] text-white/35">
          Pricing shown is indicative pre-launch pricing and may change at general availability.
        </p>
      </div>
    </section>
  );
};

```

---

## FILE: frontend/src/components/landing/Faq.jsx

```jsx
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";

const faqs = [
  {
    q: "Is this a desktop or mobile app?",
    a: "No. NOVA AI OS is a web application. It runs in any modern browser and connects to an always-on cloud backend. There is an optional lightweight device agent for laptops/desktops that lets NOVA safely act on your local machine — but the platform itself is fully web-based.",
  },
  {
    q: "What happens to my tasks when I close my laptop?",
    a: "Nothing bad. Tasks execute on the VPS, not in your browser. Cloud tasks continue running. Tasks that specifically need your device are marked WAITING_FOR_DEVICE and execute automatically when it reconnects. NOVA never fakes results for an offline device.",
  },
  {
    q: "Which AI models does it use?",
    a: "Whatever you configure. The model router supports OpenAI-compatible APIs, Anthropic, Google Gemini, OpenRouter, local models and custom endpoints — with automatic fallback chains and different models per task type (coding, research, cheap background work, vision).",
  },
  {
    q: "Can NOVA run dangerous commands?",
    a: "AI-generated shell commands run inside isolated sandboxes with CPU, memory, network and filesystem limits. Sensitive actions — deleting files, bulk messages, financial operations — pause and require your explicit approval before executing.",
  },
  {
    q: "How is this different from a chatbot?",
    a: "A chatbot answers and forgets. NOVA plans multi-step tasks, uses tools (terminal, browser, files, web search), keeps persistent memory, runs scheduled automations, delegates to subagents, and keeps working in the background across sessions and devices.",
  },
  {
    q: "When can I get access?",
    a: "We're rolling out access in waves from the waitlist. Join with your email and you'll get an invite as capacity on our infrastructure grows.",
  },
];

export const Faq = () => {
  return (
    <section id="faq" className="py-24 lg:py-32 border-t border-white/10 scroll-mt-16" data-testid="faq-section">
      <div className="max-w-4xl mx-auto px-6">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/50 mb-4">06 / FAQ</p>
        <h2 className="font-heading text-2xl sm:text-3xl lg:text-4xl tracking-tight font-medium mb-12">
          Questions, answered.
        </h2>
        <Accordion type="single" collapsible className="w-full">
          {faqs.map((f, i) => (
            <AccordionItem key={i} value={`item-${i}`} className="border-white/10" data-testid={`faq-item-${i}`}>
              <AccordionTrigger className="text-left text-base font-medium hover:no-underline hover:text-white/80 py-5">
                {f.q}
              </AccordionTrigger>
              <AccordionContent className="text-sm leading-relaxed text-white/55 pb-5">
                {f.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
};

```

---

## FILE: frontend/src/components/landing/Footer.jsx

```jsx
export const Footer = () => {
  return (
    <footer className="border-t border-white/10 py-16" data-testid="site-footer">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-10">
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <span className="w-2.5 h-2.5 rounded-full bg-white status-dot" />
              <span className="font-heading font-semibold tracking-[0.25em] text-sm">NOVA AI OS</span>
            </div>
            <p className="text-sm text-white/45 max-w-sm leading-relaxed">
              An always-on personal AI operating environment. The browser is the window —
              the cloud is the machine.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-10 gap-y-3 font-mono-tech text-xs text-white/40">
            <a href="#showcase" className="hover:text-white transition-colors">Product</a>
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#architecture" className="hover:text-white transition-colors">Architecture</a>
            <a href="#pricing" className="hover:text-white transition-colors">Pricing</a>
            <a href="#waitlist" className="hover:text-white transition-colors" data-testid="footer-waitlist-link">Join Waitlist</a>
          </div>
        </div>
        <div className="mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row justify-between gap-3 font-mono-tech text-[11px] text-white/30">
          <span>© {new Date().getFullYear()} NOVA AI OS. All rights reserved.</span>
          <span>SYSTEM STATUS: <span className="text-emerald-400">● ONLINE</span></span>
        </div>
      </div>
    </footer>
  );
};

```

---

## FILE: frontend/src/components/dashboard/ChatPanel.jsx

```jsx
import { useState, useRef, useEffect, useCallback } from "react";
import { Send, Plus, Loader2, Mic, Volume2, VolumeX } from "lucide-react";
import api from "@/lib/api";

const BACKEND = process.env.REACT_APP_BACKEND_URL;
const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;

export const ChatPanel = () => {
  const [sessions, setSessions] = useState([]);
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const bottomRef = useRef(null);
  const recognitionRef = useRef(null);
  const speakRef = useRef(false);
  speakRef.current = speakEnabled;

  const loadSessions = useCallback(async () => {
    try {
      const { data } = await api.get("/chat/sessions");
      setSessions(data);
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadSessions();
    return () => window.speechSynthesis?.cancel();
  }, [loadSessions]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const speak = (text) => {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      // ignore
    }
  };

  const toggleMic = () => {
    if (!SpeechRecognitionImpl) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRecognitionImpl();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setListening(false);
      if (transcript) sendMessage(transcript);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const openSession = async (sid) => {
    setSessionId(sid);
    try {
      const { data } = await api.get(`/chat/sessions/${sid}/messages`);
      setMessages(data.map((m) => ({ role: m.role, content: m.content })));
    } catch (e) {
      // ignore
    }
  };

  const newChat = () => {
    setSessionId(null);
    setMessages([]);
  };

  const appendToLast = (updater) =>
    setMessages((old) => {
      const copy = [...old];
      copy[copy.length - 1] = updater(copy[copy.length - 1]);
      return copy;
    });

  const send = async (e) => {
    e.preventDefault();
    sendMessage(input.trim());
  };

  const sendMessage = async (text) => {
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setMessages((old) => [...old, { role: "user", content: text }, { role: "assistant", content: "" }]);

    try {
      const res = await fetch(`${BACKEND}/api/chat/stream`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, message: text }),
      });
      if (!res.ok || !res.body) throw new Error("Request failed");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullReply = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        for (const block of blocks) {
          const lines = block.split("\n");
          const eventLine = lines.find((l) => l.startsWith("event: "));
          const dataLine = lines.find((l) => l.startsWith("data: "));
          if (!dataLine) continue;
          let payload;
          try {
            payload = JSON.parse(dataLine.slice(6));
          } catch {
            continue;
          }
          const eventName = eventLine ? eventLine.slice(7).trim() : "message";
          if (eventName === "error") {
            appendToLast(() => ({ role: "assistant", content: `Error: ${payload.message}`, error: true }));
          } else if (eventName === "done") {
            setSessionId(payload.session_id);
          } else if (payload.text) {
            fullReply += payload.text;
            appendToLast((last) => ({ role: "assistant", content: last.content + payload.text }));
          }
        }
      }
      if (speakRef.current && fullReply) speak(fullReply);
      loadSessions();
    } catch {
      appendToLast(() => ({ role: "assistant", content: "Error: connection failed. Please try again.", error: true }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 overflow-hidden" data-testid="chat-panel">
      <aside className="hidden md:flex w-56 border-r border-white/10 flex-col shrink-0">
        <button
          onClick={newChat}
          data-testid="new-chat-button"
          className="flex items-center gap-2 mx-3 mt-3 mb-2 px-3 py-2 border border-white/15 rounded-sm text-sm text-white/70 hover:text-white hover:border-white/30 transition-colors"
        >
          <Plus size={14} /> New chat
        </button>
        <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1">
          {sessions.map((s) => (
            <button
              key={s.session_id}
              onClick={() => openSession(s.session_id)}
              data-testid="chat-session-item"
              className={`w-full text-left px-3 py-2 rounded-sm text-xs truncate transition-colors ${
                s.session_id === sessionId ? "bg-white/10 text-white" : "text-white/50 hover:text-white hover:bg-white/5"
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-5" data-testid="chat-messages">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center gap-4" data-testid="chat-empty-state">
              <div className="nova-orb" style={{ width: 120, height: 120 }} />
              <p className="font-mono-tech text-xs tracking-[0.2em] text-white/40">
                {listening ? "LISTENING..." : "ASK NOVA ANYTHING"}
              </p>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                data-testid={`chat-message-${m.role}`}
                className={`max-w-[85%] sm:max-w-[70%] px-4 py-3 rounded-sm text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === "user"
                    ? "bg-white text-black"
                    : m.error
                    ? "border border-red-400/30 text-red-300 bg-[#0A0A0A]"
                    : "border border-white/10 bg-[#111111] text-white/85"
                }`}
              >
                {m.content || (busy && i === messages.length - 1 ? <Loader2 size={14} className="animate-spin" /> : "")}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={send} className="border-t border-white/10 p-3 sm:p-4 flex gap-2 sm:gap-3 shrink-0" data-testid="chat-form">
          <button
            type="button"
            onClick={toggleMic}
            disabled={!SpeechRecognitionImpl || busy}
            title={SpeechRecognitionImpl ? "Push to talk" : "Voice input is not supported in this browser"}
            data-testid="chat-mic-button"
            className={`inline-flex items-center justify-center px-4 border rounded-sm transition-colors disabled:opacity-30 ${
              listening ? "border-red-400 text-red-400 status-dot" : "border-white/15 text-white/60 hover:text-white hover:border-white/30"
            }`}
          >
            <Mic size={16} />
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? "Listening..." : "Message NOVA..."}
            data-testid="chat-input"
            className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
          />
          <button
            type="button"
            onClick={() => {
              if (speakEnabled) window.speechSynthesis?.cancel();
              setSpeakEnabled(!speakEnabled);
            }}
            title={speakEnabled ? "Voice replies on" : "Voice replies off"}
            data-testid="chat-speaker-toggle"
            className={`inline-flex items-center justify-center px-4 border rounded-sm transition-colors ${
              speakEnabled ? "border-white text-white" : "border-white/15 text-white/40 hover:text-white/70"
            }`}
          >
            {speakEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            type="submit"
            disabled={busy || !input.trim()}
            data-testid="chat-send-button"
            className="inline-flex items-center justify-center bg-white text-black px-5 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </form>
      </div>
    </div>
  );
};

```

---

## FILE: frontend/src/components/dashboard/TasksPanel.jsx

```jsx
import { useState, useEffect, useCallback, useRef } from "react";
import { RefreshCw, ListTodo, Loader2, ChevronDown, ChevronUp, Search } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const statusCls = {
  COMPLETED: "text-emerald-400 border-emerald-400/30",
  FAILED: "text-red-400 border-red-400/30",
  RUNNING: "text-white border-white/40",
  QUEUED: "text-amber-400 border-amber-400/30",
};

export const TasksPanel = () => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [starting, setStarting] = useState(false);
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get("/tasks");
      setTasks(data);
    } catch (e) {
      // ignore
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const poll = setInterval(() => load(true), 5000);
    return () => clearInterval(poll);
  }, [load]);

  const startResearch = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setStarting(true);
    try {
      await api.post("/tasks/research", { prompt: prompt.trim() });
      setPrompt("");
      toast.success("Research task started. It keeps running on the server even if you close the browser.");
      load(true);
    } catch {
      toast.error("Failed to start research task.");
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="tasks-panel">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-xl font-medium">Tasks</h2>
        <button
          onClick={() => load()}
          data-testid="tasks-refresh-button"
          className="flex items-center gap-2 text-xs font-mono-tech text-white/50 hover:text-white transition-colors"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> REFRESH
        </button>
      </div>

      <form onSubmit={startResearch} className="flex flex-col sm:flex-row gap-3 mb-8" data-testid="research-form">
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='Start a background research task, e.g. "Research the latest open-source LLM releases"'
          data-testid="research-prompt-input"
          className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
        />
        <button
          type="submit"
          disabled={starting || !prompt.trim()}
          data-testid="research-start-button"
          className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
        >
          {starting ? <Loader2 size={14} className="animate-spin" /> : <><Search size={14} /> Research</>}
        </button>
      </form>

      {!loading && tasks.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3" data-testid="tasks-empty-state">
          <ListTodo size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No tasks yet. Start a research task above or chat with NOVA.</p>
        </div>
      )}

      <div className="space-y-2">
        {tasks.map((t) => (
          <div key={t.task_id} data-testid="task-item" className="border border-white/10 rounded-sm bg-[#111111]">
            <button
              onClick={() => setExpanded(expanded === t.task_id ? null : t.task_id)}
              data-testid="task-item-toggle"
              className="w-full px-4 py-3 flex items-center justify-between gap-4 text-left"
            >
              <div className="min-w-0">
                <p className="text-sm text-white/85 truncate">{t.title}</p>
                <p className="font-mono-tech text-[11px] text-white/35 mt-1">
                  {t.task_id} · {t.type} · {new Date(t.created_at).toLocaleString()}
                  {t.error ? ` · ${t.error}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={`font-mono-tech text-[10px] px-2 py-1 border rounded-sm ${statusCls[t.status] || "text-white/50 border-white/20"}`}>
                  {t.status}
                </span>
                {expanded === t.task_id ? <ChevronUp size={14} className="text-white/40" /> : <ChevronDown size={14} className="text-white/40" />}
              </div>
            </button>

            {expanded === t.task_id && (
              <div className="border-t border-white/10 px-4 py-4 space-y-4" data-testid="task-detail">
                {t.events?.length > 0 && (
                  <div>
                    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40 mb-2">PROGRESS</p>
                    <div className="space-y-1.5 font-mono-tech text-xs text-white/60">
                      {t.events.map((ev, i) => (
                        <p key={i}>→ {ev.text}</p>
                      ))}
                    </div>
                  </div>
                )}
                {t.result && (
                  <div>
                    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40 mb-2">
                      REPORT{t.model_used ? ` · ${t.model_used}` : ""}
                    </p>
                    <div className="text-sm text-white/75 leading-relaxed whitespace-pre-wrap border border-white/10 rounded-sm bg-[#0A0A0A] p-4 max-h-96 overflow-y-auto" data-testid="task-result">
                      {t.result}
                    </div>
                  </div>
                )}
                {t.sources?.length > 0 && (
                  <div>
                    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40 mb-2">SOURCES</p>
                    <div className="space-y-1">
                      {t.sources.map((s, i) => (
                        <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-white/50 hover:text-white truncate transition-colors">
                          [{i + 1}] {s.title || s.url}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

```

---

## FILE: frontend/src/components/dashboard/MemoryPanel.jsx

```jsx
import { useState, useEffect, useCallback } from "react";
import { Trash2, Brain, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const categories = ["fact", "preference", "project", "procedure"];

export const MemoryPanel = () => {
  const [memories, setMemories] = useState([]);
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("fact");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/memory");
      setMemories(data);
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (e) => {
    e.preventDefault();
    if (!content.trim()) return;
    setBusy(true);
    try {
      await api.post("/memory", { content: content.trim(), category });
      setContent("");
      toast.success("Memory saved. NOVA will use it in conversations.");
      load();
    } catch {
      toast.error("Failed to save memory.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/memory/${id}`);
      setMemories((old) => old.filter((m) => m.memory_id !== id));
    } catch {
      toast.error("Failed to delete memory.");
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="memory-panel">
      <h2 className="font-heading text-xl font-medium mb-2">Memory</h2>
      <p className="text-sm text-white/50 mb-6 max-w-xl">
        Facts you store here are injected into NOVA's context, so it remembers them across every conversation.
      </p>

      <form onSubmit={add} className="flex flex-col sm:flex-row gap-3 mb-8 max-w-2xl" data-testid="memory-form">
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder='e.g. "I prefer concise answers" or "My project is called Atlas"'
          data-testid="memory-content-input"
          className="flex-1 bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          data-testid="memory-category-select"
          className="bg-[#111111] border border-white/15 rounded-sm px-3 py-3 text-sm text-white/70 focus:outline-none focus:ring-2 focus:ring-white/60"
        >
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy || !content.trim()}
          data-testid="memory-add-button"
          className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : "Remember"}
        </button>
      </form>

      {memories.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3" data-testid="memory-empty-state">
          <Brain size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No memories stored yet.</p>
        </div>
      )}

      <div className="space-y-2 max-w-2xl">
        {memories.map((m) => (
          <div key={m.memory_id} data-testid="memory-item" className="border border-white/10 rounded-sm bg-[#111111] px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-white/85">{m.content}</p>
              <p className="font-mono-tech text-[11px] text-white/35 mt-1">[{m.category}] · {new Date(m.created_at).toLocaleString()}</p>
            </div>
            <button
              onClick={() => remove(m.memory_id)}
              data-testid="memory-delete-button"
              className="text-white/40 hover:text-red-400 transition-colors shrink-0"
              aria-label="Delete memory"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

```

---

## FILE: frontend/src/components/dashboard/DevicesPanel.jsx

```jsx
import { useState, useEffect } from "react";
import { Laptop, TerminalSquare, FolderOpen, Camera, Bell } from "lucide-react";
import api from "@/lib/api";

const planned = [
  { icon: TerminalSquare, label: "Local terminal" },
  { icon: FolderOpen, label: "Local files" },
  { icon: Camera, label: "Screenshots" },
  { icon: Bell, label: "Notifications" },
];

export const DevicesPanel = () => {
  const [devices, setDevices] = useState([]);

  useEffect(() => {
    api.get("/devices").then((r) => setDevices(r.data.devices)).catch(() => {});
  }, []);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="devices-panel">
      <h2 className="font-heading text-xl font-medium mb-2">My Devices</h2>
      <p className="text-sm text-white/50 mb-6 max-w-xl">
        Device agents let NOVA act on your computers when they're online — with your permission, and honest
        WAITING_FOR_DEVICE queuing when they're not.
      </p>

      {devices.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3 max-w-2xl" data-testid="devices-empty-state">
          <Laptop size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No devices connected.</p>
          <span className="font-mono-tech text-[10px] px-2 py-1 border border-white/20 rounded-sm text-white/60">
            NOVA DEVICE AGENT — COMING SOON
          </span>
        </div>
      )}

      <div className="mt-8 max-w-2xl">
        <p className="font-mono-tech text-xs tracking-[0.2em] uppercase text-white/40 mb-4">Planned capabilities</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {planned.map((p) => (
            <div key={p.label} className="border border-white/10 rounded-sm bg-[#111111] p-4 flex flex-col gap-2">
              <p.icon size={16} className="text-white/50" />
              <span className="text-xs text-white/60">{p.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

```

---

## FILE: frontend/src/components/dashboard/AwayPanel.jsx

```jsx
import { useState, useEffect } from "react";
import { X, Check, AlertTriangle, Bell } from "lucide-react";
import api from "@/lib/api";

export const AwayPanel = () => {
  const [data, setData] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    api.get("/dashboard/away").then((r) => setData(r.data)).catch(() => {});
  }, []);

  if (dismissed || !data || (!data.tasks?.length && !data.notifications?.length)) return null;

  return (
    <div className="border-b border-white/10 bg-[#0A0A0A] px-4 sm:px-8 py-4 shrink-0" data-testid="away-panel">
      <div className="flex items-center justify-between mb-3">
        <p className="font-mono-tech text-xs tracking-[0.2em] text-white/60">WHILE YOU WERE AWAY</p>
        <button onClick={() => setDismissed(true)} data-testid="away-dismiss-button" className="text-white/40 hover:text-white transition-colors" aria-label="Dismiss">
          <X size={15} />
        </button>
      </div>
      <div className="space-y-1.5 max-h-36 overflow-y-auto">
        {data.tasks.map((t) => (
          <div key={t.task_id} className="flex items-center gap-2 text-xs text-white/60" data-testid="away-task-item">
            {t.status === "COMPLETED" ? <Check size={12} className="text-emerald-400 shrink-0" /> : <AlertTriangle size={12} className="text-red-400 shrink-0" />}
            <span className="truncate">{t.status === "COMPLETED" ? "Completed" : "Failed"}: {t.title}</span>
          </div>
        ))}
        {data.notifications.map((n) => (
          <div key={n.notification_id} className="flex items-center gap-2 text-xs text-white/45" data-testid="away-notification-item">
            <Bell size={12} className="shrink-0" />
            <span className="truncate">{n.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

```

---

## FILE: frontend/src/components/dashboard/AutomationsPanel.jsx

```jsx
import { useState, useEffect, useCallback } from "react";
import { Clock, Trash2, Pause, Play, Loader2 } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const toUtcHHMM = (local) => {
  const [h, m] = local.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

const selectCls =
  "bg-[#111111] border border-white/15 rounded-sm px-3 py-3 text-sm text-white/70 focus:outline-none focus:ring-2 focus:ring-white/60";

export const AutomationsPanel = () => {
  const [autos, setAutos] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [scheduleType, setScheduleType] = useState("daily");
  const [time, setTime] = useState("08:00");
  const [weekday, setWeekday] = useState(0);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/automations");
      setAutos(data);
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setBusy(true);
    try {
      const body = { prompt: prompt.trim(), schedule_type: scheduleType };
      if (scheduleType !== "hourly") body.run_at_utc = toUtcHHMM(time);
      if (scheduleType === "weekly") body.weekday = Number(weekday);
      await api.post("/automations", body);
      setPrompt("");
      toast.success("Automation scheduled. It runs on the server even while you're offline.");
      load();
    } catch {
      toast.error("Failed to create automation.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (id) => {
    try {
      await api.post(`/automations/${id}/toggle`);
      load();
    } catch {
      toast.error("Failed to update automation.");
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/automations/${id}`);
      setAutos((old) => old.filter((a) => a.automation_id !== id));
    } catch {
      toast.error("Failed to delete automation.");
    }
  };

  const describe = (a) => {
    if (a.schedule_type === "hourly") return "Every hour";
    const local = a.run_at_utc
      ? new Date(`${new Date().toISOString().slice(0, 10)}T${a.run_at_utc}:00Z`).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "";
    if (a.schedule_type === "daily") return `Daily at ${local}`;
    return `Weekly on ${weekdays[a.weekday ?? 0]} at ${local}`;
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="automations-panel">
      <h2 className="font-heading text-xl font-medium mb-2">Automations</h2>
      <p className="text-sm text-white/50 mb-6 max-w-2xl">
        Schedule NOVA to run tasks automatically — like "every morning at 8, research AI news and summarize it".
        Results appear in Tasks and in your "While You Were Away" panel.
      </p>

      <form onSubmit={create} className="flex flex-col gap-3 mb-8 max-w-3xl" data-testid="automation-form">
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder='e.g. "Check the latest AI job postings and summarize the important ones"'
          data-testid="automation-prompt-input"
          className="bg-transparent border border-white/15 rounded-sm px-4 py-3 text-sm placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-white/60 focus:border-transparent transition-shadow"
        />
        <div className="flex flex-wrap gap-3">
          <select value={scheduleType} onChange={(e) => setScheduleType(e.target.value)} data-testid="automation-schedule-select" className={selectCls}>
            <option value="hourly">Every hour</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
          {scheduleType === "weekly" && (
            <select value={weekday} onChange={(e) => setWeekday(e.target.value)} data-testid="automation-weekday-select" className={selectCls}>
              {weekdays.map((d, i) => (
                <option key={d} value={i}>{d}</option>
              ))}
            </select>
          )}
          {scheduleType !== "hourly" && (
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              data-testid="automation-time-input"
              className={selectCls}
            />
          )}
          <button
            type="submit"
            disabled={busy || !prompt.trim()}
            data-testid="automation-create-button"
            className="inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-40 transition-colors"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : "Schedule"}
          </button>
        </div>
      </form>

      {autos.length === 0 && (
        <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-10 flex flex-col items-center gap-3 max-w-3xl" data-testid="automations-empty-state">
          <Clock size={22} className="text-white/30" />
          <p className="text-sm text-white/50">No automations yet.</p>
        </div>
      )}

      <div className="space-y-2 max-w-3xl">
        {autos.map((a) => (
          <div key={a.automation_id} data-testid="automation-item" className="border border-white/10 rounded-sm bg-[#111111] px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm text-white/85 truncate">{a.prompt}</p>
              <p className="font-mono-tech text-[11px] text-white/35 mt-1">
                {describe(a)} · next run {a.next_run_at ? new Date(a.next_run_at).toLocaleString() : "-"}
                {a.last_run_at ? ` · last run ${new Date(a.last_run_at).toLocaleString()}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className={`font-mono-tech text-[10px] px-2 py-1 border rounded-sm ${a.status === "active" ? "text-emerald-400 border-emerald-400/30" : "text-white/40 border-white/20"}`}>
                {a.status.toUpperCase()}
              </span>
              <button onClick={() => toggle(a.automation_id)} data-testid="automation-toggle-button" className="text-white/40 hover:text-white transition-colors" aria-label="Toggle automation">
                {a.status === "active" ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button onClick={() => remove(a.automation_id)} data-testid="automation-delete-button" className="text-white/40 hover:text-red-400 transition-colors" aria-label="Delete automation">
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

```

---

## FILE: frontend/src/components/dashboard/SettingsPanel.jsx

```jsx
import { useState, useEffect } from "react";
import { Loader2, Check } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

const selectCls =
  "w-full bg-[#111111] border border-white/15 rounded-sm px-3 py-3 text-sm text-white/80 focus:outline-none focus:ring-2 focus:ring-white/60";

const ModelPicker = ({ label, value, onChange, available, testPrefix }) => (
  <div className="border border-white/10 rounded-sm bg-[#0A0A0A] p-5 space-y-3">
    <p className="font-mono-tech text-[10px] tracking-[0.2em] text-white/40">{label}</p>
    <select
      value={value.provider}
      onChange={(e) => {
        const provider = e.target.value;
        onChange({ provider, model: available[provider][0] });
      }}
      data-testid={`${testPrefix}-provider-select`}
      className={selectCls}
    >
      <option value="openrouter">OpenRouter (free models)</option>
      <option value="nvidia">NVIDIA NIM</option>
    </select>
    <select
      value={value.model}
      onChange={(e) => onChange({ ...value, model: e.target.value })}
      data-testid={`${testPrefix}-model-select`}
      className={selectCls}
    >
      {(available[value.provider] || []).map((m) => (
        <option key={m} value={m}>{m}</option>
      ))}
    </select>
  </div>
);

export const SettingsPanel = () => {
  const [available, setAvailable] = useState(null);
  const [configured, setConfigured] = useState({});
  const [primary, setPrimary] = useState(null);
  const [fallback, setFallback] = useState(null);
  const [useFallback, setUseFallback] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get("/settings/models")
      .then(({ data }) => {
        setAvailable(data.available);
        setConfigured(data.providers_configured);
        setPrimary(data.settings.primary);
        if (data.settings.fallback) {
          setFallback(data.settings.fallback);
          setUseFallback(true);
        } else {
          setFallback({ provider: "nvidia", model: data.available.nvidia[0] });
          setUseFallback(false);
        }
      })
      .catch(() => toast.error("Failed to load model settings."));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/settings/models", { primary, fallback: useFallback ? fallback : null });
      toast.success("Model settings saved. NOVA will use them for all chats and tasks.");
    } catch {
      toast.error("Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (!available || !primary) {
    return (
      <div className="flex-1 flex items-center justify-center" data-testid="settings-loading">
        <Loader2 className="animate-spin text-white/40" size={22} />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-8" data-testid="settings-panel">
      <h2 className="font-heading text-xl font-medium mb-2">Model Settings</h2>
      <p className="text-sm text-white/50 mb-4 max-w-2xl">
        Pick the model NOVA uses for chats, research tasks and automations. If the primary model fails
        or is rate-limited, NOVA automatically retries with the fallback.
      </p>

      <div className="flex gap-4 mb-6 font-mono-tech text-[11px]">
        <span className={configured.openrouter ? "text-emerald-400" : "text-white/35"} data-testid="openrouter-status">
          ● OPENROUTER {configured.openrouter ? "CONFIGURED" : "NOT CONFIGURED"}
        </span>
        <span className={configured.nvidia ? "text-emerald-400" : "text-white/35"} data-testid="nvidia-status">
          ● NVIDIA {configured.nvidia ? "CONFIGURED" : "NOT CONFIGURED"}
        </span>
      </div>

      <div className="grid sm:grid-cols-2 gap-4 max-w-3xl">
        <ModelPicker label="PRIMARY MODEL" value={primary} onChange={setPrimary} available={available} testPrefix="primary" />
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm text-white/60 cursor-pointer">
            <input
              type="checkbox"
              checked={useFallback}
              onChange={(e) => setUseFallback(e.target.checked)}
              data-testid="fallback-enabled-checkbox"
              className="accent-white"
            />
            Enable fallback model
          </label>
          {useFallback && (
            <ModelPicker label="FALLBACK MODEL" value={fallback} onChange={setFallback} available={available} testPrefix="fallback" />
          )}
        </div>
      </div>

      <button
        onClick={save}
        disabled={saving}
        data-testid="settings-save-button"
        className="mt-6 inline-flex items-center justify-center gap-2 bg-white text-black text-sm font-medium px-6 py-3 rounded-sm hover:bg-white/85 disabled:opacity-50 transition-colors"
      >
        {saving ? <Loader2 size={14} className="animate-spin" /> : <><Check size={14} /> Save Settings</>}
      </button>
    </div>
  );
};

```

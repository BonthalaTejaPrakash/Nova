from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import asyncio
import logging
import resend
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List
import uuid
from datetime import datetime, timezone


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

RESEND_API_KEY = os.environ.get('RESEND_API_KEY', '')
SENDER_EMAIL = os.environ.get('SENDER_EMAIL', 'onboarding@resend.dev')
if RESEND_API_KEY:
    resend.api_key = RESEND_API_KEY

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
    return entry


@api_router.get("/waitlist/count")
async def waitlist_count():
    count = await db.waitlist.count_documents({})
    return {"count": count}


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

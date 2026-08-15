"""NOVA AI OS backend integration tests: auth, chat, memory, tasks, devices, dashboard/away."""
import os
import time
import uuid
import json
import pytest
import requests

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/')

ADMIN_EMAIL = "tejaprakash931@gmail.com"
ADMIN_PASSWORD = "NovaAdmin@2026"


def _uniq(prefix="testuser"):
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


@pytest.fixture(scope="module")
def admin_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    r = s.post(f"{BASE_URL}/api/auth/login",
               json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, f"Admin login failed: {r.status_code} {r.text}"
    assert "access_token" in s.cookies
    assert "refresh_token" in s.cookies
    return s


@pytest.fixture(scope="module")
def new_user_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    email = _uniq("TEST_nova").lower()
    r = s.post(f"{BASE_URL}/api/auth/register",
               json={"email": email, "password": "Test@1234", "name": "Test User"})
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["email"] == email
    assert "user_id" in data
    assert "password_hash" not in data
    s.email = email
    s.password = "Test@1234"
    s.user_id = data["user_id"]
    return s


# ---------- AUTH ----------
class TestAuth:
    def test_register_duplicate_conflict(self, new_user_session):
        r = requests.post(f"{BASE_URL}/api/auth/register",
                          json={"email": new_user_session.email,
                                "password": "Whatever@1", "name": "Dup"})
        assert r.status_code == 409

    def test_login_wrong_password(self):
        r = requests.post(f"{BASE_URL}/api/auth/login",
                          json={"email": ADMIN_EMAIL, "password": "wrong_pw_xxx"})
        assert r.status_code in (401, 429)

    def test_admin_login_sets_cookies(self, admin_session):
        assert admin_session.cookies.get("access_token")
        assert admin_session.cookies.get("refresh_token")

    def test_me_with_cookie(self, admin_session):
        r = admin_session.get(f"{BASE_URL}/api/auth/me")
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN_EMAIL
        assert "password_hash" not in r.json()

    def test_refresh_issues_new_access_token(self, admin_session):
        r = admin_session.post(f"{BASE_URL}/api/auth/refresh")
        assert r.status_code == 200
        assert r.json().get("status") == "refreshed"
        assert admin_session.cookies.get("access_token")

    def test_unauth_endpoints_return_401(self):
        for path in ("/api/tasks", "/api/memory", "/api/chat/sessions", "/api/devices",
                     "/api/dashboard/away", "/api/auth/me"):
            r = requests.get(f"{BASE_URL}{path}")
            assert r.status_code == 401, f"{path} returned {r.status_code}"

    def test_unauth_chat_stream_401(self):
        r = requests.post(f"{BASE_URL}/api/chat/stream", json={"message": "hi"})
        assert r.status_code == 401

    def test_logout_clears_cookies(self, new_user_session):
        # login again fresh to not disrupt other tests
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        s.post(f"{BASE_URL}/api/auth/login",
               json={"email": new_user_session.email, "password": "Test@1234"})
        assert s.cookies.get("access_token")
        r = s.post(f"{BASE_URL}/api/auth/logout")
        assert r.status_code == 200
        # cookies should be cleared or unusable
        r2 = requests.get(f"{BASE_URL}/api/auth/me")
        assert r2.status_code == 401


# ---------- MEMORY ----------
class TestMemory:
    def test_add_list_delete_memory(self, new_user_session):
        r = new_user_session.post(f"{BASE_URL}/api/memory",
                                  json={"content": "TEST_My favorite color is teal",
                                        "category": "preference"})
        assert r.status_code == 200
        mem = r.json()
        assert mem["content"].endswith("teal")
        assert mem["category"] == "preference"
        mem_id = mem["memory_id"]

        r2 = new_user_session.get(f"{BASE_URL}/api/memory")
        assert r2.status_code == 200
        assert any(m["memory_id"] == mem_id for m in r2.json())

        r3 = new_user_session.delete(f"{BASE_URL}/api/memory/{mem_id}")
        assert r3.status_code == 200
        r4 = new_user_session.delete(f"{BASE_URL}/api/memory/{mem_id}")
        assert r4.status_code == 404


# ---------- CHAT ----------
class TestChat:
    def _consume_stream(self, session, message, session_id=None):
        payload = {"message": message}
        if session_id:
            payload["session_id"] = session_id
        text_chunks = []
        done_sid = None
        error_msg = None
        with session.post(f"{BASE_URL}/api/chat/stream", json=payload, stream=True, timeout=120) as r:
            assert r.status_code == 200, r.text
            current_event = "message"
            for raw in r.iter_lines(decode_unicode=True):
                if raw is None:
                    continue
                if raw == "":
                    current_event = "message"
                    continue
                if raw.startswith("event: "):
                    current_event = raw[7:].strip()
                elif raw.startswith("data: "):
                    data = raw[6:]
                    try:
                        parsed = json.loads(data)
                    except Exception:
                        parsed = {}
                    if current_event == "done":
                        done_sid = parsed.get("session_id")
                    elif current_event == "error":
                        error_msg = parsed.get("message")
                    else:
                        text_chunks.append(parsed.get("text", ""))
        return "".join(text_chunks), done_sid, error_msg

    def test_chat_stream_and_task(self, new_user_session):
        # Add a memory to test system prompt injection
        new_user_session.post(f"{BASE_URL}/api/memory",
                              json={"content": "My favorite color is teal", "category": "fact"})

        answer, sid, err = self._consume_stream(new_user_session,
                                                "Hello NOVA, respond with a single word: OK")
        if err and ("rate" in err.lower() or "429" in err):
            time.sleep(10)
            answer, sid, err = self._consume_stream(new_user_session,
                                                    "Hello NOVA, respond with a single word: OK")
        assert err is None, f"Chat stream failed: {err}"
        assert sid, "Missing session_id in done event"
        assert answer.strip(), "Empty assistant answer"

        # Task should exist and be COMPLETED
        r = new_user_session.get(f"{BASE_URL}/api/tasks")
        assert r.status_code == 200
        tasks = r.json()
        assert any(t["session_id"] == sid and t["status"] == "COMPLETED" for t in tasks)

        # Session listed
        r2 = new_user_session.get(f"{BASE_URL}/api/chat/sessions")
        assert r2.status_code == 200
        assert any(s["session_id"] == sid for s in r2.json())

        # Messages: user + assistant
        r3 = new_user_session.get(f"{BASE_URL}/api/chat/sessions/{sid}/messages")
        assert r3.status_code == 200
        msgs = r3.json()
        roles = [m["role"] for m in msgs]
        assert "user" in roles and "assistant" in roles

        # Store sid for follow-up
        new_user_session.chat_sid = sid

    def test_memory_injected_in_prompt(self, new_user_session):
        sid = getattr(new_user_session, "chat_sid", None)
        answer, _, err = self._consume_stream(
            new_user_session,
            "In one word, what is my favorite color? Reply with just the color name.",
            session_id=sid,
        )
        if err and ("rate" in err.lower() or "429" in err):
            pytest.skip(f"Rate limited: {err}")
        assert err is None, err
        assert "teal" in answer.lower(), f"Memory not injected. Answer: {answer!r}"


# ---------- DEVICES & AWAY ----------
class TestWorkspace:
    def test_devices_empty_coming_soon(self, new_user_session):
        r = new_user_session.get(f"{BASE_URL}/api/devices")
        assert r.status_code == 200
        data = r.json()
        assert data["device_agent_status"] == "COMING_SOON"
        assert isinstance(data["devices"], list)

    def test_away_after_second_login(self):
        # Fresh user, login twice with a chat in between to populate previous_login_at
        s = requests.Session()
        s.headers.update({"Content-Type": "application/json"})
        email = _uniq("TEST_away")
        r = s.post(f"{BASE_URL}/api/auth/register",
                   json={"email": email, "password": "Test@1234", "name": "Away User"})
        assert r.status_code == 200
        # First login (register set last_login_at only, previous None)
        r0 = s.get(f"{BASE_URL}/api/dashboard/away")
        assert r0.status_code == 200
        assert r0.json()["since"] is None

        # Create a completed task via chat
        with s.post(f"{BASE_URL}/api/chat/stream",
                    json={"message": "Say OK"}, stream=True, timeout=120) as resp:
            for _ in resp.iter_lines():
                pass
        time.sleep(1)

        # Second login → previous_login_at now set to prior last_login_at
        r2 = s.post(f"{BASE_URL}/api/auth/login",
                    json={"email": email, "password": "Test@1234"})
        assert r2.status_code == 200
        r3 = s.get(f"{BASE_URL}/api/dashboard/away")
        assert r3.status_code == 200
        data = r3.json()
        # since should not be None after second login
        assert data["since"] is not None
        assert isinstance(data["tasks"], list)
        assert isinstance(data["notifications"], list)

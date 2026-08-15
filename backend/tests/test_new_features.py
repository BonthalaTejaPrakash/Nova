"""NOVA AI OS backend tests for iteration 3: research tasks, automations, model settings."""
import os
import time
import uuid
from datetime import datetime, timezone, timedelta
import pytest
import requests

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/')

TEST_EMAIL = "testuser@nova.ai"
TEST_PASSWORD = "Test@1234"


def _uniq(prefix="TEST_i3"):
    return f"{prefix}_{uuid.uuid4().hex[:10]}@example.com"


@pytest.fixture(scope="module")
def user_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    # try login; register if fails
    r = s.post(f"{BASE_URL}/api/auth/login",
               json={"email": TEST_EMAIL, "password": TEST_PASSWORD})
    if r.status_code != 200:
        r = s.post(f"{BASE_URL}/api/auth/register",
                   json={"email": TEST_EMAIL, "password": TEST_PASSWORD, "name": "Test User"})
        # if already registered but bad pw, use a fresh one
        if r.status_code != 200:
            email = _uniq()
            r = s.post(f"{BASE_URL}/api/auth/register",
                       json={"email": email, "password": TEST_PASSWORD, "name": "Test User"})
            assert r.status_code == 200, r.text
    return s


@pytest.fixture(scope="module")
def second_user_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    email = _uniq("TEST_i3_other")
    r = s.post(f"{BASE_URL}/api/auth/register",
               json={"email": email, "password": TEST_PASSWORD, "name": "Other"})
    assert r.status_code == 200, r.text
    return s


# ---------- MODEL SETTINGS ----------
class TestModelSettings:
    def test_get_defaults(self, user_session):
        r = user_session.get(f"{BASE_URL}/api/settings/models")
        assert r.status_code == 200
        data = r.json()
        assert "settings" in data
        assert "available" in data
        assert "providers_configured" in data
        assert data["providers_configured"]["openrouter"] is True
        assert data["providers_configured"]["nvidia"] is True
        # Available lists non-empty
        assert isinstance(data["available"]["openrouter"], list) and len(data["available"]["openrouter"]) > 0
        assert isinstance(data["available"]["nvidia"], list) and len(data["available"]["nvidia"]) > 0

    def test_put_and_persist(self, user_session):
        new_settings = {
            "primary": {"provider": "nvidia", "model": "meta/llama-3.1-8b-instruct"},
            "fallback": {"provider": "openrouter", "model": "meta-llama/llama-3.3-70b-instruct:free"},
        }
        r = user_session.put(f"{BASE_URL}/api/settings/models", json=new_settings)
        assert r.status_code == 200
        # GET reflects
        r2 = user_session.get(f"{BASE_URL}/api/settings/models")
        assert r2.json()["settings"]["primary"]["provider"] == "nvidia"
        assert r2.json()["settings"]["fallback"]["provider"] == "openrouter"

    def test_put_fallback_null(self, user_session):
        r = user_session.put(f"{BASE_URL}/api/settings/models", json={
            "primary": {"provider": "openrouter", "model": "openrouter/free"},
            "fallback": None,
        })
        assert r.status_code == 200
        r2 = user_session.get(f"{BASE_URL}/api/settings/models")
        assert r2.json()["settings"]["fallback"] is None
        # Restore defaults for subsequent tests
        user_session.put(f"{BASE_URL}/api/settings/models", json={
            "primary": {"provider": "openrouter", "model": "openrouter/free"},
            "fallback": {"provider": "nvidia", "model": "meta/llama-3.3-70b-instruct"},
        })

    def test_invalid_provider_422(self, user_session):
        r = user_session.put(f"{BASE_URL}/api/settings/models", json={
            "primary": {"provider": "invalid_prov", "model": "x"},
        })
        assert r.status_code == 422

    def test_settings_unauth_401(self):
        r = requests.get(f"{BASE_URL}/api/settings/models")
        assert r.status_code == 401


# ---------- RESEARCH TASKS ----------
class TestResearch:
    def test_unauth_401(self):
        r = requests.post(f"{BASE_URL}/api/tasks/research", json={"prompt": "AI news today"})
        assert r.status_code == 401

    def test_create_and_complete(self, user_session):
        r = user_session.post(f"{BASE_URL}/api/tasks/research",
                              json={"prompt": "In one short paragraph, what is the capital of France?"})
        assert r.status_code == 200, r.text
        task = r.json()
        assert task["status"] == "QUEUED"
        assert task["type"] == "research"
        assert "task_id" in task
        task_id = task["task_id"]

        # Poll up to 90s
        final = None
        for _ in range(45):
            time.sleep(2)
            g = user_session.get(f"{BASE_URL}/api/tasks/{task_id}")
            assert g.status_code == 200
            t = g.json()
            if t["status"] in ("COMPLETED", "FAILED"):
                final = t
                break
        assert final is not None, "Research task did not finish in time"
        assert final["status"] == "COMPLETED", f"Task failed: {final.get('error')}"
        assert final.get("result"), "Empty result"
        assert isinstance(final.get("sources"), list)
        assert final.get("model_used")
        # Events include expected markers
        event_texts = " | ".join(e.get("text", "") for e in final.get("events", []))
        assert "Understanding request" in event_texts
        assert "Report ready" in event_texts

    def test_get_task_other_user_404(self, user_session, second_user_session):
        r = user_session.post(f"{BASE_URL}/api/tasks/research",
                              json={"prompt": "Test isolation"})
        tid = r.json()["task_id"]
        r2 = second_user_session.get(f"{BASE_URL}/api/tasks/{tid}")
        assert r2.status_code == 404


# ---------- AUTOMATIONS ----------
class TestAutomations:
    def test_create_daily(self, user_session):
        r = user_session.post(f"{BASE_URL}/api/automations", json={
            "prompt": "TEST_i3 daily automation prompt",
            "schedule_type": "daily",
            "run_at_utc": "08:00",
        })
        assert r.status_code == 200, r.text
        auto = r.json()
        assert auto["status"] == "active"
        assert auto["next_run_at"]
        # next_run_at is in the future
        nr = datetime.fromisoformat(auto["next_run_at"])
        assert nr > datetime.now(timezone.utc)
        user_session.auto_id = auto["automation_id"]

    def test_create_hourly_no_run_at(self, user_session):
        r = user_session.post(f"{BASE_URL}/api/automations", json={
            "prompt": "TEST_i3 hourly",
            "schedule_type": "hourly",
        })
        assert r.status_code == 200, r.text
        # Delete right away to keep list clean
        user_session.delete(f"{BASE_URL}/api/automations/{r.json()['automation_id']}")

    def test_daily_without_run_at_422(self, user_session):
        r = user_session.post(f"{BASE_URL}/api/automations", json={
            "prompt": "TEST_i3 bad",
            "schedule_type": "daily",
        })
        assert r.status_code == 422

    def test_list(self, user_session):
        r = user_session.get(f"{BASE_URL}/api/automations")
        assert r.status_code == 200
        assert isinstance(r.json(), list)
        assert any(a["automation_id"] == user_session.auto_id for a in r.json())

    def test_toggle(self, user_session):
        aid = user_session.auto_id
        r = user_session.post(f"{BASE_URL}/api/automations/{aid}/toggle")
        assert r.status_code == 200
        assert r.json()["status"] == "paused"
        r2 = user_session.post(f"{BASE_URL}/api/automations/{aid}/toggle")
        assert r2.status_code == 200
        assert r2.json()["status"] == "active"
        # re-activation recomputes next_run_at
        assert r2.json().get("next_run_at")

    def test_other_user_cannot_see(self, user_session, second_user_session):
        r = second_user_session.get(f"{BASE_URL}/api/automations")
        assert r.status_code == 200
        assert not any(a["automation_id"] == user_session.auto_id for a in r.json())

    def test_delete(self, user_session):
        aid = user_session.auto_id
        r = user_session.delete(f"{BASE_URL}/api/automations/{aid}")
        assert r.status_code == 200
        r2 = user_session.delete(f"{BASE_URL}/api/automations/{aid}")
        assert r2.status_code == 404


# ---------- CHAT REGRESSION ----------
class TestChatRegression:
    def test_chat_stream_works(self, user_session):
        with user_session.post(f"{BASE_URL}/api/chat/stream",
                               json={"message": "Reply with a single word: OK"},
                               stream=True, timeout=120) as r:
            assert r.status_code == 200
            got_done = False
            got_text = False
            current_event = "message"
            for raw in r.iter_lines(decode_unicode=True):
                if raw is None or raw == "":
                    current_event = "message"
                    continue
                if raw.startswith("event: "):
                    current_event = raw[7:].strip()
                elif raw.startswith("data: "):
                    if current_event == "done":
                        got_done = True
                    elif current_event != "error":
                        got_text = True
            assert got_text and got_done

import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://nova-ai-os-7.preview.emergentagent.com').rstrip('/')


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _unique_email():
    return f"test_{uuid.uuid4().hex[:10]}@example.com"


class TestWaitlist:
    def test_root(self, client):
        r = client.get(f"{BASE_URL}/api/")
        assert r.status_code == 200
        assert r.json().get("status") == "online"

    def test_count_endpoint(self, client):
        r = client.get(f"{BASE_URL}/api/waitlist/count")
        assert r.status_code == 200
        data = r.json()
        assert "count" in data
        assert isinstance(data["count"], int)

    def test_create_new_email(self, client):
        email = _unique_email()
        r = client.post(f"{BASE_URL}/api/waitlist", json={"email": email})
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["email"] == email
        assert "id" in data and len(data["id"]) > 0
        assert "created_at" in data

    def test_duplicate_email_returns_409(self, client):
        email = _unique_email()
        r1 = client.post(f"{BASE_URL}/api/waitlist", json={"email": email})
        assert r1.status_code == 200
        r2 = client.post(f"{BASE_URL}/api/waitlist", json={"email": email})
        assert r2.status_code == 409

    def test_invalid_email_returns_422(self, client):
        r = client.post(f"{BASE_URL}/api/waitlist", json={"email": "not-an-email"})
        assert r.status_code == 422

    def test_count_increments(self, client):
        r1 = client.get(f"{BASE_URL}/api/waitlist/count")
        c1 = r1.json()["count"]
        r2 = client.post(f"{BASE_URL}/api/waitlist", json={"email": _unique_email()})
        assert r2.status_code == 200
        r3 = client.get(f"{BASE_URL}/api/waitlist/count")
        c2 = r3.json()["count"]
        assert c2 >= c1 + 1

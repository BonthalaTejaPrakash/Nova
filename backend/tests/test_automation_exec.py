"""Longer test: verify automation actually executes on the scheduler tick."""
import os
import time
import uuid
from datetime import datetime, timezone, timedelta
import requests

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/')

def test_automation_executes():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    email = f"TEST_autoexec_{uuid.uuid4().hex[:8]}@example.com"
    r = s.post(f"{BASE_URL}/api/auth/register",
               json={"email": email, "password": "Test@1234", "name": "AutoExec"})
    assert r.status_code == 200, r.text

    # Schedule daily automation ~90s from now (UTC)
    target = datetime.now(timezone.utc) + timedelta(seconds=90)
    run_at = target.strftime("%H:%M")
    r = s.post(f"{BASE_URL}/api/automations", json={
        "prompt": "In one sentence: what is 2+2?",
        "schedule_type": "daily",
        "run_at_utc": run_at,
    })
    assert r.status_code == 200, r.text
    auto = r.json()
    aid = auto["automation_id"]
    original_next = auto["next_run_at"]

    # Wait up to 3 min for scheduler tick (fires every 60s) + task completion
    executed = False
    task_completed = False
    for i in range(36):
        time.sleep(5)
        # Check automation updated
        auto_now = next((a for a in s.get(f"{BASE_URL}/api/automations").json()
                         if a["automation_id"] == aid), None)
        if auto_now and auto_now.get("last_run_at"):
            executed = True
            # next_run should have advanced to tomorrow
            new_nr = datetime.fromisoformat(auto_now["next_run_at"])
            orig_nr = datetime.fromisoformat(original_next)
            assert new_nr > orig_nr, f"next_run_at did not advance: {new_nr} vs {orig_nr}"
        # Check a task of type automation exists and completed
        tasks = s.get(f"{BASE_URL}/api/tasks").json()
        auto_tasks = [t for t in tasks if t.get("type") == "automation"
                      and t.get("automation_id") == aid]
        if auto_tasks and any(t["status"] == "COMPLETED" for t in auto_tasks):
            task_completed = True
            break
    print(f"executed={executed} task_completed={task_completed} elapsed_iters={i}")
    # Cleanup
    s.delete(f"{BASE_URL}/api/automations/{aid}")
    assert executed, "Automation did not run"
    assert task_completed, "Automation task did not complete"

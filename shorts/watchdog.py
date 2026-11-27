#!/usr/bin/env python3
"""Watchdog: is the 24/7 stream actually healthy? Restart it if not.

Runs in GitHub Actions every 20 min. Checks YouTube's own ingest telemetry
(not just "the workflow is green") and repairs a dead/stuck encoder.

Safety rules:
  * never restarts within 12 min of a run starting (encoder boot takes ~4 min)
  * never restarts after a deliberately cancelled run (stop.yml)
  * cancels a stuck run before dispatching, so two encoders never fight
"""
import json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

REPO = os.environ.get("GITHUB_REPOSITORY", "")
GH = os.environ.get("GITHUB_TOKEN", "")
LIVE_ID = os.environ.get("LIVE_ID", "InzDrrUkxwk")
GRACE_MIN = 12
STUCK_MIN = 25

API = "https://www.googleapis.com/youtube/v3"


def gh(path, method="GET", body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        "https://api.github.com" + path, data=data, method=method,
        headers={"Authorization": "Bearer " + GH,
                 "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28",
                 "User-Agent": "kratos-watchdog"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        print("gh api", path, e.code, e.read()[:300].decode("utf-8", "ignore"))
        return {}


def yt_token():
    data = urllib.parse.urlencode({
        "client_id": os.environ["YT_CLIENT_ID"],
        "client_secret": os.environ["YT_CLIENT_SECRET"],
        "refresh_token": os.environ["YT_REFRESH_TOKEN"],
        "grant_type": "refresh_token"}).encode()
    r = urllib.request.urlopen("https://oauth2.googleapis.com/token", data=data, timeout=60)
    return json.loads(r.read())["access_token"]


def yt_get(tok, path):
    req = urllib.request.Request(API + path, headers={"Authorization": "Bearer " + tok})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def age_min(iso):
    t = datetime.strptime(iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - t).total_seconds() / 60


def main():
    tok = yt_token()
    b = yt_get(tok, f"/liveBroadcasts?part=status,contentDetails&id={LIVE_ID}")["items"][0]
    life = b["status"]["lifeCycleStatus"]
    sid = b["contentDetails"]["boundStreamId"]
    st = yt_get(tok, f"/liveStreams?part=status&id={sid}")["items"][0]["status"]
    sstat = st.get("streamStatus")
    health = (st.get("healthStatus") or {}).get("status")
    healthy = life == "live" and sstat == "active" and health in ("good", "ok")
    print(f"broadcast={life} ingest={sstat} health={health} -> {'HEALTHY' if healthy else 'BAD'}")

    if life in ("complete", "revoked"):
        print("::error::The broadcast has ended. A new broadcast must be created.")
        return 1
    if healthy:
        return 0

    runs = gh(f"/repos/{REPO}/actions/workflows/live.yml/runs?per_page=8").get("workflow_runs", [])
    active = [r for r in runs if r["status"] in ("in_progress", "queued", "waiting", "pending")]
    newest = min(active, key=lambda r: r["created_at"]) if active else None

    if newest and age_min(newest["created_at"]) < GRACE_MIN:
        print(f"grace: run {newest['id']} started {age_min(newest['created_at']):.0f} min ago")
        return 0
    if newest and life == "live" and age_min(newest["created_at"]) < STUCK_MIN:
        print("still inside startup window; not touching it")
        return 0

    latest = runs[0] if runs else None
    if not active and latest and latest.get("conclusion") == "cancelled":
        print("last run was cancelled on purpose (stop.yml) - staying off")
        return 0
    if not active and latest and age_min(latest["created_at"]) < GRACE_MIN:
        print("a run just ended; not racing the hand-off")
        return 0

    for r in active:
        print("cancelling dead run", r["id"], r["status"])
        gh(f"/repos/{REPO}/actions/runs/{r['id']}/force-cancel", "POST")

    print("dispatching a fresh live run")
    gh(f"/repos/{REPO}/actions/workflows/live.yml/dispatches", "POST", {"ref": "main"})
    return 0


if __name__ == "__main__":
    sys.exit(main())

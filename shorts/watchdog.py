#!/usr/bin/env python3
"""Watchdog: is the 24/7 stream actually healthy? Restart it if not.

Runs from rescue.yml (event-driven, whenever a live run ends) and from the
watchdog cron as a backup. Checks YouTube's own ingest telemetry, not just
"the workflow is green", and repairs a dead/stuck encoder.

Safety rules:
  * never restarts within 12 min of a run starting (encoder boot takes ~4 min)
  * never restarts after a deliberately cancelled run (stop.yml)
  * cancels a stuck run before dispatching, so two encoders never fight
  * if the broadcast itself was ended by YouTube, builds a new one on the same
    persistent stream (REBROADCAST=1) instead of giving up
  * if the OAuth token is dead, falls back to the public watch page, so stream
    recovery never depends on a token that needs a human to renew
"""
import json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from liveid import live_id as current_id

REPO = os.environ.get("GITHUB_REPOSITORY", "")
GH = os.environ.get("GITHUB_TOKEN", "")
LIVE_ID = current_id()
GRACE_MIN = 12
STUCK_MIN = 25

API = "https://www.googleapis.com/youtube/v3"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")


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


def public_live():
    """Token-free health check: does the watch page still say this is live?"""
    req = urllib.request.Request(f"https://www.youtube.com/watch?v={LIVE_ID}",
                                 headers={"User-Agent": UA, "Accept-Language": "en"})
    try:
        html = urllib.request.urlopen(req, timeout=45).read().decode("utf-8", "ignore")
    except Exception as e:
        print("public check failed:", e)
        return None
    if '"isLive":true' in html or '"isLiveNow":true' in html:
        return True
    if '"isLive":false' in html or '"isLiveNow":false' in html:
        return False
    return None


def restart(reason=""):
    if reason:
        print(reason)
    runs = gh(f"/repos/{REPO}/actions/workflows/live.yml/runs?per_page=8").get("workflow_runs", [])
    active = [r for r in runs if r["status"] in ("in_progress", "queued", "waiting", "pending")]
    newest = min(active, key=lambda r: r["created_at"]) if active else None

    if newest and age_min(newest["created_at"]) < GRACE_MIN:
        print(f"grace: run {newest['id']} started {age_min(newest['created_at']):.0f} min ago")
        return 0
    if newest and age_min(newest["created_at"]) < STUCK_MIN:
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


def main():
    try:
        tok = yt_token()
    except Exception as e:
        print("OAuth unavailable (" + str(e)[:120] + ") - using the public page")
        live = public_live()
        print(f"public watch page live={live}")
        if live:
            return 0
        return restart("public page says offline")

    b = yt_get(tok, f"/liveBroadcasts?part=status,contentDetails,snippet&id={LIVE_ID}")["items"][0]
    life = b["status"]["lifeCycleStatus"]
    sid = b["contentDetails"]["boundStreamId"]
    st = yt_get(tok, f"/liveStreams?part=status&id={sid}")["items"][0]["status"]
    sstat = st.get("streamStatus")
    health = (st.get("healthStatus") or {}).get("status")
    healthy = life == "live" and sstat == "active" and health in ("good", "ok")
    print(f"broadcast={life} ingest={sstat} health={health} -> {'HEALTHY' if healthy else 'BAD'}")

    if life in ("complete", "revoked"):
        if os.environ.get("REBROADCAST") == "1":
            import rebroadcast
            new_id = rebroadcast.create(b)
            if new_id:
                print("new broadcast is", new_id)
                return restart("broadcast rebuilt; starting the encoder")
        print("::error::The broadcast has ended. A new broadcast must be created.")
        return 1
    if healthy:
        return 0
    return restart()


if __name__ == "__main__":
    sys.exit(main())

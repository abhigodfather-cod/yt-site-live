#!/usr/bin/env python3
"""Rebuild the 24/7 broadcast when YouTube has ended it.

YouTube eventually closes a long-running broadcast (lifeCycleStatus complete or
revoked). The persistent RTMP stream and its key are untouched by that, so a new
broadcast can be created and bound to the SAME stream: the encoder keeps its
secret, and enableAutoStart takes it live as soon as the encoder reconnects.

Writes the new id to live_id.txt; the workflow commits it so every other job
(autometa, Shorts, watchdog) picks the new id up.
"""
import json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from liveid import remember

API = "https://www.googleapis.com/youtube/v3"


def tok():
    import urllib.parse as up
    data = up.urlencode({
        "client_id": os.environ["YT_CLIENT_ID"],
        "client_secret": os.environ["YT_CLIENT_SECRET"],
        "refresh_token": os.environ["YT_REFRESH_TOKEN"],
        "grant_type": "refresh_token"}).encode()
    try:
        r = urllib.request.urlopen("https://oauth2.googleapis.com/token",
                                   data=data, timeout=60)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"token refresh failed: {e.code} {e.read()[:200]}")
    return json.loads(r.read())["access_token"]


def call(t, path, method="GET", body=None, **params):
    url = API + path + ("?" + urllib.parse.urlencode(params) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": "Bearer " + t,
        "Content-Type": "application/json; charset=UTF-8"})
    try:
        raw = urllib.request.urlopen(req, timeout=90).read()
    except urllib.error.HTTPError as e:
        raise SystemExit(f"YouTube {method} {path} {e.code}: "
                         f"{e.read()[:400].decode('utf-8', 'ignore')}")
    return json.loads(raw) if raw else {}


def pick_stream(t, bound):
    """Prefer the stream the dead broadcast was bound to; else a ready one."""
    if bound:
        try:
            s = call(t, "/liveStreams", part="id,snippet,status", id=bound)
            if s.get("items"):
                return s["items"][0]
        except SystemExit:
            pass
    items = call(t, "/liveStreams", part="id,snippet,status",
                 mine="true", maxResults="20").get("items", [])
    ready = [s for s in items if s["status"].get("streamStatus") in ("ready", "active")]
    if not ready:
        raise SystemExit("no usable persistent stream")
    return ready[0]


def create(old, dry=False):
    t = tok()
    cd = old.get("contentDetails", {})
    sn = old.get("snippet", {})
    old_vid = old.get("id")
    vsn = {}
    if old_vid:
        try:
            vsn = call(t, "/videos", part="snippet", id=old_vid)["items"][0]["snippet"]
        except (SystemExit, KeyError, IndexError):
            vsn = {}
    stream = pick_stream(t, cd.get("boundStreamId"))
    start = (datetime.now(timezone.utc) + timedelta(seconds=60)).strftime(
        "%Y-%m-%dT%H:%M:%S.000Z")
    body = {
        "snippet": {
            "title": (vsn.get("title") or sn.get("title")
                      or "GTA 6 PC Port LIVE 24/7 | Tracker")[:100],
            "description": vsn.get("description") or sn.get("description") or "",
            "scheduledStartTime": start,
        },
        "status": {"privacyStatus": "public", "selfDeclaredMadeForKids": False},
        "contentDetails": {
            "enableAutoStart": True,
            "enableAutoStop": False,
            "enableDnsLookup": True,
            "latencyPreference": "low",
            "monitorStream": {"enableMonitorStream": True},
            "boundStreamId": stream["id"],
        },
    }
    print(f"new broadcast on stream {stream['id']} ({stream['snippet']['title']})")
    if dry:
        print("dry run: would create + bind + transition to testing")
        return None

    b = call(t, "/liveBroadcasts", "POST", body,
             part="snippet,status,contentDetails")
    vid = b["id"]
    print("created broadcast", vid)
    call(t, "/liveBroadcasts/bind", "POST", id=vid, streamId=stream["id"],
         part="id,contentDetails")
    try:
        call(t, "/liveBroadcasts/transition", "POST",
             broadcastStatus="testing", id=vid, part="status")
    except SystemExit as e:
        # enableAutoStart still gets there once the encoder reconnects.
        print("transition skipped:", e)
    if vsn:
        keep = {k: vsn[k] for k in
                ("title", "description", "tags", "categoryId", "defaultLanguage")
                if vsn.get(k)}
        keep["title"] = keep.get("title", body["snippet"]["title"])[:100]
        try:
            call(t, "/videos", "PUT", {"id": vid, "snippet": keep}, part="snippet")
            print("carried over description +", len(keep.get("tags", [])), "tags")
        except SystemExit as e:
            print("snippet carry-over failed:", e)
    remember(vid)
    print("live_id.txt ->", vid)
    print(f"https://youtube.com/live/{vid}")
    return vid


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", default=None, help="dead broadcast id (default: LIVE_ID)")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    from liveid import live_id
    vid = a.id or live_id()
    t = tok()
    b = call(t, "/liveBroadcasts", part="status,contentDetails,snippet",
             id=vid)["items"][0]
    life = b["status"]["lifeCycleStatus"]
    print("current broadcast", vid, "->", life)
    if life not in ("complete", "revoked"):
        print("still alive; nothing to rebuild")
        return 0
    new = create(b, dry=a.dry_run)
    return 0 if (new or a.dry_run) else 1


if __name__ == "__main__":
    sys.exit(main())

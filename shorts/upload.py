#!/usr/bin/env python3
"""Upload out/short.mp4 (+ thumb) as a public Short.

Safety rails:
  * never posts a second Short within SHORTS_MIN_GAP_H hours (default 5) —
    GitHub can fire the cron and a hand-off tick at the same time;
  * skips if the exact same title is already on the channel.
"""
import json, os, re, sys
from datetime import datetime, timezone
from yt import YT

OUT = "out"
MIN_GAP_H = float(os.environ.get("SHORTS_MIN_GAP_H", "5"))
meta = json.load(open(f"{OUT}/meta.json"))
dry = os.environ.get("DRY_RUN") == "1"
if dry:
    print("DRY_RUN: skipping upload")
    sys.exit(0)


def iso_secs(d):
    m = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?", d or "")
    if not m:
        return 0
    h, mi, s = (float(x) if x else 0 for x in m.groups())
    return h * 3600 + mi * 60 + s


def last_short(yt):
    """(age_hours, title) of the newest non-live video under 3 minutes, or None."""
    ch = yt.get("channels", part="contentDetails", mine="true")["items"][0]
    pl = ch["contentDetails"]["relatedPlaylists"]["uploads"]
    ids = [i["snippet"]["resourceId"]["videoId"]
           for i in yt.get("playlistItems", part="snippet", playlistId=pl,
                           maxResults="10")["items"]]
    vids = yt.get("videos", part="snippet,contentDetails,liveStreamingDetails",
                  id=",".join(ids))["items"]
    now = datetime.now(timezone.utc)
    best = None
    for v in vids:
        if v.get("liveStreamingDetails") or iso_secs(
                v.get("contentDetails", {}).get("duration")) > 180:
            continue
        pub = datetime.fromisoformat(
            v["snippet"]["publishedAt"].replace("Z", "+00:00"))
        age = (now - pub).total_seconds() / 3600
        if best is None or age < best[0]:
            best = (age, v["snippet"]["title"])
    return best


yt = YT()
prev = last_short(yt)
if prev:
    age_h, prev_title = prev
    if age_h < MIN_GAP_H:
        print(f"skip: newest Short is only {age_h:.1f}h old "
              f"(min gap {MIN_GAP_H}h) — {prev_title}")
        json.dump({"skipped": True, "reason": "min_gap", "age_hours": round(age_h, 2),
                   "previous": prev_title}, open(f"{OUT}/uploaded.json", "w"))
        sys.exit(0)
    if prev_title.strip() == meta["title"].strip():
        print("skip: same title already posted —", prev_title)
        json.dump({"skipped": True, "reason": "duplicate_title",
                   "previous": prev_title}, open(f"{OUT}/uploaded.json", "w"))
        sys.exit(0)

meta.setdefault("tags", [])
meta.setdefault("privacy", "public")
v = yt.upload_video(f"{OUT}/short.mp4", meta)
vid = v["id"]
print("uploaded:", vid, "https://youtube.com/shorts/" + vid)
try:
    yt.set_thumbnail(vid, f"{OUT}/thumb.jpg")
    print("thumbnail set")
except SystemExit as e:
    print("thumbnail skipped:", e)
try:
    pl = yt.ensure_playlist("GTA 6 PC Port Race — Daily Shorts")
    yt.add_to_playlist(pl, vid)
    print("added to playlist", pl)
except SystemExit as e:
    print("playlist skipped:", e)
json.dump({"video_id": vid, "url": f"https://youtube.com/shorts/{vid}"},
          open(f"{OUT}/uploaded.json", "w"))

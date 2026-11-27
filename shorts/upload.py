#!/usr/bin/env python3
"""Upload out/short.mp4 (+ thumb) as a public Short."""
import json, os, sys
from yt import YT

OUT = "out"
meta = json.load(open(f"{OUT}/meta.json"))
dry = os.environ.get("DRY_RUN") == "1"
if dry:
    print("DRY_RUN: skipping upload")
    sys.exit(0)

yt = YT()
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

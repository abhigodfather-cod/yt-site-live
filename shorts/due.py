#!/usr/bin/env python3
"""Is a new Short due? Exit 0 = yes, 1 = the last one is still too fresh.

Used by rescue.yml so a live-run hand-off only queues a render when there is
something to post (uploads are capped by SHORTS_MIN_GAP_H, default 5h).
"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from yt import YT

MIN_GAP_H = float(os.environ.get("SHORTS_MIN_GAP_H", "5"))

prev = YT().recent_short()
if not prev:
    print("no Short on the channel yet -> due")
    sys.exit(0)
age, title = prev
print(f"newest Short is {age:.1f}h old (min gap {MIN_GAP_H}h) — {title}")
sys.exit(0 if age >= MIN_GAP_H else 1)

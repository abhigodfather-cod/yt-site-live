#!/usr/bin/env python3
"""Which video is the 24/7 broadcast?

A commit-tracked file wins over the repo variable, so the stream can be rebuilt
after YouTube ends a broadcast without touching settings by hand (the Actions
GITHUB_TOKEN is not allowed to edit repository variables).
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILE = ROOT / "live_id.txt"
DEFAULT = "InzDrrUkxwk"


def live_id():
    try:
        v = FILE.read_text(encoding="utf-8").strip()
        if v:
            return v
    except OSError:
        pass
    return os.environ.get("LIVE_ID") or DEFAULT


def remember(new_id):
    FILE.write_text(new_id + "\n", encoding="utf-8")
    return new_id

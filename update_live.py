#!/usr/bin/env python3
"""Re-sync the live video title (and optionally the LIVE BOARD block) with the
tracker's current state.

  python3 update_live.py            # dry run, shows what would change
  python3 update_live.py --apply    # writes the title
  python3 update_live.py --apply --desc   # also rewrites the board block

Title format: 🔴 GTA 6 PC Port LIVE 24/7 — <#1 name> <score>% vs <#2 name> <score>% | Tracker
"""
import json
import os
import re
import sys
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
VID = "InzDrrUkxwk"
STATE = "https://gta6pc-port-tracker.onrender.com/api/state"
CID = "907219002718-82hkptdkpmkb6tsduk4mb2fksf7h907f"
CSEC = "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"


def board():
    with urllib.request.urlopen(STATE, timeout=40) as r:
        j = json.load(r)
    top = (j.get("portwatch") or {}).get("top4") or []
    if len(top) < 2:
        raise SystemExit("tracker returned no board")
    return [(x["name"], x["score"]) for x in top[:4]], j.get("portwatch", {})


def title_from(top):
    a, b = top[0], top[1]
    return f"🔴 GTA 6 PC Port LIVE 24/7 — {a[0]} {a[1]:g}% vs {b[0]} {b[1]:g}% | Tracker"


def token():
    tok = json.load(open(os.path.join(HERE, "token.json")))
    data = urllib.parse.urlencode({
        "client_id": CID, "client_secret": CSEC,
        "refresh_token": tok["refresh_token"], "grant_type": "refresh_token"}).encode()
    req = urllib.request.Request("https://oauth2.googleapis.com/token", data=data,
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(req, timeout=30) as r:
        new = json.load(r)
    tok["access_token"] = new["access_token"]
    json.dump(tok, open(os.path.join(HERE, "token.json"), "w"))
    return tok["access_token"]


def get_video(at):
    req = urllib.request.Request(
        f"https://www.googleapis.com/youtube/v3/videos?part=snippet&id={VID}",
        headers={"Authorization": "Bearer " + at})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)["items"][0]["snippet"]


def put_video(at, sn):
    body = {"id": VID, "snippet": {
        "title": sn["title"], "description": sn["description"],
        "categoryId": sn.get("categoryId", "20"), "tags": sn.get("tags", []),
    }}
    req = urllib.request.Request(
        "https://www.googleapis.com/youtube/v3/videos?part=snippet",
        data=json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + at, "Content-Type": "application/json"},
        method="PUT")
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)["snippet"]


def rewrite_board(desc, top, nuked):
    rows = [f"• #{i+1} {n} — {s:g}% · playable" for i, (n, s) in enumerate(top)]
    for n, s in nuked[:1]:
        rows.append(f"• {n} — {s:g}% · REMOVED by GitHub · no longer ranked")
    block = "🏆 LIVE BOARD\n" + "\n".join(rows) + "\n\n"
    return re.sub(r"🏆 LIVE BOARD\n(?:.*\n)*?\n", block, desc, count=1) if "🏆 LIVE BOARD" in desc else desc


if __name__ == "__main__":
    apply = "--apply" in sys.argv
    desc = "--desc" in sys.argv
    top, pw = board()
    new_title = title_from(top)
    at = token()
    cur = get_video(at)
    print("board :", ", ".join(f"{n} {s:g}%" for n, s in top))
    print("now   :", cur["title"])
    print("next  :", new_title)
    if cur["title"] == new_title and not desc:
        print("already in sync")
        raise SystemExit(0)
    nuked = [(x["name"], x.get("score", 0)) for x in (pw.get("nuked") or [])[:1]]
    cur["title"] = new_title
    if desc:
        cur["description"] = rewrite_board(cur["description"], top, nuked)
        print("board block rewritten")
    if apply:
        out = put_video(at, cur)
        print("APPLIED ->", out["title"])
    else:
        print("dry run (add --apply to write)")

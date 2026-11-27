#!/usr/bin/env python3
"""Keep the 24/7 live stream's title in sync with the REAL leaderboard.

Source of truth: the site's own /api/state (same data the on-stream cards show).
(the old version read the surrogate "duel" widget and published wrong numbers)
"""
import json, os, re, sys, urllib.request
from PIL import Image, ImageDraw, ImageFont
from yt import YT

SITE = os.environ.get("SITE_URL", "https://gta6pc-port-tracker.onrender.com/").rstrip("/")
LIVE_ID = os.environ.get("LIVE_ID", "InzDrrUkxwk")

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def state():
    req = urllib.request.Request(
        SITE + "/api/state",
        headers={"User-Agent": "Mozilla/5.0 KratosBot", "Accept": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def fmt(score):
    return f"{float(score):g}%"


def make_thumb(l, lp, r, rp, path):
    W, H = 1280, 720
    img = Image.new("RGB", (W, H), (7, 8, 14))
    d = ImageDraw.Draw(img)
    for y in range(H):
        f = y / H
        d.line([(0, y), (W, y)], fill=(int(7 + 16 * f), int(8 + 2 * f), int(14 + 22 * f)))
    d.rounded_rectangle((44, 40, 320, 116), radius=36, fill=(255, 40, 55))
    d.ellipse((72, 66, 100, 94), fill=(255, 255, 255))
    d.text((116, 60), "LIVE 24/7", font=ImageFont.truetype(FB, 38), fill=(255, 255, 255))
    d.text((350, 66), "GTA 6 · PC PORT RACE", font=ImageFont.truetype(FR, 34), fill=(150, 158, 180))
    d.text((48, 150), "GTA 6 ON PC", font=ImageFont.truetype(FB, 96), fill=(255, 255, 255))
    d.text((48, 268), f"{l.upper()} {lp}", font=ImageFont.truetype(FB, 86), fill=(255, 214, 0))
    d.text((48, 380), f"vs {r.upper()} {rp}", font=ImageFont.truetype(FB, 62), fill=(120, 150, 255))
    d.text((48, 520), "WHO BOOTS IT FIRST?", font=ImageFont.truetype(FB, 52), fill=(255, 255, 255))
    d.text((48, 600), f"youtube.com/live/{LIVE_ID}", font=ImageFont.truetype(FR, 34), fill=(150, 158, 180))

    def pct(s):
        m = re.search(r"([\d.]+)", s)
        return float(m.group(1)) if m else 0.0

    for i, (val, col) in enumerate([(pct(lp), (255, 214, 0)), (pct(rp), (120, 150, 255))]):
        y0 = 442 + i * 34
        d.rounded_rectangle((700, y0, 1230, y0 + 22), radius=11, fill=(35, 38, 56))
        d.rounded_rectangle((700, y0, 700 + int(530 * min(val, 100) / 100), y0 + 22), radius=11, fill=col)
    img.save(path, quality=90)


def main():
    st = state()
    ranked = st["portwatch"]["allRanked"]
    leader, second = ranked[0], ranked[1]
    l, lp = leader["name"], fmt(leader["score"])
    r, rp = second["name"], fmt(second["score"])
    title = f"🔴 GTA 6 PC Port LIVE 24/7 — {l} {lp} vs {r} {rp} | Tracker"[:100]

    yt = YT()
    cur = yt.get("videos", part="snippet", id=LIVE_ID)["items"][0]["snippet"]
    if cur["title"] != title:
        yt.put_json("videos", {
            "id": LIVE_ID,
            "snippet": {
                "title": title,
                "description": cur["description"],
                "tags": cur.get("tags", []),
                "categoryId": cur.get("categoryId", "20"),
                "defaultLanguage": cur.get("defaultLanguage", "en"),
            },
        }, part="snippet")
        print("title ->", title)
    else:
        print("title unchanged:", title)
    if os.environ.get("AUTOMETA_THUMB") == "1":
        make_thumb(l, lp, r, rp, "/tmp/live_thumb.jpg")
        yt.set_thumbnail(LIVE_ID, "/tmp/live_thumb.jpg")
        print("thumbnail refreshed")
    print("leaderboard:", l, lp, "|", r, rp, "|", ranked[2]["name"], fmt(ranked[2]["score"]))


if __name__ == "__main__":
    sys.exit(main())

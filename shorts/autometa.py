#!/usr/bin/env python3
"""Keep the 24/7 live stream's title + thumbnail in sync with the live race.

Runs every 30 min in GitHub Actions. Cheap, no rendering of video.
"""
import os, re, sys, urllib.request
from PIL import Image, ImageDraw, ImageFont
from yt import YT

SITE = os.environ.get("SITE_URL", "https://gta6pc-port-tracker.onrender.com/")
LIVE_ID = os.environ.get("LIVE_ID", "InzDrrUkxwk")

FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FR = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def txt(html, el_id, default=""):
    m = re.search(r'id="%s"[^>]*>([^<]{1,80})<' % el_id, html)
    return m.group(1).strip() if m else default


def live_state():
    req = urllib.request.Request(SITE, headers={"User-Agent": "Mozilla/5.0 KratosBot"})
    h = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "ignore")
    l = txt(h, "duel-left-name", "?")
    r = txt(h, "duel-right-name", "?")
    lp = txt(h, "duel-left-score", "0.0%")
    rp = txt(h, "duel-right-score", "0.0%")
    return l, lp, r, rp


def make_thumb(l, lp, r, rp, path):
    W, H = 1280, 720
    img = Image.new("RGB", (W, H), (7, 8, 14))
    d = ImageDraw.Draw(img)
    for y in range(H):
        f = y / H
        d.line([(0, y), (W, y)], fill=(int(7 + 16 * f), int(8 + 2 * f), int(14 + 22 * f)))
    d.rounded_rectangle((44, 40, 300, 116), radius=36, fill=(255, 40, 55))
    d.ellipse((72, 66, 100, 94), fill=(255, 255, 255))
    d.text((116, 60), "LIVE 24/7", font=ImageFont.truetype(FB, 38), fill=(255, 255, 255))
    d.text((330, 66), "GTA 6 · PC PORT RACE", font=ImageFont.truetype(FR, 34), fill=(150, 158, 180))

    d.text((48, 150), "GTA 6 ON PC", font=ImageFont.truetype(FB, 96), fill=(255, 255, 255))

    f = ImageFont.truetype(FB, 92)
    d.text((48, 268), f"{l.upper()} {lp}", font=f, fill=(255, 214, 0))
    d.text((48, 380), f"vs {r.upper()} {rp}", font=ImageFont.truetype(FB, 66), fill=(120, 150, 255))
    d.text((48, 520), "WHO BOOTS IT FIRST?", font=ImageFont.truetype(FB, 52), fill=(255, 255, 255))
    d.text((48, 600), f"youtube.com/live/{LIVE_ID}", font=ImageFont.truetype(FR, 34), fill=(150, 158, 180))

    # progress bars
    def pct(s):
        m = re.search(r"([\d.]+)", s)
        return float(m.group(1)) if m else 0.0
    a, b = pct(lp), pct(rp)
    for i, (val, col) in enumerate([(a, (255, 214, 0)), (b, (120, 150, 255))]):
        y0 = 430 + i * 34
        d.rounded_rectangle((700, y0, 1230, y0 + 22), radius=11, fill=(35, 38, 56))
        d.rounded_rectangle((700, y0, 700 + int(530 * min(val, 100) / 100), y0 + 22), radius=11, fill=col)
    img.save(path, quality=90)


def main():
    l, lp, r, rp = live_state()
    title = f"🔴 GTA 6 PC PORT LIVE 24/7 — {l} {lp} vs {r} {rp} | Progress Tracker"[:100]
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
        print("title unchanged")
    if os.environ.get("AUTOMETA_THUMB") == "1":
        make_thumb(l, lp, r, rp, "/tmp/live_thumb.jpg")
        yt.set_thumbnail(LIVE_ID, "/tmp/live_thumb.jpg")
        print("thumbnail refreshed")
    print("live:", l, lp, "vs", r, rp)


if __name__ == "__main__":
    sys.exit(main())

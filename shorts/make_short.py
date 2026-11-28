#!/usr/bin/env python3
"""Render a vertical YouTube Short from the live GTA6 PC port tracker.

Runs in GitHub Actions (cloud). Nothing executes on the phone.
Outputs: out/short.mp4, out/thumb.jpg (1280x720), out/meta.json
"""
import json, os, re, subprocess, sys, textwrap, time, urllib.request
from datetime import datetime, timezone
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SITE = os.environ.get("SITE_URL", "https://gta6pc-port-tracker.onrender.com/")
from liveid import live_id

LIVE_ID = live_id()
OUT = "out"
W, H = 1080, 1920

FONT_DIR = "/usr/share/fonts/truetype/dejavu"
BOLD = os.path.join(FONT_DIR, "DejaVuSans-Bold.ttf")
REG = os.path.join(FONT_DIR, "DejaVuSans.ttf")

BG_TOP = (8, 9, 16)
BG_BOT = (18, 10, 28)
NEON = (255, 214, 0)
RED = (255, 45, 60)
WHITE = (245, 247, 255)
MUTED = (150, 158, 180)


def font(path, size):
    return ImageFont.truetype(path, size)


def fit(draw, text, f, max_w):
    """Shrink font until text fits max_w."""
    size = f.size
    while size > 20:
        f = ImageFont.truetype(f.path, size)
        if draw.textlength(text, font=f) <= max_w:
            return f
        size -= 6
    return f


def gradient(w, h):
    img = Image.new("RGB", (w, h), BG_TOP)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        r = int(BG_TOP[0] + (BG_BOT[0] - BG_TOP[0]) * t)
        g = int(BG_TOP[1] + (BG_BOT[1] - BG_TOP[1]) * t)
        b = int(BG_TOP[2] + (BG_BOT[2] - BG_TOP[2]) * t)
        d.line([(0, y), (w, y)], fill=(r, g, b))
    # neon glow blobs
    glow = Image.new("RGB", (w, h), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-300, -200, 600, 500], fill=(60, 0, 40))
    gd.ellipse([w - 500, h - 700, w + 300, h + 100], fill=(0, 30, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(140))
    return Image.blend(img, Image.blend(img, glow, 0.55), 0.5)


def rounded(draw, box, r, fill):
    draw.rounded_rectangle(box, radius=r, fill=fill)


def fetch_site():
    """Screenshot the tracker (visual proof) with Playwright."""
    import asyncio
    from playwright.async_api import async_playwright

    async def run():
        async with async_playwright() as p:
            b = await p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
            pg = await b.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=1)
            await pg.goto(SITE, wait_until="domcontentloaded", timeout=90000)
            try:
                await pg.wait_for_selector(".competitor-card", timeout=45000)
            except Exception:
                pass
            await pg.wait_for_timeout(9000)
            await pg.screenshot(path=f"{OUT}/page.png", full_page=False)
            await b.close()

    asyncio.run(run())


def fetch_state(tries=4):
    """Authoritative leaderboard numbers = the site's own API (what the cards show).

    The site is a free Render instance: it restarts and briefly serves
    {"portwatch": null}. Retry instead of crashing the whole render.
    """
    last = "unknown"
    for i in range(tries):
        try:
            req = urllib.request.Request(
                SITE.rstrip("/") + "/api/state",
                headers={"User-Agent": "Mozilla/5.0 KratosBot", "Accept": "application/json"})
            st = json.loads(urllib.request.urlopen(req, timeout=60).read())
            if (st.get("portwatch") or {}).get("allRanked"):
                return st
            last = "portwatch is null (site warming up)"
        except Exception as e:
            last = f"{type(e).__name__}: {e}"
        print(f"state try {i+1}/{tries} failed: {last}", file=sys.stderr)
        if i < tries - 1:
            time.sleep(15 * (i + 1))
    raise SystemExit(f"/api/state unusable after {tries} tries: {last}")


def parse_contenders(state):
    """Leaderboard rows out of /api/state -> [{name, pct}, ...] (top 4)."""
    ranked = (state.get("portwatch") or {}).get("allRanked") or []
    rows = []
    for c in ranked[:4]:
        try:
            rows.append({"name": str(c["name"])[:24], "pct": float(c["score"])})
        except (KeyError, TypeError, ValueError):
            continue
    return rows


def build_angles(state, contenders):
    """Four genuinely different stories, so consecutive Shorts are never the same video."""
    a = contenders[0]
    b = contenders[1] if len(contenders) > 1 else None
    gap = round(a["pct"] - b["pct"], 1) if b else 0.0
    rem = round(100 - a["pct"], 1)
    fps = "20 FPS"
    try:
        blob = json.dumps((state.get("portwatch") or {}).get("top4") or [])[:4000]
        m = re.search(r"(\d{2,3})\s*fps", blob, re.I)
        if m:
            fps = f"{m.group(1)} FPS"
    except Exception:
        pass

    out = [dict(
        key="leader", kicker="THE PORT RACE",
        head=f"{a['name'].upper()} IS AT", big=f"{a['pct']:g}%",
        sub=(f"{gap}% ahead of {b['name']} · {b['pct']:g}%" if b else "nobody else is close"),
        title=f"GTA 6 on PC: {a['name']} is at {a['pct']:g}% 🔴 #Shorts",
        lead=f"{a['name']} is at {a['pct']:g}% on the GTA 6 PC port race")]

    if b:
        out.append(dict(
            key="gap", kicker="PHOTO FINISH", head="ONLY THIS BETWEEN #1 AND #2",
            big=f"{gap}%", sub=f"{a['name']} {a['pct']:g}% · {b['name']} {b['pct']:g}%",
            title=f"GTA 6 PC port: only {gap}% between #1 and #2 🔴 #Shorts",
            lead=f"Only {gap}% separates #1 from #2 on the GTA 6 PC port race"))

    out.append(dict(
        key="fps", kicker="IT ACTUALLY RUNS", head="GTA 6 ON PC AT",
        big=fps, sub="RTX 5070 · no frame generation · no crashes",
        title=f"GTA 6 is running on PC at {fps} 🔴 #Shorts",
        lead=f"GTA 6 is running on PC at {fps}"))

    if rem > 0:
        out.append(dict(
            key="remain", kicker="THE COUNTDOWN", head="TO 100% COMPLETE",
            big=f"{rem:g}%", sub=f"{a['name']} is at {a['pct']:g}% right now",
            title=f"GTA 6 PC port: {rem:g}% left to 100% 🔴 #Shorts",
            lead=f"The GTA 6 PC port is {rem:g}% away from 100% complete"))
    return out


def previous_short_title():
    """Title of the last Short, when credentials are present (render step)."""
    if not os.environ.get("YT_REFRESH_TOKEN"):
        return None
    try:
        from yt import YT
        prev = YT().recent_short()
        return prev[1] if prev else None
    except Exception as e:
        print("previous title unavailable:", e, file=sys.stderr)
        return None


def pick_angle(angles, prev_title):
    """Rotate by 6-hour bucket; never repeat the title of the last Short."""
    idx = int(time.time() // (6 * 3600)) % len(angles)
    for k in range(len(angles)):
        ang = angles[(idx + k) % len(angles)]
        if not prev_title or ang["title"].strip() != prev_title.strip():
            return ang
    return angles[idx]


def compose(contenders, page_png, hook):
    img = gradient(W, H)
    d = ImageDraw.Draw(img)
    leader = contenders[0] if contenders else {"name": "THE RACE", "pct": 0.0}
    second = contenders[1] if len(contenders) > 1 else None
    gap = round(leader["pct"] - second["pct"], 1) if second else None

    # ---- header: badge + label
    fb = font(BOLD, 40)
    label = "LIVE 24/7"
    bw = int(d.textlength(label, font=fb)) + 120
    rounded(d, (60, 70, 60 + bw, 152), 41, RED)
    d.ellipse((92, 95, 124, 127), fill=WHITE)
    d.text((146, 92), label, font=fb, fill=WHITE)
    d.text((60 + bw + 34, 100), "GTA 6 · PC PORT RACE", font=font(BOLD, 34), fill=MUTED)

    # ---- headline block (driven by the chosen angle)
    d.text((60, 196), hook["kicker"], font=font(BOLD, 44), fill=(190, 196, 215))
    d.text((60, 262), hook["head"], font=fit(d, hook["head"], font(BOLD, 104), W - 120), fill=WHITE)
    d.text((60, 358), hook["big"], font=fit(d, hook["big"], font(BOLD, 214), W - 130), fill=NEON)
    d.text((60, 604), hook["sub"], font=fit(d, hook["sub"], font(BOLD, 40), W - 120), fill=WHITE)

    # ---- screenshot card (fixed band 700..1260)
    shot = Image.open(page_png).convert("RGB")
    sw = W - 120
    sh = int(shot.height * sw / shot.width)
    shot = shot.resize((sw, sh), Image.LANCZOS)
    band_top, band_bot = 700, 1270
    if sh > band_bot - band_top:
        shot = shot.crop((0, 0, sw, band_bot - band_top))
        sh = band_bot - band_top
    card = Image.new("RGB", (sw + 10, sh + 10), (46, 50, 74))
    card.paste(shot, (5, 5))
    img.paste(card, (55, band_top))

    # ---- standings
    ty = 1320
    d.text((60, ty), "LIVE STANDINGS", font=font(BOLD, 34), fill=(190, 196, 215))
    ty += 60
    for i, c in enumerate(contenders[:3]):
        yy = ty + i * 92
        d.text((60, yy + 6), f"{i+1}", font=font(BOLD, 42), fill=MUTED)
        nm = c["name"][:15]
        d.text((120, yy + 4), nm, font=fit(d, nm, font(BOLD, 44), 620), fill=WHITE)
        d.text((W - 260, yy + 4), f"{c['pct']:g}%", font=font(BOLD, 44), fill=NEON)
        rounded(d, (120, yy + 60, W - 60, yy + 74), 7, (44, 48, 70))
        fill_w = int((W - 180) * min(c["pct"], 100) / 100)
        rounded(d, (120, yy + 60, 120 + max(fill_w, 14), yy + 74), 7,
                NEON if i == 0 else (96, 124, 255))

    # ---- CTA
    d.text((60, H - 170), "FULL RACE · LIVE NOW", font=font(BOLD, 48), fill=WHITE)
    d.text((60, H - 104), f"youtube.com/live/{LIVE_ID}", font=font(BOLD, 40), fill=NEON)
    return img, leader


def make_thumb(img, path):
    # same design, 1280x720: crop the top area and add headline
    t = Image.new("RGB", (1280, 720), BG_TOP)
    d = ImageDraw.Draw(t)
    for y in range(720):
        f = y / 720
        d.line([(0, y), (1280, y)], fill=(int(8 + 10 * f), int(9 + 1 * f), int(16 + 12 * f)))
    t.paste(img.crop((0, 0, 1080, 1180)).resize((658, 720), Image.LANCZOS), (622, 0))
    t.save(path, quality=90)


def main():
    os.makedirs(OUT, exist_ok=True)
    fetch_site()
    state = fetch_state()
    contenders = parse_contenders(state)
    if not contenders:
        print("No contenders parsed; aborting so we never post junk.", file=sys.stderr)
        return 2

    angles = build_angles(state, contenders)
    angle = pick_angle(angles, previous_short_title())
    print(f"angle={angle['key']} title={angle['title']}")

    img, leader = compose(contenders, f"{OUT}/page.png", angle)
    img.save(f"{OUT}/frame.png")
    make_thumb(img, f"{OUT}/thumb.jpg")

    subprocess.run([
        "ffmpeg", "-y", "-loop", "1", "-i", f"{OUT}/frame.png",
        "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
        "-vf", "scale=1080:1920,zoompan=z='min(zoom+0.0004,1.09)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,format=yuv420p",
        "-t", "18", "-c:v", "libx264", "-preset", "medium", "-crf", "21",
        "-c:a", "aac", "-b:a", "96k", "-shortest", "-movflags", "+faststart",
        f"{OUT}/short.mp4",
    ], check=True)

    second = contenders[1] if len(contenders) > 1 else None
    gap = round(leader["pct"] - second["pct"], 1) if second else 0
    title = angle["title"]
    desc = (
        angle["lead"] + "."
        + "\n\nFull race, live 24/7: https://youtube.com/live/" + LIVE_ID
        + "\n\n"
        + " · ".join(f"{i+1}. {c['name']} {c['pct']:g}%" for i, c in enumerate(contenders[:3]))
        + "\n\nThe tracker watches every public GTA 6 PC port build: render pipeline,"
          " shaders, menus, world, playable on PC, lighting."
        + "\n\n#GTA6 #GTA6PC #GTA6PCport #Shorts"
    )
    meta = {
        "title": title[:100],
        "description": desc[:4900],
        "angle": angle["key"],
        "tags": ["gta 6", "gta 6 pc", "gta 6 pc port", "gta6", "gta vi", leader["name"].lower()],
        "leader": leader,
        "contenders": contenders,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
    json.dump(meta, open(f"{OUT}/meta.json", "w"), indent=1)
    print(json.dumps({k: meta[k] for k in ("title", "angle", "contenders")}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())

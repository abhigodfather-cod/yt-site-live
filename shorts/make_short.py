#!/usr/bin/env python3
"""Render a vertical YouTube Short from the live GTA6 PC port tracker.

Runs in GitHub Actions (cloud). Nothing executes on the phone.
Outputs: out/short.mp4, out/thumb.jpg (1280x720), out/meta.json
"""
import json, os, re, subprocess, sys, textwrap
from datetime import datetime, timezone
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SITE = os.environ.get("SITE_URL", "https://gta6pc-port-tracker.onrender.com/")
LIVE_ID = os.environ.get("LIVE_ID", "InzDrrUkxwk")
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
    """Screenshot the tracker + read contender rows with Playwright."""
    import asyncio
    from playwright.async_api import async_playwright

    async def run():
        async with async_playwright() as p:
            b = await p.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
            pg = await b.new_page(viewport={"width": 1280, "height": 860}, device_scale_factor=1)
            await pg.goto(SITE, wait_until="domcontentloaded", timeout=90000)
            try:
                await pg.wait_for_selector(".competitor-card .card-name, .competitor-card", timeout=45000)
            except Exception:
                pass
            await pg.wait_for_timeout(9000)
            await pg.screenshot(path=f"{OUT}/page.png", full_page=False)
            data = await pg.evaluate("""() => {
                const out = [];
                document.querySelectorAll('.competitor-card').forEach(c => {
                    const nameEl = c.querySelector('.card-name, .name, h3, h4, .competitor-name');
                    const pctEl  = c.querySelector('.card-pct, .pct, .percent, .score, .card-score');
                    const t = c.innerText.replace(/\\s+/g,' ').trim();
                    out.push({name: nameEl ? nameEl.innerText.trim() : null,
                              pct: pctEl ? pctEl.innerText.trim() : null, raw: t.slice(0,180)});
                });
                return {cards: out, body: document.body.innerText.slice(0, 4000)};
            }""")
            await b.close()
            return data

    return asyncio.run(run())


def parse_contenders(data):
    rows = []
    for c in data.get("cards", []):
        raw = c.get("raw", "")
        pct = None
        m = re.search(r"(\d{1,3}\.\d)\s*%", (c.get("pct") or "") + " " + raw)
        if m:
            pct = float(m.group(1))
        name = c.get("name")
        if not name:
            mm = re.match(r"[#\d\s]*([A-Za-z0-9_\-\. ]{2,24})", raw)
            name = mm.group(1).strip() if mm else None
        if name and pct is not None:
            rows.append({"name": name[:24], "pct": pct})
    if not rows:
        body = data.get("body", "")
        for mm in re.finditer(r"([A-Za-z0-9_\-]{3,20})\s*\n?\s*([0-9]{1,3}\.[0-9])%", body):
            rows.append({"name": mm.group(1), "pct": float(mm.group(2))})
    # de-dup, sort desc
    seen, clean = set(), []
    for r in sorted(rows, key=lambda x: -x["pct"]):
        k = r["name"].lower()
        if k in seen:
            continue
        seen.add(k)
        clean.append(r)
    return clean[:4]


def compose(contenders, page_png):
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

    # ---- headline block
    d.text((60, 196), "THE PORT RACE", font=font(BOLD, 44), fill=(190, 196, 215))
    name = leader["name"].upper()
    fn = fit(d, name + " IS AT", font(BOLD, 104), W - 120)
    d.text((60, 262), name + " IS AT", font=fn, fill=WHITE)
    d.text((60, 358), f"{leader['pct']:.1f}%", font=font(BOLD, 214), fill=NEON)
    if gap is not None and second:
        line = f"{gap}% ahead of {second['name']} · {second['pct']:.1f}%"
        d.text((60, 596), line, font=fit(d, line, font(BOLD, 44), W - 120), fill=WHITE)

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
        d.text((W - 260, yy + 4), f"{c['pct']:.1f}%", font=font(BOLD, 44), fill=NEON)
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
    data = fetch_site()
    contenders = parse_contenders(data)
    if not contenders:
        print("No contenders parsed; aborting so we never post junk.", file=sys.stderr)
        return 2
    img, leader = compose(contenders, f"{OUT}/page.png")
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
    title = f"GTA 6 on PC: {leader['name']} is at {leader['pct']:.1f}% 🔴 #Shorts"
    desc = (
        f"{leader['name']} just hit {leader['pct']:.1f}% on the GTA 6 PC port race"
        + (f" — {gap}% ahead of {second['name']} ({second['pct']:.1f}%)." if second else ".")
        + "\n\nFull race, live 24/7: https://youtube.com/live/" + LIVE_ID
        + "\n\n"
        + " · ".join(f"{i+1}. {c['name']} {c['pct']:.1f}%" for i, c in enumerate(contenders[:3]))
        + "\n\n#GTA6 #GTA6PC #GTA6PCport #shorts"
    )
    meta = {
        "title": title[:100],
        "description": desc[:4900],
        "tags": ["gta 6", "gta 6 pc", "gta 6 pc port", "gta6", "gta vi", leader["name"].lower()],
        "leader": leader,
        "contenders": contenders,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
    json.dump(meta, open(f"{OUT}/meta.json", "w"), indent=1)
    print(json.dumps({k: meta[k] for k in ("title", "contenders")}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())

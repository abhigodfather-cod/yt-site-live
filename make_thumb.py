#!/usr/bin/env python3
"""Compose a 1280x720 YouTube thumbnail from a live tracker screenshot."""
import sys
from PIL import Image, ImageDraw, ImageFont

SRC = sys.argv[1] if len(sys.argv) > 1 else "thumb_bg.png"
OUT = sys.argv[2] if len(sys.argv) > 2 else "thumbnail.png"
FONT = "/data/user/0/ai.antigem/files/usr/share/fonts/TTF/DejaVuSansCondensed-Bold.ttf"
FONT_R = "/data/user/0/ai.antigem/files/usr/share/fonts/TTF/DejaVuSans.ttf"

W, H = 1280, 720
BG = (5, 6, 12)
YELLOW = (255, 196, 0)
RED = (229, 46, 45)
WHITE = (255, 255, 255)
GREY = (166, 171, 189)

F = lambda s: ImageFont.truetype(FONT, s)
FR = lambda s: ImageFont.truetype(FONT_R, s)

canvas = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(canvas)

# --- subtle neon wash in the upper area
for y in range(430):
    t = y / 430
    d.line([(0, y), (W, y)], fill=(int(5 + 16 * t), int(6 + 6 * t), int(12 + 30 * t)))

# --- bottom: real leaderboard strip from the site screenshot
src = Image.open(SRC).convert("RGB")
strip_h = 300
strip = src.crop((0, 440, src.width, 768)).resize((W, strip_h), Image.LANCZOS)
canvas.paste(strip, (0, H - strip_h))

# fade the top of the strip into the panel
fade = Image.new("L", (W, 90), 0)
for y in range(90):
    ImageDraw.Draw(fade).line([(0, y), (W, y)], fill=int(235 * (1 - y / 90)))
canvas.paste(Image.new("RGB", (W, 90), BG), (0, H - strip_h), fade)

# divider
d.rectangle([0, H - strip_h - 3, W, H - strip_h], fill=YELLOW)

# --- LIVE pill
pill = [56, 44, 56 + 232, 44 + 58]
d.rounded_rectangle(pill, radius=29, fill=RED)
d.ellipse([pill[0] + 22, pill[1] + 21, pill[0] + 38, pill[1] + 37], fill=WHITE)
d.text((pill[0] + 52, pill[1] + 11), "LIVE 24/7", font=F(34), fill=WHITE)

# --- rank badge, right of the pill
d.rounded_rectangle([pill[2] + 16, pill[1], pill[2] + 16 + 300, pill[3]], radius=29,
                    outline=(70, 76, 99), width=2)
d.text((pill[2] + 38, pill[1] + 11), "PortWatch VI race", font=FR(30), fill=GREY)

# --- headline
f1, f2 = F(86), F(102)
x, y1 = 56, 124
w1 = d.textlength("WHO GETS ", font=f1)
d.text((x, y1), "WHO GETS ", font=f1, fill=WHITE)
gx = x + w1
d.text((gx, y1 - 10), "GTA", font=f2, fill=YELLOW)
gw = d.textlength("GTA", font=f2)
d.text((gx + gw + 16, y1 - 10), "6", font=f2, fill=YELLOW)
d.text((x, y1 + 104), "ON PC FIRST?", font=f2, fill=WHITE)

# --- subline
d.text((x + 4, y1 + 216), "4 fan ports · real-time % · synced every 30s",
       font=FR(30), fill=GREY)

# --- url chip on the strip
label = "gta6pc-port-tracker.onrender.com"
lw = d.textlength(label, font=F(24))
d.rounded_rectangle([W - lw - 76, 20, W - 20, 66], radius=23, fill=(10, 12, 20))
d.text((W - lw - 48, 28), label, font=F(24), fill=YELLOW)

canvas.save(OUT, quality=95)
print("wrote", OUT, canvas.size)

# Website → YouTube Live, controlled from your phone

Nothing runs on your phone. Nothing is a server you pay for. The stream runs on
**GitHub Actions** (free, unlimited minutes on a public repo) and you control it
from the **GitHub app** — start, stop, change the website, switch quality.

```
GitHub runner (free)
 ├─ Xvfb virtual 1920x1080 screen
 ├─ Chromium --kiosk --app=https://your-site      ← renders your page
 └─ ffmpeg x11grab → H.264 4.5 Mbps + AAC → rtmp://a.rtmp.youtube.com/live2/<key>
```

Every 5h40m the job hands off to a fresh run so YouTube never drops.

---

## One-time setup (5 minutes, all from the phone)

You already have these workflows in this folder. Do this once:

**1. Create the repo** (from this folder):

```bash
cd ~/projects/yt-site-live
git init -b main && git add -A && git commit -m "website live stream"
gh repo create yt-site-live --public --source=. --push
```

**2. Add your YouTube stream key** (secret — never put it in a file):

```bash
gh secret set YT_STREAM_KEY
# paste the key, press Enter, then Ctrl-D
```

Get the key: YouTube → Create → Go live → **Stream** tab → *Stream key*.
(Phone verification unlock takes ~24h for new channels.)

**3. Set the website to broadcast:**

```bash
gh variable set SITE_URL --body "https://your-website.com"
```

That's it. Nothing else to install.

## Daily control (GitHub mobile app)

| I want to… | Do this |
|---|---|
| **Go live** | Actions → **live** → *Run workflow* → Run |
| **Go offline** | Actions → **stop** → *Run workflow* → Run |
| **Change the website** | Repo → Settings → Variables → `SITE_URL` (or run `live` with `site_url` filled in) |
| **Switch to 720p** | Run `live` → quality → `720p` |
| **Add a music bed** | Run `live` → `audio_file` = direct link to an mp3 you own |
| **Watch logs / see the error** | Actions → live → latest run |

`live` also has a 6-hourly cron as a safety net: if a hand-off is ever missed,
it restarts by itself.

**Stopping properly:** run `stop`. If you cancel the run by hand in the last
~2 minutes of a cycle, also cancel the one queued run that appears under
Actions → live (the `stop` workflow does both for you).

---

## YouTube side (once)

1. youtube.com → **Create → Go live → Stream** (the RTMP tab, not webcam).
2. Copy the permanent **stream key**.
3. Title + thumbnail, visibility **Public**, latency **Normal**.
4. Turn **auto-start / auto-stop ON** — that is what makes it hands-free: YouTube
   goes live the moment the encoder connects and ends when it disconnects.
   (With auto-start OFF you must press **Go live** in Studio each time.)
5. For an evergreen channel use a **recurring 24/7 event**; for one broadcast
   use a **scheduled** event. The event flips to "offline" only when you run
   `stop`.

> New channels: YouTube sometimes throttles very long static streams. A real
> page with motion is fine; avoid a frozen image for hours.

## Tuning

| Input / env | Default | Notes |
|---|---|---|
| `site_url` | repo variable `SITE_URL` | the page to broadcast |
| `quality` | 1080p | 720p for weaker upload or fewer dropped frames |
| `audio_file` | silent AAC | direct mp3/m4a URL you own |
| `VBITRATE` | 4500k | 1080p30: 4500k · 720p30: 2500k |
| `REFRESH_SECS` | 1800 | browser reload interval (stale tickers, memory) |

GitHub's outbound bandwidth is datacenter-grade, so 1080p is safe there.

---

## Want zero hand-offs (true always-on)?

GitHub caps one job at 6h. If a ~15-second reconnect every 5h40m bothers you,
use **Oracle Cloud Always Free** instead — free forever, real 24/7, still
controlled from the phone over SSH (Termux) or the Oracle app:

```bash
# on the free Ampere instance, once
sudo apt-get update && sudo apt-get install -y docker.io git
git clone https://github.com/<you>/yt-site-live && cd yt-site-live
echo 'STREAM_KEY=xxxx-xxxx-xxxx-xxxx' > .env
sed -i 's|https://your-website.com|https://your-site|' docker-compose.yml
sudo docker compose up -d --build
```

Then from the phone: `ssh ubuntu@<ip> 'cd yt-site-live && docker compose up -d'`
to start and `... down` to stop. No card charge for Always Free resources.

## Gotchas

- **Public page only.** No login/2FA. For private content, publish a read-only view.
- **Cookie banners / modals** cover the frame — hide them in your site's CSS or a
  `?live=1` mode.
- **Autoplay video** works (`--autoplay-policy=no-user-gesture-required`).
- **Cursor** is hidden.
- Only stream content you own. Re-broadcasting someone else's site = strike.

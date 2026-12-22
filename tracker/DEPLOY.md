# GTA6PC PORT — Hosting & Deployment Guide

Zero-dependency Node.js 24/7 live tracker for GTA 6 PC port repos & PortWatch VI.

## Requirements
- **Node.js** 18+ (zero `npm install` packages needed)
- **git** CLI installed in PATH (used for `.gitcache/` live sync)

## Start on Hosting
```bash
npm start
# or
node server.js
```

### Environment Variables (Optional)
- `PORT` — HTTP port provided by your host (defaults to `3000`).
- `ADMIN_PASSWORD` — Override the configured Settings/Phone Remote admin password.
- `YOUTUBE_URL` — Live YouTube stream URL for viewer/subscriber tracking.
- `DISCORD_WEBHOOK_URL` — Optional Discord webhook URL for #1 changes and merged PR announcements.
- `GIST_ID` & `GITHUB_TOKEN` — Optional GitHub Gist backup so 7-day Race Timeline history, poll votes, and stream settings persist across Render restarts/redeploys.

## URLs
- **Web Dashboard**: `https://your-domain.com/`
- **OBS 1920x1080 Broadcast Source**: `https://your-domain.com/?obs=true`
- **Phone Remote Control Deck**: `https://your-domain.com/remote`
- **Healthcheck (for UptimeRobot Keep-Alive)**: `https://your-domain.com/api/health`

## Keeping Render Free Tier Awake 24/7
- Point a free **UptimeRobot** or **cron-job.org** HTTP monitor at `/api/health` every 10 minutes so the Render web service never sleeps when idle.

## Notes
- Settings (`S`), Phone Remote (`/remote`), `Sync Now`, and `Connect YouTube` are protected by your Admin Password (`X-Admin-Password`).
- `.gitcache/` and `.tracker-state.json` are automatically created and updated every 30s on disk (and synced to GitHub Gist if `GIST_ID` + `GITHUB_TOKEN` are configured).

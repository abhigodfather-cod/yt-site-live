# Autopilot — how the 24/7 channel runs with no phone

Nothing here needs the YouTube app, the GitHub app, or a PC left on. Every
piece runs in GitHub Actions and repairs the next piece.

```
                ┌─────────────────────────────────────────┐
                │  live.yml  (encoder, ~5h50m per run)    │
                │  queues its own replacement 90s early   │
                └───────────────┬─────────────────────────┘
                                │ every run start
                                ▼
                 shorts-tick job ──► autometa.yml  (title + numbers)
                          │
                          └──► due.py ──► shorts.yml  (only if >5h since last)

  any live run ends (hand-off / crash / timeout / cancel)
                                │
                                ▼
                   rescue.yml (workflow_run trigger)
                     1. token_check.py   – is OAuth still valid?
                     2. watchdog.py      – is ingest actually healthy?
                          ├─ unhealthy  → restart the encoder
                          └─ broadcast complete → rebroadcast.py:
                                new broadcast on the SAME stream key,
                                write live_id.txt, commit it, restart encoder
                     3. autometa.yml     – refresh live title
                     4. due.py           – queue a Short if one is owed
```

## What each file owns

| File | Job |
|---|---|
| `live.yml` | the encoder itself; hands off to the next run before dying |
| `rescue.yml` | the brain: fires on every live run completion |
| `watchdog.py` | reads YouTube ingest telemetry; restarts a dead encoder |
| `rebroadcast.py` | rebuilds the broadcast when YouTube ends it (same stream key) |
| `token_check.py` | files an issue if Google rejects the refresh token |
| `autometa.py` | live title + thumbnail from `/api/state` |
| `due.py` / `upload.py` | one Short per ≥5h, never a duplicate title |
| `stop.yml` | the kill switch (deliberate stop is respected by the watchdog) |

`live_id.txt` (committed when a broadcast is rebuilt) beats the `LIVE_ID`
repo variable everywhere, because Actions tokens cannot edit repo variables.

## The only failure that still needs a human

Google revoking the OAuth refresh token. The stream keeps running without it
(RTMP key only); titles and Shorts would stop, and `token_check.py` opens a
GitHub issue the moment it happens. The current token response carries no
`refresh_token_expires_in`, which Google only sends to apps in *Testing* — so
this is a production token and is not on the 7-day clock.

## Fallbacks kept on purpose

The cron schedules in `watchdog.yml`, `autometa.yml` and `shorts.yml` are
backups only. GitHub drops most ticks on this repo, so nothing critical depends
on them; the event-driven chain above does the real work.

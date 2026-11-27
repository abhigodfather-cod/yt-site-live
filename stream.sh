#!/usr/bin/env bash
# Stream a website to YouTube (or any RTMP ingest) 24/7 with no camera and no VPS.
# Chromium renders the page on a virtual display, ffmpeg grabs that display and pushes RTMP.
set -u

: "${STREAM_KEY:?set STREAM_KEY (YouTube stream key)}"
STREAM_URL="${STREAM_URL:-https://example.com}"
RTMP_URL="${RTMP_URL:-rtmp://a.rtmp.youtube.com/live2}"

WIDTH="${WIDTH:-1920}"
HEIGHT="${HEIGHT:-1080}"
FPS="${FPS:-30}"
VBITRATE="${VBITRATE:-4500k}"
ABITRATE="${ABITRATE:-128k}"

# Restart the browser periodically so long-lived pages (tickers, feeds) do not go stale.
REFRESH_SECS="${REFRESH_SECS:-1800}"
# Optional looping audio bed. Leave empty for silent (YouTube still gets an AAC track).
AUDIO_FILE="${AUDIO_FILE:-}"
# Browser binary. The script auto-detects chromium / chrome.
BROWSER_BIN="${BROWSER_BIN:-$(command -v chromium || command -v chromium-browser || command -v google-chrome || command -v google-chrome-stable)}"
# Stop cleanly after N seconds (used by the GitHub Actions 6h job cap). 0 = run forever.
MAX_RUNTIME_SECS="${MAX_RUNTIME_SECS:-0}"

DISP=":99"
export DISPLAY="$DISP"
CHROME_PID=""
REC_PID=""
STOP_FLAG="/tmp/stream.stop"
rm -f "$STOP_FLAG"

log() { echo "[$(date '+%F %T')] $*"; }

# ffmpeg is a foreground child of the loop, so a signal alone leaves it
# orphaned and still connected. Kill it by its output URL.
kill_encoder() { pkill -f "flv ${RTMP_URL}" 2>/dev/null; }

cleanup() {
  log "stopping"
  touch "$STOP_FLAG"
  kill_encoder
  [ -n "$REC_PID" ] && kill "$REC_PID" 2>/dev/null
  [ -n "$CHROME_PID" ] && kill "$CHROME_PID" 2>/dev/null
  pkill -f "Xvfb $DISP" 2>/dev/null
  exit 0
}
trap cleanup INT TERM

start_display() {
  pkill -f "Xvfb $DISP" 2>/dev/null
  sleep 1
  Xvfb "$DISP" -screen 0 "${WIDTH}x${HEIGHT}x24" -nolisten tcp -nolisten unix >/dev/null 2>&1 &
  sleep 2
  log "virtual display ${WIDTH}x${HEIGHT}@${FPS} ready on $DISP"
}

start_browser() {
  log "loading $STREAM_URL"
  "$BROWSER_BIN" \
    --no-sandbox --disable-dev-shm-usage --disable-gpu \
    --kiosk --app="$STREAM_URL" \
    --window-position=0,0 --window-size="${WIDTH},${HEIGHT}" \
    --start-fullscreen --force-device-scale-factor=1 \
    --no-first-run --no-default-browser-check --noerrdialogs \
    --disable-infobars --disable-session-crashed-bubble \
    --hide-crash-restore-bubble --disable-features=Translate \
    --autoplay-policy=no-user-gesture-required \
    --check-for-update-interval=31536000 \
    --user-data-dir=/tmp/chrome-profile \
    >>/tmp/chromium.log 2>&1 &
  CHROME_PID=$!
  settle
}

# Wait for the page to actually paint (cold hosts like Render can take ~30s).
settle() {
  local out="${SCREENSHOT_PATH:-/tmp/probe.png}" i=0 size=0
  while [ "$i" -lt 10 ]; do
    sleep 4
    ffmpeg -hide_banner -loglevel error -y -f x11grab -video_size "${WIDTH}x${HEIGHT}" \
      -i "$DISP.0" -frames:v 1 -vf scale=640:-1 "$out" 2>/dev/null
    size=$(stat -c%s "$out" 2>/dev/null || echo 0)
    i=$((i + 1))
    [ "$size" -gt 4000 ] && break
  done
  if [ "$size" -gt 4000 ]; then
    log "page painted after $((i * 4))s (preview ${size} bytes)"
  else
    log "WARNING: screen still looks blank after $((i * 4))s"
    log "--- chromium log ---"; tail -n 25 /tmp/chromium.log 2>/dev/null || true
    log "--- windows ---"; xwininfo -root -children 2>/dev/null | tail -n 10 || true
  fi
}

# Grab one frame so you can see exactly what is being broadcast.
probe() {
  local out="${SCREENSHOT_PATH:-/tmp/probe.png}"
  ffmpeg -hide_banner -loglevel error -y -f x11grab -video_size "${WIDTH}x${HEIGHT}" \
    -i "$DISP.0" -frames:v 1 -vf scale=640:-1 "$out" 2>/dev/null
  log "preview saved ($(stat -c%s "$out" 2>/dev/null || echo 0) bytes)"
}

refresh_loop() {
  while true; do
    sleep "$REFRESH_SECS"
    log "refreshing page"
    [ -n "$CHROME_PID" ] && kill "$CHROME_PID" 2>/dev/null
    sleep 2
    start_browser
  done
}

push_loop() {
  local in_args=()
  if [ -n "$AUDIO_FILE" ] && [ -f "$AUDIO_FILE" ]; then
    in_args=(-re -stream_loop -1 -i "$AUDIO_FILE")
  else
    in_args=(-f lavfi -i "anullsrc=channel_layout=stereo:sample_rate=44100")
  fi

  while [ ! -f "$STOP_FLAG" ]; do
    log "pushing to ${RTMP_URL}"
    ffmpeg -hide_banner -loglevel warning -nostdin \
      -thread_queue_size 512 \
      -f x11grab -draw_mouse 0 -video_size "${WIDTH}x${HEIGHT}" -framerate "$FPS" -i "$DISP.0" \
      "${in_args[@]}" \
      -c:v libx264 -preset veryfast -tune zerolatency -profile:v high -level 4.1 \
      -pix_fmt yuv420p -r "$FPS" -g $((FPS * 2)) -keyint_min $((FPS * 2)) -sc_threshold 0 \
      -b:v "$VBITRATE" -maxrate "$VBITRATE" -bufsize $(( ${VBITRATE%k} * 2 ))k \
      -c:a aac -b:a "$ABITRATE" -ar 44100 -ac 2 \
      -f flv "${RTMP_URL}/${STREAM_KEY}"
    [ -f "$STOP_FLAG" ] && break
    log "ffmpeg exited ($?), retrying in 5s"
    sleep 5
  done
  log "encoder stopped"
}

start_display
start_browser
refresh_loop &
if [ "$MAX_RUNTIME_SECS" -gt 0 ]; then
  ( sleep "$MAX_RUNTIME_SECS"
    log "max runtime reached, stopping"
    touch "$STOP_FLAG"
    kill_encoder ) &
fi
push_loop
cleanup

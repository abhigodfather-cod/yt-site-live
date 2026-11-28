#!/usr/bin/env python3
"""Tiny YouTube Data API helper: refresh token -> access token -> JSON calls."""
import json, os, re, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

TOKEN_URL = "https://oauth2.googleapis.com/token"
API = "https://www.googleapis.com/youtube/v3"


def access_token() -> str:
    data = urllib.parse.urlencode({
        "client_id": os.environ["YT_CLIENT_ID"],
        "client_secret": os.environ["YT_CLIENT_SECRET"],
        "refresh_token": os.environ["YT_REFRESH_TOKEN"],
        "grant_type": "refresh_token",
    }).encode()
    try:
        r = urllib.request.urlopen(TOKEN_URL, data=data, timeout=60).read()
    except urllib.error.HTTPError as e:
        raise SystemExit(f"token refresh failed: {e.code} {e.read()[:400]}")
    return json.loads(r)["access_token"]


def _iso_secs(d):
    """PT1M29S -> 89.0"""
    m = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?", d or "")
    if not m:
        return 0
    h, mi, sec = (float(x) if x else 0 for x in m.groups())
    return h * 3600 + mi * 60 + sec


class YT:
    def __init__(self):
        self.tok = access_token()

    # ---- channel bookkeeping -------------------------------------------------

    def recent_short(self):
        """(age_hours, title) of the newest non-live video under 3 minutes."""
        ch = self.get("channels", part="contentDetails", mine="true")["items"][0]
        pl = ch["contentDetails"]["relatedPlaylists"]["uploads"]
        ids = [i["snippet"]["resourceId"]["videoId"]
               for i in self.get("playlistItems", part="snippet", playlistId=pl,
                                 maxResults="10")["items"]]
        vids = self.get("videos", part="snippet,contentDetails,liveStreamingDetails",
                        id=",".join(ids))["items"]
        now = datetime.now(timezone.utc)
        best = None
        for v in vids:
            if v.get("liveStreamingDetails") or _iso_secs(
                    v.get("contentDetails", {}).get("duration")) > 180:
                continue
            pub = datetime.fromisoformat(
                v["snippet"]["publishedAt"].replace("Z", "+00:00"))
            age = (now - pub).total_seconds() / 3600
            if best is None or age < best[0]:
                best = (age, v["snippet"]["title"])
        return best


    def _req(self, req):
        try:
            return urllib.request.urlopen(req, timeout=300)
        except urllib.error.HTTPError as e:
            body = e.read()[:800].decode("utf-8", "ignore")
            raise SystemExit(f"YouTube API {e.code}: {body}")

    def get(self, path, **params):
        url = f"{API}/{path}?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"Authorization": "Bearer " + self.tok})
        return json.loads(self._req(req).read())

    def post_json(self, path, body, **params):
        url = f"{API}/{path}?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(
            url, data=json.dumps(body).encode(), method="POST",
            headers={"Authorization": "Bearer " + self.tok,
                     "Content-Type": "application/json; charset=UTF-8"})
        return json.loads(self._req(req).read())

    def put_json(self, path, body, **params):
        url = f"{API}/{path}?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(
            url, data=json.dumps(body).encode(), method="PUT",
            headers={"Authorization": "Bearer " + self.tok,
                     "Content-Type": "application/json; charset=UTF-8"})
        return json.loads(self._req(req).read())

    def upload_video(self, path, meta):
        """Resumable upload; returns video resource."""
        size = os.path.getsize(path)
        start = urllib.request.Request(
            "https://www.googleapis.com/upload/youtube/v3/videos"
            "?uploadType=resumable&part=snippet,status",
            data=json.dumps({
                "snippet": {
                    "title": meta["title"],
                    "description": meta["description"],
                    "tags": meta.get("tags", [])[:15],
                    "categoryId": meta.get("categoryId", "20"),
                },
                "status": {
                    "privacyStatus": meta.get("privacy", "public"),
                    "selfDeclaredMadeForKids": False,
                },
            }).encode(),
            method="POST",
            headers={"Authorization": "Bearer " + self.tok,
                     "Content-Type": "application/json; charset=UTF-8",
                     "X-Upload-Content-Type": "video/mp4",
                     "X-Upload-Content-Length": str(size)})
        session = self._req(start).headers["Location"]
        with open(path, "rb") as fh:
            put = urllib.request.Request(
                session, data=fh, method="PUT",
                headers={"Content-Type": "video/mp4", "Content-Length": str(size)})
            return json.loads(self._req(put).read())

    def ensure_playlist(self, title):
        """Return the id of the channel's playlist called `title`, creating it once."""
        ch = self.get("channels", part="contentDetails", mine="true")["items"][0]
        pls = self.get("playlists", part="snippet", maxResults="50",
                       channelId=ch["id"])["items"]
        for p in pls:
            if p["snippet"]["title"].strip().lower() == title.strip().lower():
                return p["id"]
        made = self.post_json("playlists", {
            "snippet": {"title": title, "description":
                        "Every daily GTA 6 PC port race update, newest first."},
            "status": {"privacyStatus": "public"}}, part="snippet,status")
        return made["id"]

    def add_to_playlist(self, playlist_id, video_id):
        return self.post_json("playlistItems", {
            "snippet": {"playlistId": playlist_id,
                        "resourceId": {"kind": "youtube#video", "videoId": video_id}}},
            part="snippet")

    def set_thumbnail(self, video_id, image_path):
        boundary = "----kratosbnd"
        with open(image_path, "rb") as fh:
            img = fh.read()
        body = (
            f"--{boundary}\r\nContent-Type: image/jpeg\r\n\r\n".encode()
            + img
            + f"\r\n--{boundary}--\r\n".encode()
        )
        req = urllib.request.Request(
            f"https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId={video_id}",
            data=body, method="POST",
            headers={"Authorization": "Bearer " + self.tok,
                     "Content-Type": f"multipart/related; boundary={boundary}"})
        return json.loads(self._req(req).read())

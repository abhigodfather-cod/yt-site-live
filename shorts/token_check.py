#!/usr/bin/env python3
"""Is the stored YouTube refresh token still good?

The 24/7 stream only needs the RTMP key, so it survives a dead token. Titles,
thumbnails and Shorts do not. This check runs on every repair pass and opens a
GitHub issue when Google starts refusing the refresh, so the failure is loud
instead of silent.

Outputs (for the workflow):  ok=1|0
"""
import json, os, sys, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

REPO = os.environ.get("GITHUB_REPOSITORY", "")
GH = os.environ.get("GITHUB_TOKEN", "")
TITLE = "YouTube token expired — titles and Shorts are paused"
OUT = os.environ.get("GITHUB_OUTPUT")


def gh(path, method="GET", body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        "https://api.github.com" + path, data=data, method=method,
        headers={"Authorization": "Bearer " + GH,
                 "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28",
                 "User-Agent": "kratos-token-check"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        print("gh api", path, e.code, e.read()[:200].decode("utf-8", "ignore"))
        return {}


def emit(ok):
    if OUT:
        with open(OUT, "a", encoding="utf-8") as fh:
            fh.write(f"ok={1 if ok else 0}\n")


def main():
    data = urllib.parse.urlencode({
        "client_id": os.environ.get("YT_CLIENT_ID", ""),
        "client_secret": os.environ.get("YT_CLIENT_SECRET", ""),
        "refresh_token": os.environ.get("YT_REFRESH_TOKEN", ""),
        "grant_type": "refresh_token"}).encode()
    try:
        r = urllib.request.urlopen("https://oauth2.googleapis.com/token",
                                   data=data, timeout=60)
        j = json.loads(r.read())
        print("token ok; scope:", j.get("scope", "?"))
        print("checked at", datetime.now(timezone.utc).isoformat())
        emit(True)
        return 0
    except urllib.error.HTTPError as e:
        body = e.read()[:400].decode("utf-8", "ignore")
        print(f"::warning::refresh rejected {e.code}: {body}")
    except Exception as e:
        print(f"::warning::refresh failed: {e}")

    emit(False)
    if not (REPO and GH):
        return 0
    body = (
        "Google stopped accepting the refresh token, so:\n\n"
        "- the 24/7 stream keeps running (it only needs the RTMP key)\n"
        "- live title / thumbnail updates are frozen\n"
        "- no new Shorts will be posted\n\n"
        "Re-auth once, then update the repo secret. The helper is\n"
        "`yt-site-live/oauth_get.py` (writes token.json), and the new value of\n"
        "`refresh_token` goes into the `YT_REFRESH_TOKEN` secret.\n\n"
        "_Opened automatically by shorts/token_check.py._")
    open_issues = gh(f"/repos/{REPO}/issues?state=open&per_page=50").get("issues", [])
    if any(i.get("title") == TITLE for i in open_issues if "pull_request" not in i):
        print("issue already open")
        return 0
    gh(f"/repos/{REPO}/issues", "POST", {"title": TITLE, "body": body})
    print("opened issue:", TITLE)
    return 0


if __name__ == "__main__":
    sys.exit(main())

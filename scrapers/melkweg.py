"""Melkweg. Source: the full agenda embedded as JSON in __NEXT_DATA__ on /nl/agenda/ (one request)."""
from __future__ import annotations

import json
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from .base import Event, clean, guess_category, make_id, parse_iso

NAME = "melkweg"
VENUE = "Melkweg"
HOMEPAGE = "https://www.melkweg.nl/nl/agenda/"

PROFILE_CATEGORY = {
    "concert": "music", "clubnacht": "club", "film": "film", "expositie": "other",
    "festival": "music", "theater": "theatre", "talk": "talk", "lezing": "talk",
}


# From GitHub Actions the agenda page often comes back as an empty 200 (CloudFront); try the same
# agenda under its other addresses before giving up (run.py then keeps last week's Melkweg events).
URLS = (HOMEPAGE, "https://www.melkweg.nl/en/agenda/", "https://melkweg.nl/nl/agenda/")


# Fallback for GitHub Actions: the daily Claude task (which Melkweg does not block) saves a trimmed copy
# of the agenda here with `python -m scrapers.melkweg --snapshot`; used when it is at most 3 days old.
SNAPSHOT = Path(__file__).resolve().parent.parent / "snapshots" / "melkweg.json"
SNAPSHOT_MAX_AGE = timedelta(days=3)
KEEP = ("name", "startTime", "startDate", "endDate", "isPrivateEvent", "profile", "tags", "isCancelled",
        "isMovedToNewDate", "isSoldOut", "isMultiDayEvent", "artists", "url")


def _live(client) -> str:
    sizes = []
    for url in URLS:
        html = client.get_text(url)
        if "__NEXT_DATA__" in html:
            return html
        sizes.append(f"{url} → {len(html)} bytes")
    raise ValueError("no __NEXT_DATA__ on any Melkweg agenda URL: " + "; ".join(sizes))


def _wrap(events: list[dict]) -> str:
    data = {"props": {"pageProps": {"pageData": {"attributes": {"content": [
        {"attributes": {"initialEvents": events}}]}}}}}
    return '<script id="__NEXT_DATA__" type="application/json">' + json.dumps(data, ensure_ascii=False) + "</script>"


def fetch(client, today: date) -> str:
    try:
        return _live(client)
    except Exception as exc:
        if SNAPSHOT.exists():
            snap = json.loads(SNAPSHOT.read_text())
            age = datetime.now() - datetime.fromisoformat(snap["fetched"])
            if age <= SNAPSHOT_MAX_AGE and snap.get("events"):
                return _wrap(snap["events"])
        raise exc


def snapshot(client, today: date) -> int:
    """Save the upcoming agenda (trimmed to the fields parse() uses) to SNAPSHOT; returns the count."""
    events = []
    for item in _initial_events(_live(client)):
        a = item["attributes"]
        if (a.get("endDate") or a.get("startDate") or "")[:10] < today.isoformat():
            continue
        images = (a.get("media") or {}).get("featuredImage") or []
        slim = {k: a[k] for k in KEEP if k in a}
        if images:
            slim["media"] = {"featuredImage": [{"filename": images[0]["filename"]}]}
        events.append({"id": item["id"], "attributes": slim})
    SNAPSHOT.parent.mkdir(exist_ok=True)
    SNAPSHOT.write_text(json.dumps({"fetched": datetime.now().isoformat(timespec="seconds"), "events": events},
                                   ensure_ascii=False, separators=(",", ":")) + "\n")
    return len(events)


def _initial_events(html: str) -> list[dict]:
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        title = re.search(r"<title[^>]*>(.*?)</title>", html, re.S)
        raise ValueError(f"no __NEXT_DATA__ on Melkweg agenda page (got {len(html)} bytes, "
                         f"title {clean(title.group(1))[:80] if title else '–'!r})")
    data = json.loads(m.group(1))
    for block in data["props"]["pageProps"]["pageData"]["attributes"]["content"]:
        events = (block.get("attributes") or {}).get("initialEvents")
        if events:
            return events
    raise ValueError("no initialEvents block in Melkweg __NEXT_DATA__")


def parse(raw: str, today: date) -> list[Event]:
    out = []
    for item in _initial_events(raw):
        a = item["attributes"]
        # NB: isPublished=False means "ticket sale closed" (sold out / cancelled), not hidden.
        if a.get("isPrivateEvent"):
            continue
        title = clean(a["name"])
        start = parse_iso(a.get("startTime") or a["startDate"])
        end = parse_iso(a["endDate"]) if a.get("endDate") else None
        if end and end < start:
            end = None
        profile = (a.get("profile") or "").lower()
        tags = " ".join(a.get("tags") or [])
        category = PROFILE_CATEGORY.get(profile) or guess_category(f"{title} {tags}")
        # 'Jazz' tag (not 'Jazzy' = hiphop with a jazz feel) upgrades concerts only, not a film/club night about jazz
        if category in ("music", "other") and any(t.lower() == "jazz" for t in a.get("tags") or []):
            category = "jazz"
        if a.get("isCancelled"):
            status = "cancelled"
        elif a.get("isMovedToNewDate"):
            status = "moved"
        elif a.get("isSoldOut"):
            status = "sold_out"
        else:
            status = "normal"
        images = (a.get("media") or {}).get("featuredImage") or []
        multi_day = bool(a.get("isMultiDayEvent")) and end and (end - start).days >= 2
        out.append(Event(
            id=make_id(NAME, item["id"]),
            title=title,
            subtitle=clean(a.get("artists")) or None,
            venue=VENUE,
            start=start,
            end=end,
            url="https://www.melkweg.nl" + a["url"],
            category=category,
            status=status,
            image=images[0]["filename"] if images else None,
            kind="series" if multi_day else "event",
        ))
    return out


if __name__ == "__main__" and "--snapshot" in sys.argv:
    from scrapers.http import Client  # noqa: E402
    c = Client(use_cache=False)
    try:
        print(f"Melkweg snapshot: {snapshot(c, date.today())} events → {SNAPSHOT}")
    finally:
        c.close()

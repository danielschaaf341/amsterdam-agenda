"""Lofi (club, Basisweg). Source: schema.org Event JSON-LD on lofi.amsterdam (dates only, no times).

Times come from the Weeztix ticket shop each event links to: weeztix.shop/<code> redirects (HTTP 302) to
shop.weeztix.com/<shop uuid>; the shop page itself loads the public JSON shop.api.openticket.tech/<uuid>/data
with the exact start/end per event. Two small requests per event, only for the coming 6 weeks.
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime, time, timedelta

from .base import Event, clean, local, make_id

NAME = "lofi"
VENUE = "Lofi"
HOMEPAGE = "https://lofi.amsterdam/"


def fetch(client, today: date) -> list[dict]:
    html = client.get_text(HOMEPAGE)
    events = []
    for block in re.findall(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', html, re.S):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        for x in data if isinstance(data, list) else data.get("@graph", [data]):
            if "Event" in str(x.get("@type")):
                events.append(x)
    if not events:
        raise RuntimeError("no Event JSON-LD on lofi.amsterdam")
    shops = {}
    for e in events:
        url = _shop_url(e)
        if not url or url in shops or e.get("startDate", "")[:10] > (today + timedelta(weeks=6)).isoformat():
            continue
        try:
            m = re.search(r"shop\.weeztix\.com/([0-9a-f-]{36})", client.redirect_target(url))
            data = client.get_json(f"https://shop.api.openticket.tech/{m.group(1)}/data") if m else {}
            shops[url] = [{"name": x.get("name"), "start": x.get("start"), "end": x.get("end")}
                          for x in data.get("events") or []]
        except Exception:  # times are a bonus: keep the date-only event
            shops[url] = []
    return {"events": events, "shops": shops}


def _shop_url(e: dict) -> str | None:
    offers = e.get("offers") or {}
    offers = offers[0] if isinstance(offers, list) and offers else offers
    url = e.get("url") or offers.get("url") or ""
    return url if "weeztix" in url else None


def _shop_time(shop: list[dict], d: date) -> tuple[datetime, datetime | None] | None:
    """Earliest shop event that starts on day d (or in the early hours after it)."""
    starts = []
    for x in shop:
        try:
            s = local(datetime.fromisoformat(x["start"]))
            e = local(datetime.fromisoformat(x["end"])) if x.get("end") else None
        except (TypeError, ValueError, KeyError):
            continue
        if s.date() == d or (s.date() == d + timedelta(days=1) and s.hour < 6):
            starts.append((s, e))
    return min(starts, key=lambda t: t[0]) if starts else None


def parse(raw, today: date) -> list[Event]:
    if isinstance(raw, list):           # old fixture format: JSON-LD only
        raw = {"events": raw, "shops": {}}
    out = []
    for e in raw["events"]:
        d = date.fromisoformat(e["startDate"][:10])
        has_time = len(e["startDate"]) > 10
        start = local(datetime.fromisoformat(e["startDate"])) if has_time else local(datetime.combine(d, time(0, 0)))
        end = None
        shop_time = None if has_time else _shop_time(raw["shops"].get(_shop_url(e) or "", []), d)
        if shop_time:
            start, end = shop_time
            has_time = True
        offers = e.get("offers") or {}
        offers = offers[0] if isinstance(offers, list) and offers else offers
        avail = (offers.get("availability") or "").rsplit("/", 1)[-1]
        title = clean(e.get("name"))
        out.append(Event(
            id=make_id(NAME, f"{title}{d:%Y%m%d}"),
            title=title,
            venue=VENUE,
            start=start,
            end=end if end and end > start else None,
            all_day=not has_time,
            url=e.get("url") or offers.get("url") or HOMEPAGE,
            category="club",
            status="sold_out" if avail == "SoldOut" else "cancelled" if "Cancelled" in str(e.get("eventStatus")) else "normal",
            image=e.get("image") if isinstance(e.get("image"), str) else None,
        ))
    return out

"""Hartwig Proxy (Hartwig Art Foundation's temporary space, Parnassusweg 213, Zuid).

Source: hartwigproxy.nl is an Inertia.js site – every page carries its data as JSON in
`<div id="app" data-page='…'>`. /programme lists all items with dates only (no times);
each item's own page adds `dateandtimedescription` ("Saturday, 18:00–21:00"), `soldout` and artists.
Only upcoming items within ~6 weeks get a detail request (a handful per run).

Video room programmes (Wed–Sun every week for a month) → one kind="series"; other items → one event per date.
"""
from __future__ import annotations

import html
import json
import re
from datetime import date, datetime, time, timedelta

from .base import Event, clean, local, make_id, parse_hhmm

NAME = "hartwigproxy"
VENUE = "Hartwig Proxy"
HOMEPAGE = "https://www.hartwigproxy.nl/programme"
MAY_BE_EMPTY = True
DAYS_AHEAD = 45
KEEP = ("title", "url", "eventformat", "artists", "cover", "dateandtime", "dateandtimedescription", "soldout",
        "tickettype", "text")
CATEGORY = {
    "food": "food", "talk": "talk", "reading": "talk", "reading/performance": "talk", "book launch": "talk",
    "launch": "talk", "performance": "theatre", "music": "music", "proxy choir": "music",
    "live broadcast": "film",
}
_FREE = re.compile(r"\b(complimentary|free (entry|admission|of charge)|(admission|entry|entrance) is free|gratis)\b",
                   re.I)


def _page_data(page: str) -> dict:
    """The Inertia JSON (attribute quoted with " or ')."""
    m = re.search(r"""data-page=(["'])(.*?)\1""", page, re.S)
    if not m:
        raise ValueError("no data-page JSON on hartwigproxy.nl page")
    return json.loads(html.unescape(m.group(2)))["props"]


def fetch(client, today: date) -> list[dict]:
    items = _page_data(client.get_text(HOMEPAGE))["programItems"]
    horizon = (today + timedelta(days=DAYS_AHEAD)).isoformat()
    out = []
    for it in items:
        if it.get("lastEndDate", "") < today.isoformat() or it.get("firstStartDate", "9") > horizon:
            continue
        d = _page_data(client.get_text(it["url"]))
        d["url"] = it["url"]
        text = " ".join(x.get("content", "") for x in d.get("text") or [] if isinstance(x, dict))
        d["text"] = clean(re.sub(r"<[^>]+>", " ", html.unescape(text)))[:800]
        out.append({k: d.get(k) for k in KEEP})
    return out


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for it in raw:
        title, fmt = clean(it["title"]), (it.get("eventformat") or "").strip()
        ranges = [(date.fromisoformat(r["startdate"]), date.fromisoformat(r.get("enddate") or r["startdate"]))
                  for r in it.get("dateandtime") or [] if r.get("startdate")]
        if not ranges:
            continue
        hhmm = re.findall(r"\b\d{1,2}[:.]\d{2}\b", it.get("dateandtimedescription") or "")
        t_start = parse_hhmm(hhmm[0]) if hhmm else None
        t_end = parse_hhmm(hhmm[1]) if len(hhmm) > 1 else None
        category = CATEGORY.get(fmt.lower(), "other")
        common = dict(
            title=title, venue=VENUE, url=it.get("url") or HOMEPAGE, category=category,
            subtitle=" · ".join(x for x in (clean(it.get("artists") or ""), fmt) if x) or None,
            status="sold_out" if str(it.get("soldout")).lower() == "true" else "normal",
            price="gratis" if _FREE.search(it.get("text") or "") else None,
            image=it.get("cover") or None,
        )
        slug = (it.get("url") or title).rstrip("/").rsplit("/", 1)[-1]
        first, last = ranges[0][0], max(e for _, e in ranges)
        if fmt.lower() == "video room" or (len(ranges) == 1 and (last - first).days >= 3):
            out.append(Event(id=make_id(NAME, slug), start=local(datetime.combine(first, time(0))),
                             end=local(datetime.combine(last, time(23, 59))), all_day=True, kind="series",
                             **common))
            continue
        for d0, _ in ranges:
            if d0 < today:
                continue
            start = local(datetime.combine(d0, t_start or time(0)))
            end = local(datetime.combine(d0, t_end)) if t_start and t_end else None
            out.append(Event(id=make_id(NAME, slug, d0.isoformat()), start=start,
                             end=end if end and end > start else None, all_day=t_start is None, **common))
    return out

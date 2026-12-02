"""Shared parser for WordPress 'The Events Calendar' iCal feeds (`?post_type=tribe_events&ical=1`).

Used by venues whose own site runs that plugin (Comedy Café, Maloe Melo, …). Multi-day all-day items
become kind=series (exhibitions); everything else is one event per VEVENT.
"""
from __future__ import annotations

from datetime import date, timedelta

from .base import Event, clean, guess_category, make_id, parse_ics


def feed_url(site: str) -> str:
    return site.rstrip("/") + "/?post_type=tribe_events&ical=1&eventDisplay=list"


def parse_feed(raw: str, today: date, source: str, venue: str, homepage: str, *, default_category: str = "other",
               category_fn=None, skip=None, venue_from_location: bool = False) -> list[Event]:
    out = []
    for v in parse_ics(raw):
        if "DTSTART" not in v or not v.get("SUMMARY"):
            continue
        title = clean(v["SUMMARY"])
        # 'Comedy Cafe Amsterdam,Highlight' → drop the venue's own name and plugin labels
        first = venue.split()[0].lower()
        cats = ", ".join(c for c in (clean(x) for x in v.get("CATEGORIES", "").split(","))
                         if c and first not in c.lower() and not c.lower().startswith(("highlight", "uitgelicht", "featured")))
        if skip and skip(title, cats):
            continue
        start, end = v["DTSTART"], v.get("DTEND")
        all_day = bool(v.get("DTSTART_IS_DATE"))
        if all_day and end:
            end = end - timedelta(minutes=1)
        span = (end.date() - start.date()).days if end else 0
        category = (category_fn(title, cats) if category_fn else None) or guess_category(f"{title} {cats}", default_category)
        where = clean(v.get("LOCATION", "").split(",")[0]) if venue_from_location else ""
        out.append(Event(
            id=make_id(source, v.get("UID", title).split("@")[0]),
            title=title,
            subtitle=cats or None,
            venue=where or venue,
            start=start,
            end=end if end and end > start else None,
            all_day=all_day,
            url=v.get("URL") or homepage,
            category=category,
            kind="series" if span >= 3 and all_day else "event",
        ))
    return out

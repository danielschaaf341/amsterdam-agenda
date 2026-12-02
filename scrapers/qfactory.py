"""Q-Factory (concert venue, Amstelstation area). Source: the Next.js RSC payload of the homepage,
which embeds all upcoming events as Storyblok stories: content.component == "event" with
title, startTime '2026-12-12 20:30', genre[].content.label, location[].name, full_slug.

fetch() keeps only those fields (small fixture); parse() is pure.
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime

from .base import Event, clean, guess_category, local, make_id

NAME = "qfactory"
VENUE = "Q-Factory"
HOMEPAGE = "https://q-factory.com/nl"
BASE = "https://q-factory.com/"


def _stories(html: str) -> list[dict]:
    chunks = re.findall(r'self\.__next_f\.push\(\[1,\s*("(?:[^"\\]|\\.)*")\]\)', html)
    text = "".join(json.loads(c) for c in chunks)
    dec, out = json.JSONDecoder(), {}
    for m in re.finditer(r'\{"name":"[^"]*","created_at"', text):
        try:
            obj, _ = dec.raw_decode(text, m.start())
        except ValueError:
            continue
        c = obj.get("content") or {}
        if c.get("component") != "event" or not c.get("startTime"):
            continue
        out[obj.get("uuid") or obj.get("full_slug")] = {
            "id": obj.get("uuid") or obj.get("full_slug"), "slug": obj.get("full_slug"), "title": c.get("title"),
            "start": c.get("startTime"),
            "genres": [((g.get("content") or {}).get("label") or g.get("name")) for g in c.get("genre") or [] if isinstance(g, dict)],
            "categories": [((g.get("content") or {}).get("label") or g.get("name")) for g in c.get("categories") or [] if isinstance(g, dict)],
            "location": [(l.get("name") if isinstance(l, dict) else str(l)) for l in c.get("location") or []],
            "image": (c.get("image") or {}).get("filename"),
        }
    return list(out.values())


def fetch(client, today: date) -> list[dict]:
    items = _stories(client.get_text(HOMEPAGE))
    if not items:
        raise RuntimeError("no event stories in Q-Factory payload")
    return items


def parse(raw: list[dict], today: date) -> list[Event]:
    out = []
    for o in raw:
        try:
            start = local(datetime.strptime(o["start"][:16], "%Y-%m-%d %H:%M"))
        except (ValueError, TypeError):
            continue
        if start.date() < today:
            continue
        title = clean(o.get("title"))
        genres = ", ".join(clean(g) for g in o.get("genres") or [] if g)
        hall = ", ".join(clean(l) for l in o.get("location") or [] if l)
        text = f"{title} {genres} {' '.join(o.get('categories') or [])}"
        category = "jazz" if re.search(r"\bjazz\b", text, re.I) else \
            "club" if re.search(r"\b(dj|techno|house|trance|disco|club|dance classics)\b", text, re.I) else \
            guess_category(text, "music")
        out.append(Event(
            id=make_id(NAME, o["id"]),
            title=title,
            subtitle=" · ".join(x for x in (genres, hall) if x) or None,
            venue=VENUE,
            start=start,
            url=BASE + (o.get("slug") or "nl"),
            category=category,
            image=o.get("image"),
        ))
    return out

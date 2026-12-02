"""Maloe Melo (blues café, Lijnbaansgracht). Source: The Events Calendar iCal feed."""
from __future__ import annotations

import re
from datetime import date

from ._tribe import feed_url, parse_feed

NAME = "maloemelo"
VENUE = "Maloe Melo"
HOMEPAGE = "https://www.maloemelo.com/"


def fetch(client, today: date) -> str:
    return client.get_text(feed_url(HOMEPAGE))


def parse(raw: str, today: date):
    return parse_feed(raw, today, NAME, VENUE, HOMEPAGE, default_category="music",
                      category_fn=lambda t, c: "jazz" if re.search(r"jazz", f"{t} {c}", re.I) else "music")

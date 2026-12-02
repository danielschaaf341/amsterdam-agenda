"""Comedy Café Amsterdam (Max Euweplein). Source: The Events Calendar iCal feed."""
from __future__ import annotations

from datetime import date

from ._tribe import feed_url, parse_feed

NAME = "comedycafe"
VENUE = "Comedy Café"
HOMEPAGE = "https://www.comedycafe.nl/"


def fetch(client, today: date) -> str:
    return client.get_text(feed_url(HOMEPAGE))


def parse(raw: str, today: date):
    return parse_feed(raw, today, NAME, VENUE, HOMEPAGE, default_category="theatre",
                      category_fn=lambda title, cats: "theatre")

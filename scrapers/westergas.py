"""Westergas – events at the Westergasterrein: festivals, markets, concerts (multi-day → series). Source: agenda HTML cards (see _cards.py)."""
from __future__ import annotations

from datetime import date

from ._cards import apply_detail_times, fetch_cards, fetch_detail_times, parse_cards

NAME = "westergas"
VENUE = "Westergas"
HOMEPAGE = "https://westergas.nl/agenda/"
SELECTOR = "div.agenda-grid__item"


# time on the event page for cards without one: 'Tijd: 23:00 - 05:00' (Westergas) or the Gashouder
# timetable '19:00 Deuren open … 22:25 Verwacht einde'
DETAIL_TIME = (r"Tijd:\s*(\d{1,2}[:.]\d{2})(?:\s*[-–]\s*(\d{1,2}[:.]\d{2}))?",
               r"(\d{1,2}:\d{2}) Deuren open(?:.{0,200}?(\d{1,2}:\d{2}) Verwacht einde)?")


def fetch(client, today: date) -> dict:
    cards = fetch_cards(client, HOMEPAGE, SELECTOR)
    return {"cards": cards, "times": fetch_detail_times(client, _parse_cards(cards, today), DETAIL_TIME, today)}


def parse(raw, today: date):
    if isinstance(raw, str):   # old fixture format: cards only
        raw = {"cards": raw, "times": {}}
    return apply_detail_times(_parse_cards(raw["cards"], today), raw["times"])


def _parse_cards(raw: str, today: date):
    from bs4 import BeautifulSoup
    events = parse_cards(raw, today, NAME, VENUE, title_sel="span.event-button__text__title", default_category="other")
    # the byline ends with the hall on the terrain (Pacific Amsterdam, Gashouder, …) → subtitle
    halls = {}
    for card in BeautifulSoup(raw, "html.parser").select("div.agenda-grid__item"):
        t, b = card.select_one(".event-button__text__title"), card.select_one(".event-button__text__byline")
        if t and b:
            lines = [x.strip() for x in b.get_text("\n").split("\n") if x.strip()]
            halls[" ".join(t.get_text().split())] = lines[-1] if lines else ""
    for e in events:
        e.subtitle = halls.get(e.title) or e.subtitle
        hall = (e.subtitle or "").lower()
        if e.category == "other":   # the card text rarely says what it is; the hall does
            if "comedytrain" in hall:
                e.category = "theatre"
            elif "gashouder" in hall or "pacific" in hall:
                e.category = "music"
            elif "westweelde" in hall or "de club" in hall:
                e.category = "club"
    return events

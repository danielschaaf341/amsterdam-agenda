#!/usr/bin/env python3
"""Run all venue scrapers and write data/events.json, data/status.json and data/events.ics.

Usage:
  python run.py                      # all scrapers
  python run.py --only melkweg zwijger
  python run.py --save-fixtures      # also store each scraper's raw fetch in tests/fixtures/
  python run.py --no-cache           # ignore the on-disk HTTP cache
"""
from __future__ import annotations

import argparse
import dataclasses
import json
import logging
import re
import sys
import time
import traceback
import unicodedata
from difflib import SequenceMatcher
from datetime import date, datetime, timedelta
from pathlib import Path

from scrapers import all_scrapers
from scrapers.base import TZ, Event, is_free
from scrapers.http import Client
from ics import write_ics

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
FIXTURES = ROOT / "tests" / "fixtures"
WINDOW_DAYS = 42  # six weeks

log = logging.getLogger("run")


def norm_title(title: str) -> str:
    t = unicodedata.normalize("NFKD", title).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "", t)[:40]


def in_window(ev: Event, start: datetime, limit: datetime) -> bool:
    last = ev.end or ev.start
    return ev.start < limit and last >= start


def _event_from_dict(d: dict) -> Event:
    return Event(**{**d, "start": datetime.fromisoformat(d["start"]),
                    "end": datetime.fromisoformat(d["end"]) if d.get("end") else None})


AGGREGATORS = {"jazzin", "amsterdamalternative", "instagram"}   # lose against a venue's own scraper
OVERRIDE_FIELDS = {"title", "subtitle", "category", "status", "kind", "price", "venue", "url"}


def load_overrides() -> dict[str, dict]:
    path = ROOT / "overrides.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8")).get("events", {})


def apply_overrides(events: list[Event], overrides: dict[str, dict]) -> list[Event]:
    """Hand/QA corrections per event id (overrides.json): fix fields or hide an event. Runs after the
    scrapers on fresh and kept events alike, so a correction survives later runs."""
    out, used = [], 0
    for ev in events:
        o = overrides.get(ev.id)
        if not o:
            out.append(ev)
            continue
        used += 1
        if o.get("hide"):
            continue
        fixed = dataclasses.replace(ev, **{k: v for k, v in o.items() if k in OVERRIDE_FIELDS})
        fixed.free = is_free(fixed) or ev.free
        try:
            fixed.validate()
        except ValueError as exc:
            log.warning("override for %s is invalid (%s) – ignored", ev.id, exc)
            fixed = ev
        out.append(fixed)
    if used:
        log.info("applied %d overrides (%d events hidden)", used, len(events) - len(out))
    return out


def _ascii(text: str) -> str:
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()


def _venue_aliases() -> dict[str, str]:
    path = ROOT / "venues.json"
    if not path.exists():
        return {}
    return {k.casefold(): v for k, v in json.loads(path.read_text(encoding="utf-8")).get("aliases", {}).items()}


def norm_venue(venue: str, aliases: dict[str, str]) -> str:
    v = _ascii(aliases.get(venue.casefold(), venue))
    v = re.sub(r"[^a-z0-9 ]", "", v)
    return re.sub(r"^(het|de|the|cafe|theater)\s+", "", v).strip()


def _words(title: str) -> list[str]:
    return [w for w in re.sub(r"[^a-z0-9 ]", " ", _ascii(title)).split() if w]


def similar_titles(a: str, b: str) -> bool:
    """'Cunt & Kunst' ~ 'Dok Night - feministisch kunstfestival Cunt & Kunst'; 'Lancering: Girl Reader' ~
    'Launch: Girl Reader'. Not: 'Jazz Thursdays w/ A' vs 'Jazz Thursdays w/ B' (those stay apart because
    they come from the same source; across sources the overlap must cover the shorter title)."""
    wa, wb = _words(a), _words(b)
    ja, jb = " ".join(wa), " ".join(wb)
    if not ja or not jb:
        return False
    if ja == jb or (min(len(ja), len(jb)) >= 6 and (ja in jb or jb in ja)):
        return True
    sa, sb = set(wa), set(wb)
    small = min(len(sa), len(sb))
    if small >= 2 and len(sa & sb) / small >= 0.75:
        return True
    return SequenceMatcher(None, ja, jb).ratio() >= 0.8


def _richness(ev: Event) -> tuple:
    return (ev.source not in AGGREGATORS, not ev.all_day, bool(ev.price), bool(ev.image), bool(ev.subtitle))


def dedupe(events: list[Event]) -> list[Event]:
    """Drop exact duplicates, then merge the same event coming from two different sources
    (same venue incl. aliases, same day, ≤ 90 min apart or one without time, similar title).
    The venue's own scraper wins over aggregators; missing price/image/subtitle are filled in."""
    by_id: dict[str, Event] = {}
    by_key: dict[tuple, Event] = {}
    for ev in events:
        if ev.id in by_id:
            continue
        key = (ev.venue.casefold(), ev.start.astimezone(TZ).strftime("%Y%m%d%H%M"), norm_title(ev.title))
        if key in by_key:
            continue
        by_id[ev.id] = ev
        by_key[key] = ev
    aliases = _venue_aliases()
    groups: dict[tuple, list[Event]] = {}
    for ev in by_id.values():
        if ev.kind != "event":
            continue
        groups.setdefault((norm_venue(ev.venue, aliases), ev.start.astimezone(TZ).date()), []).append(ev)
    drop: set[str] = set()
    for evs in groups.values():
        if len(evs) < 2 or len({e.source for e in evs}) < 2:
            continue
        evs.sort(key=_richness, reverse=True)
        for i, keep in enumerate(evs):
            if keep.id in drop:
                continue
            for other in evs[i + 1:]:
                if other.id in drop or other.source == keep.source:
                    continue
                close = keep.all_day or other.all_day or abs((keep.start - other.start).total_seconds()) <= 90 * 60
                if close and similar_titles(keep.title, other.title):
                    drop.add(other.id)
                    keep.price = keep.price or other.price
                    keep.image = keep.image or other.image
                    keep.subtitle = keep.subtitle or other.subtitle
                    log.debug("duplicate: %s (%s) = %s (%s)", other.title, other.source, keep.title, keep.source)
    if drop:
        log.info("merged %d cross-source duplicates", len(drop))
    return [ev for ev in by_id.values() if ev.id not in drop]


def save_fixture(name: str, raw) -> None:
    FIXTURES.mkdir(parents=True, exist_ok=True)
    if isinstance(raw, str):
        ext = "ics" if raw.lstrip().startswith("BEGIN:VCALENDAR") else "html"
        (FIXTURES / f"{name}.{ext}").write_text(raw, encoding="utf-8")
    else:
        (FIXTURES / f"{name}.json").write_text(json.dumps(raw, ensure_ascii=False, indent=1), encoding="utf-8")


def run_scraper(mod, client: Client, today: date, save: bool) -> list[Event]:
    raw = mod.fetch(client, today)
    if save:
        save_fixture(mod.NAME, raw)
    events = []
    for ev in mod.parse(raw, today):
        ev.source = mod.NAME
        # '(cancelled)' / '[AFGELAST]' in a title → status, not part of the title
        m = re.search(r"\s*[\[(](cancel+ed|geannuleerd|afgelast|gaat niet door)[\])]\s*", ev.title, re.I)
        if m:
            ev.title = (ev.title[:m.start()] + " " + ev.title[m.end():]).strip()
            ev.status = "cancelled"
        m = re.search(r"\s*[\[(](uitverkocht|sold ?out)[\])]\s*", ev.title, re.I)
        if m:
            ev.title = (ev.title[:m.start()] + " " + ev.title[m.end():]).strip()
            if ev.status == "normal":
                ev.status = "sold_out"
        ev.free = ev.free or is_free(ev)
        try:
            ev.validate()
        except ValueError as exc:
            log.warning("[%s] dropping invalid event: %s", mod.NAME, exc)
            continue
        events.append(ev)
    return events


def outside_amsterdam() -> set[str]:
    """Venue names venues.json lists as 'buiten Amsterdam' (aggregators such as jazzin include Laren etc.)."""
    path = ROOT / "venues.json"
    if not path.exists():
        return set()
    nm = json.loads(path.read_text(encoding="utf-8")).get("not_on_map", {})
    return {k.casefold() for k, why in nm.items() if str(why).lower().startswith("buiten amsterdam")}


def unmapped_venues(events) -> list[str]:
    """Venue names that are neither in venues.json nor in its not_on_map list (map view)."""
    path = ROOT / "venues.json"
    if not path.exists():
        return []
    known = json.loads(path.read_text(encoding="utf-8"))
    names = {k.lower() for part in ("venues", "aliases", "not_on_map") for k in known.get(part, {})}
    return sorted({e.venue for e in events if e.venue.lower() not in names})


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="scraper module names to run")
    ap.add_argument("--save-fixtures", action="store_true")
    ap.add_argument("--no-cache", action="store_true")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.INFO,
                        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s", datefmt="%H:%M:%S")

    now = datetime.now(TZ)
    today = now.date()
    window_start = datetime.combine(today, datetime.min.time(), tzinfo=TZ)
    window_end = window_start + timedelta(days=WINDOW_DAYS)

    status_path = DATA / "status.json"
    old_status = json.loads(status_path.read_text()).get("venues", {}) if status_path.exists() else {}
    old_events_path = DATA / "events.json"
    old_events = json.loads(old_events_path.read_text())["events"] if old_events_path.exists() else []

    mods = all_scrapers()
    disabled = {m.NAME: m for m in mods if not getattr(m, "ENABLED", True)}
    mods = [m for m in mods if m.NAME not in disabled or (args.only and m.NAME in args.only)]
    if args.only:
        mods = [m for m in mods if m.NAME in args.only]
        if not mods:
            log.error("no scrapers match %s", args.only)
            return 2

    client = Client(use_cache=not args.no_cache)
    all_events: list[Event] = []
    status = dict(old_status) if args.only else {}
    try:
        for mod in mods:
            t0 = time.monotonic()
            entry = {
                "name": mod.VENUE,
                "url": getattr(mod, "HOMEPAGE", ""),
                "last_attempt": now.isoformat(timespec="seconds"),
                "last_success": (old_status.get(mod.NAME) or {}).get("last_success"),
                "events": 0,
                "error": None,
            }
            try:
                events = run_scraper(mod, client, today, args.save_fixtures)
                upcoming = [e for e in events if in_window(e, window_start, window_end)]
                if not events and not getattr(mod, "MAY_BE_EMPTY", False):
                    raise RuntimeError("scraper returned 0 events (site changed?)")
                all_events.extend(upcoming)
                entry.update(events=len(upcoming), last_success=now.isoformat(timespec="seconds"))
                log.info("[%s] %d events (%d in window) in %.1fs", mod.NAME, len(events), len(upcoming),
                         time.monotonic() - t0)
            except Exception as exc:  # one scraper must never break the run
                entry["error"] = f"{type(exc).__name__}: {exc}"[:300]
                log.error("[%s] FAILED: %s", mod.NAME, entry["error"])
                log.debug(traceback.format_exc())
                # keep last run's events of this source (still in window) so a hiccup doesn't empty a venue
                kept = [e for e in (_event_from_dict(d) for d in old_events if d.get("source") == mod.NAME)
                        if in_window(e, window_start, window_end)]
                all_events.extend(kept)
                entry["events"] = len(kept)
                entry["stale"] = bool(kept)
                if kept:
                    log.info("[%s] kept %d events from the previous run", mod.NAME, len(kept))
            # consecutive failed runs (for the "bron kapot" GitHub issue, see notify.py)
            entry["fail_streak"] = ((old_status.get(mod.NAME) or {}).get("fail_streak", 0) + 1) if entry["error"] else 0
            status[mod.NAME] = entry
    finally:
        client.close()

    for name, mod in disabled.items():
        if not (args.only and name in args.only):
            status[name] = {"name": mod.VENUE, "url": getattr(mod, "HOMEPAGE", ""), "disabled": True,
                            "reason": getattr(mod, "DISABLED_REASON", ""), "events": 0, "error": None,
                            "last_success": (old_status.get(name) or {}).get("last_success")}

    if args.only:
        # keep events of scrapers we didn't run, so a partial run doesn't wipe the site
        ran = {m.NAME for m in mods}
        for d in old_events:
            if d.get("source") not in ran:
                ev = _event_from_dict(d)
                if in_window(ev, window_start, window_end):
                    all_events.append(ev)

    all_events = apply_overrides(all_events, load_overrides())
    outside = outside_amsterdam()
    if outside:
        before = len(all_events)
        all_events = [e for e in all_events if e.venue.casefold() not in outside]
        if before != len(all_events):
            log.info("dropped %d events at venues outside Amsterdam", before - len(all_events))
    first_seen = {d["id"]: d.get("added") for d in old_events}
    for ev in all_events:
        ev.added = first_seen.get(ev.id) or today.isoformat()
    events = sorted(dedupe(all_events), key=lambda e: (e.start, e.venue, e.title))
    DATA.mkdir(exist_ok=True)
    generated = now.isoformat(timespec="seconds")
    (DATA / "events.json").write_text(json.dumps(
        {"generated": generated, "window_days": WINDOW_DAYS, "count": len(events),
         "events": [e.to_dict() for e in events]}, ensure_ascii=False, indent=1), encoding="utf-8")
    unmapped = unmapped_venues(events)
    if unmapped:
        log.warning("venues without coordinates (add to venues.json): %s", " | ".join(unmapped))
    status_path.write_text(json.dumps({"generated": generated, "venues": status, "unmapped_venues": unmapped},
                                      ensure_ascii=False, indent=1),
                           encoding="utf-8")
    write_ics(events, DATA / "events.ics", generated=now)

    failed = [n for n, s in status.items() if s.get("error")]
    active = [n for n, s in status.items() if not s.get("disabled")]
    log.info("wrote %d events; %d/%d scrapers ok; %d HTTP requests%s", len(events), len(active) - len(failed),
             len(active), client.requests_made, f"; FAILED: {', '.join(failed)}" if failed else "")
    return 1 if failed and len(failed) == len(active) else 0


if __name__ == "__main__":
    sys.exit(main())

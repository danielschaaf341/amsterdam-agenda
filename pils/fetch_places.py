"""One-off: Amsterdam bars/pubs from OpenStreetMap (Overpass) → site/pils/places.json.

Run by hand when the seed list should be refreshed (not in the daily workflow):
    python pils/fetch_places.py
Data © OpenStreetMap contributors, ODbL – the site credits OSM on the Pils map.
"""
from __future__ import annotations

import json
import re
import uuid
import pathlib
import sys

import requests

OUT = pathlib.Path(__file__).resolve().parent.parent / "site" / "pils" / "places.json"
QUERY = """
[out:json][timeout:90];
area["boundary"="administrative"]["admin_level"="8"]["name"="Amsterdam"]->.a;
(
  nwr["amenity"~"^(bar|pub|biergarten|nightclub)$"]["name"](area.a);
  nwr["craft"="brewery"]["name"](area.a);
);
out center tags;
"""
MIRRORS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.kumi.systems/api/interpreter"]
UA = "amsterdam-agenda pils map (one-off seed; github.com/danielschaaf341/amsterdam-agenda)"


VENUES = pathlib.Path(__file__).resolve().parent.parent / "venues.json"
NS = uuid.UUID("6f1c2a0e-6c3b-4d7e-9a51-2f4b8d1e0a77")   # fixed: ids of agenda venues never change


def _norm(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", re.sub(r"^(caf[eé]|bar|de|het|the)\s+", "", name.lower()))


def agenda_venues(osm: list[dict]) -> list[dict]:
    """The agenda's own venues (venues.json: Pllek, Paradiso, Tolhuistuin, …) – they all pour beer, but OSM often
    tags them restaurant/theatre. Skipped when an OSM bar with a similar name is within ~120 m.
    Ids are 'u-' + a stable uuid5, which the Supabase schema accepts as a place id."""
    data = json.loads(VENUES.read_text())
    out = []
    for name, v in data.get("venues", {}).items():
        lat, lng = v.get("lat"), v.get("lng")
        if lat is None or not (52.27 <= lat <= 52.44 and 4.72 <= lng <= 5.08):
            continue
        n = _norm(name)
        near = [p for p in osm if abs(p["lat"] - lat) < 0.0011 and abs(p["lng"] - lng) < 0.0018]
        if any(n and (n in _norm(p["name"]) or _norm(p["name"]) in n) for p in near if _norm(p["name"])):
            continue
        place = {"id": "u-" + str(uuid.uuid5(NS, "venue:" + name)), "name": name, "lat": round(lat, 6),
                 "lng": round(lng, 6), "kind": "venue"}
        addr = (v.get("address") or "").split(",")[0].strip()
        if re.search(r"\d", addr):                      # a street + number, not just "Noord"
            place["addr"] = addr
        out.append(place)
    return out


def main() -> int:
    last = None
    for url in MIRRORS:
        try:
            r = requests.post(url, data={"data": QUERY}, headers={"User-Agent": UA}, timeout=120)
            r.raise_for_status()
            elements = r.json()["elements"]
            break
        except (requests.RequestException, ValueError, KeyError) as e:
            last = e
            print(f"{url}: {e}", file=sys.stderr)
    else:
        raise SystemExit(f"no Overpass mirror answered: {last}")
    places = []
    for el in elements:
        t = el.get("tags", {})
        lat = el.get("lat", el.get("center", {}).get("lat"))
        lon = el.get("lon", el.get("center", {}).get("lon"))
        if lat is None or lon is None or not t.get("name"):
            continue
        street = " ".join(x for x in (t.get("addr:street"), t.get("addr:housenumber")) if x)
        place = {"id": f"osm-{el['type'][0]}{el['id']}", "name": t["name"].strip(),
                 "lat": round(lat, 6), "lng": round(lon, 6), "kind": t.get("amenity") or t.get("craft")}
        if street:
            place["addr"] = street
        places.append(place)
    places += agenda_venues(places)
    places.sort(key=lambda p: p["name"].lower())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"source": "© OpenStreetMap contributors, ODbL", "places": places},
                              ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(places)} places → {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

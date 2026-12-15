"""One-off: Amsterdam bars/pubs from OpenStreetMap (Overpass) → site/pils/places.json.

Run by hand when the seed list should be refreshed (not in the daily workflow):
    python pils/fetch_places.py
Data © OpenStreetMap contributors, ODbL – the site credits OSM on the Pils map.
"""
from __future__ import annotations

import json
import pathlib
import sys

import requests

OUT = pathlib.Path(__file__).resolve().parent.parent / "site" / "pils" / "places.json"
QUERY = """
[out:json][timeout:90];
area["boundary"="administrative"]["admin_level"="8"]["name"="Amsterdam"]->.a;
nwr["amenity"~"^(bar|pub|biergarten)$"]["name"](area.a);
out center tags;
"""
MIRRORS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.kumi.systems/api/interpreter"]
UA = "amsterdam-agenda pils map (one-off seed; github.com/danielschaaf341/amsterdam-agenda)"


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
                 "lat": round(lat, 6), "lng": round(lon, 6), "kind": t.get("amenity")}
        if street:
            place["addr"] = street
        places.append(place)
    places.sort(key=lambda p: p["name"].lower())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"source": "© OpenStreetMap contributors, ODbL", "places": places},
                              ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(places)} places → {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

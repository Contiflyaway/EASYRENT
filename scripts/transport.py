"""Refresh the London stop directory from DfT NaPTAN and the TfL Unified API."""
import csv
import io
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlencode


NAPTAN = "https://naptan.api.dft.gov.uk/v1/access-nodes?dataFormat=csv&atcoAreaCodes=490"
TFL = "https://api.tfl.gov.uk/StopPoint/Mode/tube,overground,elizabeth-line,dlr,tram,national-rail"
MODES = {"tube": "tube", "national-rail": "rail", "overground": "overground",
         "elizabeth-line": "elizabeth", "dlr": "dlr", "tram": "tram"}


def download(url):
    for attempt in range(3):
        try:
            req = Request(url, headers={"User-Agent": "EASYRENT-London/1.0"})
            with urlopen(req, timeout=90) as response:
                return response.read().decode("utf-8-sig")
        except OSError:
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))


def london_area(lat, lon):
    # Envelope for Greater London and its immediately adjoining TfL stops.
    return 51.26 <= lat <= 51.72 and -0.54 <= lon <= 0.34


def refresh():
    stops = {}
    for row in csv.DictReader(io.StringIO(download(NAPTAN))):
        if row["StopType"] != "BCT" or row["Status"].lower() != "active":
            continue
        lat, lon = float(row["Latitude"]), float(row["Longitude"])
        if london_area(lat, lon):
            stops[row["ATCOCode"]] = [row["ATCOCode"], row["CommonName"], row["LocalityName"],
                                      lat, lon, ["bus"], [], row["Indicator"]]
    if len(stops) < 10000:
        raise ValueError("London bus download is incomplete")
    rail = {}
    page = 1
    received = 0
    while True:
        params = {"page": page}
        if os.environ.get("TFL_APP_KEY"):
            params["app_key"] = os.environ["TFL_APP_KEY"]
        data = json.loads(download(TFL + "?" + urlencode(params)))
        records = data["stopPoints"]
        if data["page"] != page or not records:
            raise ValueError("Incomplete TfL page")
        for row in records:
            if row["stopType"] not in ("NaptanRailStation", "NaptanMetroStation"):
                continue
            lat, lon = row["lat"], row["lon"]
            zones = set()
            for prop in row.get("additionalProperties", []):
                if prop["key"] == "Zone":
                    zones.update(int(z) for z in prop["value"].split("/") if z.isdigit())
            if not london_area(lat, lon) and not any(1 <= z <= 6 for z in zones):
                continue
            modes = [MODES[m] for m in row["modes"] if m in MODES]
            if modes:
                rail[row["id"]] = [row["id"], row["commonName"], "", lat, lon, modes, sorted(zones), ""]
        received += len(records)
        if received >= data["total"]:
            break
        page += 1
    if len(rail) < 400:
        raise ValueError("London rail download is incomplete")
    stops.update(rail)
    return {"fetchedAt": datetime.now(timezone.utc).isoformat(),
            "stops": sorted(stops.values(), key=lambda row: (row[1].casefold(), row[0]))}


if __name__ == "__main__":
    output = Path(sys.argv[1] if len(sys.argv) > 1 else "site/data/transport.json")
    result = refresh()
    staging = output.with_suffix(".tmp")
    staging.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    staging.replace(output)
    print(f"Updated {len(result['stops'])} stops.")

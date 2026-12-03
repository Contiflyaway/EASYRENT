"""Read borough rent estimates from the newest ONS private rents bulletin."""
import csv
import io
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen


BULLETIN = "https://www.ons.gov.uk/economy/inflationandpriceindices/bulletins/privaterentandhousepricesuk/latest"


def read(url):
    if urlparse(url).hostname != "www.ons.gov.uk":
        raise ValueError("Expected an ONS source URL")
    with urlopen(Request(url, headers={"User-Agent": "EASYRENT-London/1.0"}), timeout=45) as r:
        return r.read().decode("utf-8-sig")


def load():
    page = read(BULLETIN)
    section = page.split('id="private-rents-by-property-size"', 1)[1].split("</section>", 1)[0]
    caption = re.search(r"<h6[^>]*>([^<]*England and Wales[^<]*)</h6>", section, re.I).group(1)
    month = re.search(r"England and Wales\s*\(([A-Za-z]+ \d{4})\)", caption).group(1)
    datetime.strptime(month, "%B %Y")
    chart = urljoin(BULLETIN, re.search(r'data-url="([^"]+)"', section).group(1))
    config = read(urljoin(chart, "config.js"))
    data_url = urljoin(chart, re.search(r'dataUrl:\s*["\x27]([^"\x27]+\.csv)["\x27]', config).group(1))
    rows = []
    for row in csv.DictReader(io.StringIO(read(data_url))):
        if not row["AREACD"].startswith("E09"):
            continue
        value = row["All categories"].strip()
        if value.isdigit() and int(value) > 0:
            rows.append({"name": row["AREANM"], "code": row["AREACD"], "rent": int(value)})
    if len(rows) < 30:
        raise ValueError("Incomplete London borough data")
    return {"period": month, "fetchedAt": datetime.now(timezone.utc).isoformat(),
            "sourceUrl": chart, "dataUrl": data_url, "boroughs": sorted(rows, key=lambda r: r["name"])}


if __name__ == "__main__":
    output = Path(sys.argv[1] if len(sys.argv) > 1 else "site/data/market.json")
    result = load()
    temp = output.with_suffix(".tmp")
    temp.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    temp.replace(output)
    print(f"Updated {len(result['boroughs'])} boroughs for {result['period']}.")

#!/usr/bin/env python3
"""
Build the static LL84 benchmarking snapshot served from /data/ll84.

Why: LL84 data on NYC Open Data only changes about once a year, but every
search used to query it live through a Netlify function that is cut off after
~10 seconds. A timed-out query made the report show "No LL84 data". Serving the
same rows as small static files makes lookups instant and immune to timeouts.

Output (all under data/ll84/):
  meta.json                      generated time, row counts, latest year per dataset
  lots/<boro>/<block 4 digits>.json
        {"_c": {dataset: [column names]},
         "<bbl>": {"d": {dataset: [[row values...], ...]}, "ll": [lat, lng]}}
        Lots are grouped by borough + first 4 digits of the 5-digit block,
        i.e. 10 blocks per file, so each file stays small.
  bins/<first 3 digits of BIN>.json   {"<bin>": ["<bbl>", ...]}
  addr/<boro>/<first char of house number>.json
        [[ADDRESS_UPPER, bbl, first_bin, lat, lng, year], ...]  newest year first

Rows keep their original Open Data column names so the site's existing
normalizeLL84() reads them unchanged. A row filed under several BBLs is stored
under each of them; "_i" (row id) lets the site drop duplicates.

Run:  python3 scripts/build_ll84_snapshot.py [--out data/ll84]
Network: data.cityofnewyork.us (runs in GitHub Actions, see
.github/workflows/ll84-snapshot.yml).
"""
import argparse, json, os, re, shutil, sys, time, urllib.parse, urllib.request
from collections import defaultdict
from datetime import datetime, timezone

OD = "https://data.cityofnewyork.us"

# Must mirror LL84_DATASETS in index.html (oldest → newest).
DATASETS = [
    {"id": "wcm8-aq5w", "bbl": "nyc_borough_block_and_lot", "bin": "nyc_building_identification", "year": "year_ending",
     "fields": ["energy_star_score", "national_median_energy_star", "site_eui_kbtu_ft", "national_median_site_eui",
                "natural_gas_use_kbtu", "electricity_use_grid_purchase_2", "total_ghg_emissions_metric",
                "direct_ghg_emissions_metric", "indirect_ghg_emissions_metric", "national_median_total_ghg",
                "list_of_all_property_use", "fuel_oil_2_use_kbtu", "fuel_oil_4_use_kbtu", "district_steam_use_kbtu"]},
    {"id": "usc3-8zwd", "bbl": "nyc_borough_block_and_lot_bbl", "bin": "nyc_building_identification_number_bin", "year": "year_ending",
     "fields": ["energy_star_score", "national_median_energy_star_score", "site_eui_kbtu_ft", "national_median_site_eui_kbtu_ft",
                "natural_gas_use_kbtu", "electricity_use_grid_purchase_and_generated_from_onsite_renewable_systems_kwh",
                "total_ghg_emissions_metric_tons_co2e", "direct_ghg_emissions_metric_tons_co2e",
                "indirect_ghg_emissions_metric_tons_co2e", "national_median_total_ghg_emissions_metric_tons_co2e",
                "list_of_all_property_use_types_at_property", "fuel_oil_2_use_kbtu", "fuel_oil_4_use_kbtu",
                "district_steam_use_kbtu"]},
    {"id": "7x5e-2fxh", "bbl": "nyc_borough_block_and_lot", "bin": "nyc_building_identification", "year": "year_ending",
     "fields": ["energy_star_score", "national_median_energy_star", "site_eui_kbtu_ft", "national_median_site_eui",
                "natural_gas_use_kbtu", "electricity_use_grid_purchase_2", "total_ghg_emissions_metric",
                "direct_ghg_emissions_metric", "indirect_ghg_emissions_metric", "national_median_total_ghg",
                "list_of_all_property_use", "fuel_oil_2_use_kbtu", "fuel_oil_4_use_kbtu", "district_steam_use_kbtu"]},
    {"id": "5zyy-y8am", "bbl": "nyc_borough_block_and_lot", "bin": "nyc_building_identification", "year": "report_year",
     "fields": ["energy_star_score", "national_median_energy_star", "site_eui_kbtu_ft", "national_median_site_eui",
                "natural_gas_use_kbtu", "electricity_use_grid_purchase_1", "total_location_based_ghg",
                "direct_ghg_emissions_metric", "indirect_location_based_ghg", "national_median_total_location",
                "list_of_all_property_use", "fuel_oil_2_use_kbtu", "fuel_oil_4_use_kbtu", "district_steam_use_kbtu"]},
]
COMMON = ["property_name", "year_built", "latitude", "longitude", "address_1", "address_1_self_reported",
          "postal_code", "borough"]
PLUTO = "64uk-42ks"
# NYS Final Disadvantaged Communities (2023), one row per 2010 census tract (geoid)
DAC = ("https://data.ny.gov", "2e6c-s6fp")
COUNTY_FIPS = {"1": "061", "2": "005", "3": "047", "4": "081", "5": "085"}
PAGE = 50000


def get_json(url, tries=5):
    for t in range(tries):
        try:
            req = urllib.request.Request(url, headers={"Accept": "application/json",
                                                       "User-Agent": "NYCEnergyWatch-snapshot/1.0"})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if t == tries - 1:
                raise
            wait = 5 * (t + 1)
            print(f"  retry {t+1} after {wait}s: {e}", file=sys.stderr)
            time.sleep(wait)


def columns_of(ds_id):
    meta = get_json(f"{OD}/api/views/{ds_id}.json")
    return {c["fieldName"] for c in meta.get("columns", [])}


def fetch_all(ds_id, select, where=None, host=OD):
    rows, offset = [], 0
    while True:
        q = {"$limit": PAGE, "$offset": offset, "$order": ":id"}
        if select:
            q["$select"] = ",".join(select)
        if where:
            q["$where"] = where
        page = get_json(f"{host}/resource/{ds_id}.json?" + urllib.parse.urlencode(q))
        rows.extend(page)
        print(f"  {ds_id}: {len(rows)} rows", file=sys.stderr)
        if len(page) < PAGE:
            return rows
        offset += PAGE


def norm_bbl(v):
    """'1-01265-7501' / '1012657501' / '1012657501.0' → '1012657501', else ''."""
    s = re.sub(r"[-\s]", "", str(v or "")).strip()
    s = re.sub(r"\.\d+$", "", s)
    if not s.isdigit() or len(s) > 10:
        return ""
    s = s.zfill(10)
    return s if s[0] in "12345" and s != "0" * 10 else ""


def split_bbls(v):
    out = []
    for part in re.split(r"[;,]", str(v or "")):
        b = norm_bbl(part)
        if b and b not in out:
            out.append(b)
    return out


def split_bins(v):
    out = []
    for part in re.split(r"[;,]", str(v or "")):
        p = part.strip()
        if re.fullmatch(r"[1-5]\d{6}", p) and p not in out:
            out.append(p)
    return out


def tract_geoid(bbl, tract2010):
    """PLUTO tract2010 ('431', '109.01') + borough → 11-digit 2010 census tract GEOID."""
    t = str(tract2010 or "").strip()
    if not t or bbl[0] not in COUNTY_FIPS:
        return ""
    whole, _, dec = t.partition(".")
    if not whole.isdigit() or (dec and not dec.isdigit()):
        return ""
    return "36" + COUNTY_FIPS[bbl[0]] + whole.zfill(4) + (dec or "").ljust(2, "0")[:2]


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False, sort_keys=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/ll84")
    ap.add_argument("--fixture", help="JSON file {dataset_id: [rows], '64uk-42ks': [rows]} instead of downloading")
    args = ap.parse_args()

    fixture = json.load(open(args.fixture)) if args.fixture else None

    lots = defaultdict(lambda: {"d": defaultdict(list)})   # bbl → entry
    cols_by_ds = {}
    bin_index = defaultdict(set)
    addr_rows = []   # (addr, bbl, bin, lat, lng, year)
    meta = {"generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "datasets": {}}

    for ds in DATASETS:
        wanted = [ds["bbl"], ds["bin"], ds["year"]] + ds["fields"] + COMMON
        if fixture is not None:
            rows = fixture.get(ds["id"], [])
            have = set(wanted)
        else:
            have = columns_of(ds["id"])
        select = [c for c in dict.fromkeys(wanted) if c in have]
        missing = [c for c in dict.fromkeys(wanted) if c not in have]
        if missing:
            print(f"{ds['id']}: columns not in dataset (skipped): {missing}", file=sys.stderr)
        if ds["bbl"] not in select or ds["year"] not in select:
            sys.exit(f"{ds['id']}: key column missing — dataset schema changed, aborting")
        if fixture is None:
            rows = fetch_all(ds["id"], select)
        if len(rows) < (1 if fixture is not None else 1000):
            sys.exit(f"{ds['id']}: only {len(rows)} rows — refusing to write a broken snapshot")

        cols = ["_i"] + select
        cols_by_ds[ds["id"]] = cols
        years = set()
        for i, r in enumerate(rows):
            bbls = split_bbls(r.get(ds["bbl"]))
            if not bbls:
                continue
            vals = [i] + [r.get(c) for c in select]
            while vals and vals[-1] is None:   # trim trailing nulls
                vals.pop()
            for b in bbls:
                lots[b]["d"][ds["id"]].append(vals)
            bins = split_bins(r.get(ds["bin"]))
            for n in bins:
                bin_index[n].add(bbls[0])
            yr = str(r.get(ds["year"]) or "")[:4]
            if yr.isdigit():
                years.add(int(yr))
            if ds["id"] == DATASETS[-1]["id"]:
                addr = re.sub(r"\s+", " ", str(r.get("address_1") or "")).strip().upper()
                if addr and re.match(r"^\d", addr):
                    lat = r.get("latitude"); lng = r.get("longitude")
                    addr_rows.append((addr, bbls[0], bins[0] if bins else "",
                                      float(lat) if lat else None, float(lng) if lng else None,
                                      int(yr) if yr.isdigit() else 0))
        meta["datasets"][ds["id"]] = {"rows": len(rows), "maxYear": max(years) if years else None}

    # Coordinates (map fallback) and 2010 census tract from PLUTO for every lot.
    if fixture is not None:
        pluto = fixture.get(PLUTO, [])
        dac_rows = fixture.get(DAC[1], [])
    else:
        try:
            pluto = fetch_all(PLUTO, ["bbl", "latitude", "longitude", "tract2010"])
        except Exception as e:  # noqa: BLE001 — coordinates/DAC are optional
            print(f"PLUTO download failed, continuing without coords/DAC: {e}", file=sys.stderr)
            pluto = []
        try:
            dac_rows = fetch_all(DAC[1], ["geoid", "dac_designation"], host=DAC[0])
        except Exception as e:  # noqa: BLE001
            print(f"DAC download failed, continuing without DAC flags: {e}", file=sys.stderr)
            dac_rows = []
    dac = {str(r.get("geoid")): (str(r.get("dac_designation", "")).lower().startswith("designated")) for r in dac_rows}
    pl = nd = ndac = 0
    for p in pluto:
        b = norm_bbl(p.get("bbl"))
        if b not in lots:
            continue
        if p.get("latitude") and p.get("longitude"):
            lots[b]["ll"] = [round(float(p["latitude"]), 6), round(float(p["longitude"]), 6)]
            pl += 1
        g = tract_geoid(b, p.get("tract2010"))
        if dac and g in dac:
            lots[b]["dac"] = 1 if dac[g] else 0
            nd += 1
            ndac += dac[g]
    meta["plutoCoords"] = pl
    meta["dac"] = {"source": "NYS Final Disadvantaged Communities 2023 (data.ny.gov 2e6c-s6fp)",
                   "tracts": len(dac), "lotsMatched": nd, "lotsInDAC": ndac}

    # ── write ──
    tmp = args.out.rstrip("/") + ".tmp"
    shutil.rmtree(tmp, ignore_errors=True)

    shards = defaultdict(dict)
    for b, e in lots.items():
        entry = {"d": {k: v for k, v in e["d"].items()}}
        if "ll" in e:
            entry["ll"] = e["ll"]
        if "dac" in e:
            entry["dac"] = e["dac"]
        shards[(b[0], b[1:5])][b] = entry
    for (boro, blk), entries in shards.items():
        used = {ds for e in entries.values() for ds in e["d"]}
        entries["_c"] = {ds: cols_by_ds[ds] for ds in sorted(used)}
        write_json(f"{tmp}/lots/{boro}/{blk}.json", entries)

    bshards = defaultdict(dict)
    for n, bbls in bin_index.items():
        bshards[n[:3]][n] = sorted(bbls)
    for k, v in bshards.items():
        write_json(f"{tmp}/bins/{k}.json", v)

    addr_rows.sort(key=lambda a: (-a[5], a[0]))
    seen, ashards = set(), defaultdict(list)
    for a in addr_rows:
        key = (a[0], a[1])
        if key in seen:
            continue
        seen.add(key)
        ashards[(a[1][0], a[0][0])].append(list(a))
    for (boro, ch), v in ashards.items():
        write_json(f"{tmp}/addr/{boro}/{ch}.json", v)

    meta["lots"] = len(lots)
    meta["bins"] = len(bin_index)
    meta["files"] = {"lots": len(shards), "bins": len(bshards), "addr": len(ashards)}
    write_json(f"{tmp}/meta.json", meta)

    shutil.rmtree(args.out, ignore_errors=True)
    os.makedirs(os.path.dirname(args.out.rstrip("/")) or ".", exist_ok=True)
    os.rename(tmp, args.out)
    print(json.dumps(meta, indent=1))


if __name__ == "__main__":
    main()

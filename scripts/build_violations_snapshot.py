#!/usr/bin/env python3
"""
Daily snapshot of OPEN classic DOB violations the report uses: EARCX (LL87 energy
audit / retro-commissioning) and EGRADE (LL33 energy grade), from NYC Open Data
dataset 3h2n-5cm9 (DOB Violations).

Why: that dataset is very slow to query live (2-15 s, often past the Netlify
function's 10 s limit), which delayed every report and sometimes dropped the
violations entirely. The open EARCX/EGRADE subset is small, so it is published
with the site and refreshed daily by .github/workflows/violations-snapshot.yml.

Output (under data/viol/):
  meta.json
  bin/<first 3 digits of BIN>.json        {"<bin>": [row, ...]}
  lot/<boro>/<block 4 digits>.json        {"<bbl>": [row, ...]}
Rows keep Open Data column names, exactly as the live query returns them.
"""
import argparse, json, os, re, shutil, sys
from collections import defaultdict
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(__file__))
from build_ll84_snapshot import fetch_all, write_json  # noqa: E402

DS = "3h2n-5cm9"
WHERE = ("(violation_type_code like '%EARCX%' OR violation_type_code like '%EGRADE%') "
         "AND (disposition_date IS NULL OR disposition_date='')")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/viol")
    ap.add_argument("--min-rows", type=int, default=50)
    args = ap.parse_args()

    rows = fetch_all(DS, None, WHERE)   # all columns, same as the live query
    if len(rows) < args.min_rows:
        sys.exit(f"only {len(rows)} open EARCX/EGRADE violations — refusing to write a broken snapshot")
    rows.sort(key=lambda r: str(r.get("issue_date") or ""), reverse=True)   # newest first, like the live query

    by_bin = defaultdict(lambda: defaultdict(list))
    by_lot = defaultdict(lambda: defaultdict(list))
    for r in rows:
        r = {k: v for k, v in r.items() if v not in (None, "")}
        b = str(r.get("bin") or "").strip()
        if re.fullmatch(r"[1-5]\d{6}", b):
            by_bin[b[:3]][b].append(r)
        boro, block, lot = str(r.get("boro") or ""), str(r.get("block") or ""), str(r.get("lot") or "")
        if boro in "12345" and boro and block.isdigit() and lot.isdigit():
            bbl = boro + block.zfill(5)[-5:] + lot.zfill(5)[-4:]
            by_lot[(boro, bbl[1:5])][bbl].append(r)

    tmp = args.out.rstrip("/") + ".tmp"
    shutil.rmtree(tmp, ignore_errors=True)
    for k, v in by_bin.items():
        write_json(f"{tmp}/bin/{k}.json", v)
    for (boro, blk), v in by_lot.items():
        write_json(f"{tmp}/lot/{boro}/{blk}.json", v)
    meta = {"generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "dataset": DS, "rows": len(rows), "files": {"bin": len(by_bin), "lot": len(by_lot)}}
    write_json(f"{tmp}/meta.json", meta)
    shutil.rmtree(args.out, ignore_errors=True)
    os.makedirs(os.path.dirname(args.out.rstrip("/")) or ".", exist_ok=True)
    os.rename(tmp, args.out)
    print(json.dumps(meta, indent=1))


if __name__ == "__main__":
    main()

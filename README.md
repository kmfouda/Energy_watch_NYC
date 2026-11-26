# NYC Energy Watch — Developer Reference

Compliance dashboard for NYC building energy laws (LL84, LL87, LL88, LL95, LL97).
Static site deployed on Netlify. No build step — `index.html` is a single self-contained file.

Last updated: August 2026 (LL84 union fix, Article 321 screen, fuel flow chart)

---

## Site structure

| File | Purpose |
|---|---|
| `index.html` | Main dashboard. Search, report rendering, all business logic. ~4,900 lines. |
| `nycenergymap.html` | D3 choropleth of Site EUI by ZIP. Contains an inline `DATA` object (per-ZIP stats) and `GEO` object (ZIP boundaries). |
| `insights.html` | Blog index. Article cards come from the `RESOURCES` array near the bottom. |
| `insights/*.html` | Individual articles. `post-template.html` is the starting point for new ones. |
| `privacy.html`, `terms.html` | Legal pages. |

All pages share the same header (white, sticky, 60px logo) and the 5-column `footer-v2`.
The homepage header is the exception — it has nav links and a search bar the others don't.

---

## Data sources

### 1. CBL Google Sheet (authoritative)

NYC DOB's Covered Buildings List. **This is the source of truth for which buildings
are subject to which laws.**

```
Sheet ID: 1HQqHYs0PlKQiALOJeAOE9hULJRDKrBTWcIdcE-yck4k
Queried via: Google Visualization API (gviz/tq)
```

| Column | Contents |
|---|---|
| A | BBL (10-digit, tax lot) |
| B | BIN (7-digit, individual building) |
| C | On LL97 CBL (Y/N) |
| D | LL97 Compliance Pathway (0–4) |
| E | On LL84 CBL (Y/N) |
| F | Required to Report Water Data |
| G | On LL88 CBL (Y/N) |
| H | On LL87 (Y/N) |
| I | DOF BBL Address |
| J | DOF BBL Zip Code |
| K | DOF BBL Building Count |
| L | DOF BBL Gross Square Feet |

**Critical concept:** one BBL (tax lot) can contain many BINs (individual buildings),
each with its own LL97 pathway. LL97 follows the BIN. LL84 is filed per BBL.

### 2. NYC Open Data (Socrata)

| Dataset | ID | Used for |
|---|---|---|
| DOB Violations | `3h2n-5cm9` | EARCX violations (and EGRADE only as a BBL fallback when no BIN) |
| DOB Safety Violations | `855j-jady` | Matched by `EN-BENCH` (LL84), `EN-EGRDEA` (LL33), `EN-LL97320`, `EN-LL97321`, with no FTF/FTP/DQ/FTX prefix, since DOB uses several prefixes per law (e.g. `FTF-EN-BENCH` and `DQ-EN-BENCH`, `FTF-EN-LL97320` and `FTX-EN-LL97320`) |
| LL84 Benchmarking | `5zyy-y8am` (+ older years) | EUI, ENERGY STAR score, GFA, `all_bins` |

LL84 data is **consultant-submitted and error-prone**. Filings routinely omit BINs,
duplicate across consultants, or misreport use types. Treat it as a claim, not a fact.

---

## Size thresholds

| Building size | On LL84 CBL | On LL97 CBL |
|---|---|---|
| < 10,000 sq ft | No | No |
| 10,000 – 25,000 sq ft | Yes | **No** |
| > 25,000 sq ft | Yes | Yes |

A building can therefore be required to benchmark but not required to meet carbon limits.
Always read columns C and E rather than inferring from square footage.

---

## Search flow

Three entry modes, two code paths, one shared tail.

```
User input
    │
    ├── Address ──► geocodeByAddress()      queries LL84 by street address
    │                    │                  returns first match's BIN + BBL + lat/lng
    │                    ▼
    │              runBuildingSearch()
    │                    │
    ├── BBL ──────► doSearch()              normalize to 10 digits, query Violations
    │                    │                  by boro/block/lot to get a BIN
    │                    │
    └── BIN ──────► doSearch()              1. lookupBBLByBIN()   ◄── CBL sheet FIRST
                         │                  2. Violations API      (fallback)
                         │                  3. LL84                (last resort)
                         ▼
                  finalizeSearch()          ◄── SHARED TAIL
                         │
                         ├── fetchViolations() ─┐ in parallel
                         ├── fetchLatestLL84() ─┘
                         ├── renderDash()
                         ├── _setCached()
                         └── runBINCompletenessAudit()  (background)
                                  │
                                  ▼
                            applyBINAuditToUI()
```

### Why the BIN path checks the CBL first

A BIN can be in DOB's official list, have no violations on record, and be absent from
any LL84 filing. Before this change such a BIN was unfindable — including BINs our own
audit had just flagged as missing. The CBL lookup closes that loop.

### `finalizeSearch()` — read this before editing search

`doSearch()` and `runBuildingSearch()` used to be near-duplicate 100-line functions.
The same fix had to be applied to both, three separate times, and each time one was
missed — causing bugs where address search behaved differently from BBL search.

Everything after BBL/BIN resolution now lives in `finalizeSearch()`.
**Add new post-resolution logic there, not in either caller.**

The callers differ only in:
- how they resolve BBL/BIN from user input
- the `addressFallback` function passed to `finalizeSearch()`

### LL84 fetching: union, never fallback

`fetchLatestLL84()` and `_loadHistLL84()` each run **both** the BIN query and the BBL
query in parallel and concatenate the results. `_dedupeLL84()` then collapses by year,
keeping the record with the most BINs.

This is not an optimisation — it is correctness. A building's filing BIN can change
between years: DOB reassigns BINs on alteration or merge, and consultants sometimes
pick a different BIN off the same lot. The old code ran the BBL query only when the
BIN query returned nothing, so **any year filed under a different BIN vanished**.

Worked example, BBL `1009950033`:

| Years | Filed under |
|---|---|
| 2019–2023 | BIN 1813351 (not on the CBL) |
| 2024 | BIN 1087268 (the CBL BIN) |

Searching BIN 1087268 returned 2024, which is non-empty, so the BBL query never fired
and 2022–2023 disappeared. The older years only survived because of a hardcoded
`_BIN_ALIASES = {'1087268':'1813351'}` map patching this one building by hand. The
union fix handles this and every similar building generically; the alias map is gone.

The BBL query is self-validating: any row it returns has already declared this BBL as
its own, so unioning cannot pull in another property's data.

---

## Multi-BIN completeness audit

Cross-references DOB's official BIN list for a BBL against the BINs appearing in the
LL84 filings. Checks **both directions**, because they are different problems.

| Direction | Meaning |
|---|---|
| In CBL, not in LL84 | Consultant under-reported. Real buildings never benchmarked. |
| In LL84, not in CBL | The filing claims a building DOB doesn't list on this lot. Mistyped BIN, demolished or merged building, or a BIN from an adjacent lot. |

Coverage is judged against the **most recent** filing that reports any BINs.
Stray BINs are hunted across **every** year, since a building's filing BIN can change
and a stray can sit in an older filing while the latest one looks clean.

### Functions

| Function | Role |
|---|---|
| `fetchComplianceData_v2(bbl)` | Returns **all** BINs for a BBL from the CBL sheet. Returns an array. |
| `fetchComplianceData(bbl)` | **Legacy.** Single BIN (`LIMIT 1`). Kept as fallback; not used in the search path. |
| `lookupBBLByBIN(bin)` | Reverse lookup, BIN → BBL, from the CBL sheet. Tried first on BIN search. |
| `extractLL84BINs(ll84Data)` | Returns `{bins, year, byYear}` — the newest filing's BINs, its year, and a per-year map. |
| `buildBINCompletenessAudit(official, ll84, byYear)` | Diffs both directions. Returns the audit object. |
| `runBINCompletenessAudit(bbl, ll84)` | Orchestrates the above. Called from `finalizeSearch()`. |
| `renderBINAuditCard(audit)` | Builds the Compliance Overview card HTML. |
| `applyBINAuditToUI(audit)` | Injects the card, the BIN row note, and re-renders summary blocks. |

### Audit object shape

```js
{
  officialBINs: [ { bin, ll97, ll97Pathway, ll84, ll88, ll87 }, ... ],
  ll84BINsCovered: ['1077335', '1088314'],
  completeness: { total, covered, missing, extra, percentage },
  missingBINs: [ ...same shape as officialBINs ],
  extraBINs:   ['1813351'],                          // in LL84, not on CBL
  extraDetail: [ { bin:'1813351', years:['2022','2023'] } ],
  ll84FilingYear: '2024',                            // which filing coverage was judged against
  dataQualityFlags: ['⚠️ 6 of 9 buildings missing...'],
  summaryText: '...'
}
```

Stored globally as `window._binCompletionAudit` and cached alongside the search result.

### Where it surfaces

1. **Building Info card** — orange note under the BIN(s) row
2. **Executive Summary** — amber "Data quality note" paragraph, covering both directions
3. **Multi-BIN Compliance Overview card** — full breakdown, sits between the exec summary
   and recommended actions inside `#full-report`
4. **Recommended Actions** — red "Immediate" item to review the filing with the consultant

The card hides itself only when `total === 1 && missing === 0 && extra === 0`.
A stray BIN on a single-BIN lot still warrants showing it.

### Worked examples

**Under-reporting.** BBL `1000030001` (10 Battery Park):
- CBL lists **9 BINs** — three on CP4, six on CP0
- Most recent LL84 filing covers **3 BINs**
- Audit reports **6 missing, 33% coverage**

**Stray BIN.** BBL `1009950033`:
- CBL lists **one BIN**, 1087268
- 2024 filed under 1087268; 2019–2023 filed under **1813351**, which is not on the CBL
- Audit reports **1 extra**, naming the years it appeared in

The second case is the better demonstration of the tool: five of six filings used a BIN
DOB doesn't associate with the lot, and nothing in the filing process flagged it.

---

## Violations

Two datasets, six violation codes, five penalty amounts.

| Code | Dataset | Display name | Penalty |
|---|---|---|---|
| EGRADE | `855j-jady` (`FTP-EN-EGRDEA`) | Energy Grade — LL33 | $1,250 |
| EARCX | `3h2n-5cm9` | Energy Audit / Retro-commissioning — LL87 | $5,000 |
| BENCH | `855j-jady` | Benchmarking — LL84 | $500 |
| LL97320 (number `NOD-FTF/FTX-EN-…LL97320-…`) | `855j-jady` | GHG Emissions — LL97 (Article 320) | **Not determined** — Notice of Violation; the penalty is set by OATH (NYC Office of Administrative Trials and Hearings) after a hearing. Shown as "Set by OATH" / "TBD", counted as $0 in totals |
| LL97320N | `855j-jady` (`FTF/FTX-EN-LL97320`, number `YYYY-BIN-FTF-320` / `YYYY-BIN-FTX-320`) | GHG Emissions — LL97 (Article 320), non-NOD record | **Not determined** — DOB's page shows Civil Penalty Status *Due*; the amount varies and is not in open data ($0.00 on `2025-5122734-FTF-320`, **$21,175.33** on `2025-1001011-FTX-320`). Not a warning-only notice. Counted as $0 in totals; card says to check DOB's page. |
| LL97321 | `855j-jady` (`FTF-EN-LL97321`, number `VIO-FTF-EN-2025LL97321-…`) | GHG Emissions — LL97 (Article 321) | **$10,000** |
| LL97321N | `855j-jady` (`FTF-EN-LL97321`, number `YYYY-BIN-FTF-321`) | GHG Emissions — LL97 (Article 321) notice | **$0** |

LL97320 violations are Notices of Violation: DOB states no amount because the penalty is set by OATH after a hearing. They are counted as $0 in totals and shown as "TBD" / "Set by OATH", with a note under the violations card. (The Article 321 notice, `YYYY-BIN-FTF-321`, is different: DOB's page shows No Civil Penalty, $0.00.)

**Violation guidance on the cards.** `violationGuide()` maps each number pattern to DOB's typical remark text (copied from DOB's violation pages), a plain explanation, and a suggested action or warning. `FTF` = failure to file (remark cites Ad Code §28-320.3.7 / 1 RCNY §103-14); `FTX` = annual emissions limit exceeded (§28-320.3); Article 321 violation cites §28-321.3 / 1 RCNY §103-17(B). The remark row is labelled "Typical DOB remark" because it is pattern-based, not read from the record.

**Executive Summary and Recommended Actions.** `buildViolationAlerts()` and `llViolationCounts()` read `window._reportViolations` and surface: Article 321 violations (count x $10,000), Article 320 NODs (penalty set by OATH, status Due), and notices of either article (warning that they precede violations).

**Article 320 has two number formats, but unlike Article 321 both carry a penalty:** `NOD-…` are Notices of Violation sent to OATH; `YYYY-BIN-FTF/FTX-320` records also show penalty Due. Each record covers one reporting year (DOB's Applicable YearMonth varies: seen 2024, 2025, 2026), so a building can have both.

**LL97321 penalty comes from DOB's violation page, not the dataset.** The `855j-jady` data states no penalty amounts. DOB's page shows Civil Penalty Due $10,000 for `VIO-FTF-EN-2025LL97321-…` numbers, and No Civil Penalty / $0.00 for the `YYYY-BIN-FTF-321` notice for the same building, so only the first is counted.

**LL33 moved to `855j-jady`.** The classic dataset's newest EGRADE record is dated 2025-09-03; `855j-jady` also carries violations issued since (e.g. the 2026-03-06 batch). Every classic EGRADE record sampled also existed in `855j-jady`, under a differently formatted violation number, so with a BIN we read LL33 only from `855j-jady` to avoid double-counting.

Penalty amounts live in one function, `violationPenalty()` in `index.html`. Change them there.

**Detection gotcha:** the API's `violation_type` field isn't reliable for LL97320.
Detection also checks the `violation_number` format (`YYYY-BIN-FTF-320`). Both the
penalty table in `doSearch` and the display logic in `vr()` must agree — they're in
separate places and have drifted before.

---

## LL97 pathways

```js
CP0 — Article 320 standard.        First report due 5/1/2025, annual thereafter.
CP1 — Article 320 delayed start.   First report due 5/1/2027.
CP2 — Article 320 long deferral.   First report due 5/1/2036.
CP3 — Article 321 (affordable /    One-time report, due 5/1/2025 unless extended by DOB.
      houses of worship)            Performance or Prescriptive (PECM) pathway.
CP4 — City-owned portfolio.        Portfolio-level, annual 5/1 filing.
```

### Emission limits by property type (2024–2029)

| Property type | tCO₂e / sq ft |
|---|---|
| Multifamily Housing | 0.00675 |
| Office | 0.00758 |
| Hotel | 0.00987 |
| Retail Store | 0.01181 |

Source: [NYC DOB — Property Types & Emission Limit Groups](https://web.archive.org/web/20240410191436/https://www.nyc.gov/assets/sustainablebuildings/downloads/pdfs/property_types_limit_groups_20221005.pdf)

A hotel is allowed ~46% more than multifamily; retail ~75% more. Comparing a building
against its ZIP average rather than its property-type baseline gives misleading results.

### Article 321 pathway screen (CP3 only)

`screenArticle321()` fires only when the CBL reports pathway 3. Article 321 buildings
file a one-time report (DOB's deadline was 5/1/2025 unless extended; shown only in the Next Important Deadlines box, not in the Article 321 panel text) and choose between:

- **Performance Pathway** — demonstrate emissions at or below the 2030–2034 limit
- **Prescriptive Pathway** — install the prescribed measures (PECMs) regardless of outcome

The screen compares **current reported emissions** (`emissions[0]`) against the
**2030–2034 threshold** (`thresholds[1]`) and reports which route looks available,
plus the percentage cut needed to reach Performance.

Renders via `renderArticle321Screen()` in the Executive Summary only, not in
Recommended Actions.

> **Open question.** Comparing today's emissions against a future threshold is the
> conservative reading. The alternative is comparing `emissions[1]` against
> `thresholds[1]`, since the grid coefficient halves by 2030 and an electricity-heavy
> building's calculated emissions fall without any work being done. Same building,
> potentially opposite advice. Currently deliberately conservative.

---

## Fuel flow chart

`rFuelFlow(ll84)` renders an alluvial diagram of site energy by fuel, one column per
reporting year, ribbons connecting the same fuel between years. Sits between the LL84
benchmarking card and the full utility table.

**Column heights scale with absolute total site energy, not normalised to 100%.**
The tallest year fills the canvas; others scale by `yearTotal / maxYearTotal`. This is
deliberate — the reader must see consumption rise and fall, not just composition.
Do not add a percentage toggle.

| Function | Role |
|---|---|
| `ffToKBtu(ll84)` | LL84 rows → per-year fuel totals in kBtu. Pure. |
| `ffGeometry(years)` | Column positions, segment heights, ribbon paths. Pure, no DOM. |
| `ffNarrative(years, active)` | Trend sentence, computed from the data. |
| `ffDataQualityFlag(years)` | Flags a fuel swinging >3× YoY while total moves <25%. |
| `rFuelFlow(ll84)` | Assembles the card. |

Electricity converts at 3.412 Btu/kWh. Every other fuel is already kBtu — do not
convert again. Only fuels non-zero in at least one year are drawn.

Canvas height is computed per render from the lowest drawn element, so there is no
dead space when a building has no sub-2% fuels needing leader labels.

Currently covers five fuels: electricity, gas, oil #2, oil #4, steam. Oil #5/6, diesel
and propane are in the spec but absent from the Socrata schema — add to `FF_FUELS` and
`ffToKBtu()` if they ever appear.

---

## Caching

In-memory `Map`, 10-minute TTL, keyed on **both** identifiers via `_cacheKey(bbl, bin)`
which returns `"<bbl>|<bin>"`.

```js
_cacheKey(bbl, bin)  // "1009950033|1087268"
_getCached(key)      // null if absent or expired
_setCached(key, data)
_applyCacheHit(hit)  // renderDash + restore audit UI
```

**Why both identifiers.** The key used to be BBL alone, falling back to `bin:<n>`.
Once BIN search started resolving BIN → BBL through the CBL, every BIN on a lot
collapsed onto one cache entry — so searching a specific BIN could return a sibling
BIN's report. Keying on the pair keeps each entry point distinct.

**Cache hits skip all API calls, including the audit.** Anything the audit callback
does to the DOM must also happen in `_applyCacheHit()`, or a cached render will look
different from a fresh one. This caused a real bug: searching a BBL then one of its
BINs produced an Executive Summary referencing a Compliance Overview card that hadn't
been rendered.

---

## Global state

Set during search, read by the report builders:

```js
window._binCompletionAudit      // full audit object
window._reportCompliance        // first BIN's compliance record (legacy shape)
window._reportOpenViolations    // count
window._reportCivilPenaltyTotal // dollars
window._ll84Cache               // historical LL84 records
window._ll84Data                // latest LL84 fetch (debugging)
window._printAddress            // \
window._printBBL                //  } used by print footer + event logging
window._printBIN                // /
window._printSearchToken        // increments per search; guards stale async callbacks
_searchSeq                      // same idea, guards stale renders
```

`_printSearchToken` and `_searchSeq` both exist to prevent a slow response from an
abandoned search overwriting the current one. Check them before any DOM mutation
inside an async callback.

---

## Email gate

The report is gated. `#full-report` is `display:none` until `unlockReport()` runs,
which requires email + role, logs the unlock to Google Sheets via
`/.netlify/functions/log-event`, and calls `_populateSummaryBlocks()`.

Anything placed inside `#full-report` is invisible until unlock. This is why the
Compliance Overview card sits there — it's premium content, not a teaser.

If an audit resolves *after* unlock, `applyBINAuditToUI()` re-runs
`_populateSummaryBlocks()` so the summary picks up the new data.

---

## The Energy Map

D3 + Mercator projection, `fitExtent` to the container, re-renders on window resize.

- All drawn elements live inside a `<g class="zoom-layer">` so `d3.zoom` can transform
  them as one unit. **Append to `g`, never to `svg`** — anything appended directly to
  the SVG won't pan or zoom with the map.
- Zoom range 1×–12×, `translateExtent` prevents dragging into empty space
- ZIP borders use `vector-effect: non-scaling-stroke` so they stay hairline when zoomed
- `.content` has an explicit `height: calc(100vh - 185px)` — 185px is header + topbar + nav

### `DATA` object fields (per ZIP)

```js
eui, no_eui, income, borough, neighborhood, nta, gfa, type,
elec, gas, steam, oil, z
```

`type` is the dominant property type by GFA. `no_eui` marks ZIPs with buildings but no
usable EUI.

---

## Blog articles

New posts: copy `insights/post-template.html`, then add an entry to the `RESOURCES`
array in `insights.html`. Order in the array is order on the page.

```js
{
  id: 'unique-slug',
  type: 'Blog',              // or 'Case Study'
  title: '...',
  description: '...',
  date: 'Jul–Aug 2026',
  readTime: '8 min read',
  icon: 'chart-bar',         // see ICONS map in insights.html
  slug: 'insights/filename', // no .html extension
  fileId: ''                 // Google Drive ID, for gated PDFs
}
```

### Live-data articles

`insights/energy-equity-eui-income.html` computes its findings in the browser rather
than hardcoding them. It fetches `/nycenergymap.html`, extracts the inline `DATA`
object with a brace-depth walker (not regex — lazy quantifiers hang on an 85k-char
string), computes a Pearson correlation, and picks one of three prose variants based
on the result. The article stays accurate as the underlying data changes.

The pattern is reusable for any analysis piece that should track live data.

### House style

Avoid em-dashes as decorative connectors. Heavy dash use reads as AI-generated and is
being penalised in search. Use periods, commas, or colons instead.

---

## Deployment

Push to `main` on GitHub, Netlify auto-deploys.

```powershell
# PowerShell — note the semicolon, && is not valid
git add -A ; git commit -m "message" ; git push
```

No build step. `index.html` ships as written.

---

## Known rough edges

- **`index.html` is one 4,900-line file.** Splitting it would mean introducing a build
  step. Tolerable for now, but growing.
- **`nycenergymap.html` has ~85k tokens of inline JSON** on two lines. Editing near
  those lines with automated tools is painful. Worth extracting to a `.json` file.
- **`fetchComplianceData()` (v1) is dead code** but retained as a fallback. Remove once
  v2 has proven itself in production.
- **Violation penalty amounts are hardcoded in two places** — the reducer in `doSearch`
  and the `vr()` display function. They must be kept in sync manually.
- **LL97 emission coefficients live in three arrays** — `ELEC_COEFF`, `ELEC_C`, and
  `_SP_ELEC_C`, plus a single inline value in the stat card. A DOB revision means four
  edits. Worth consolidating into one `LL97_COEFFICIENTS` object.
- **`rLL97()` and the scenario planner pick their source record with**
  `sorted.find(r => r.electricity_use_grid_purchase && r.natural_gas_use_kbtu)`.
  A building whose newest filing has electricity and oil but no gas silently falls back
  to an **older** year, and the penalty is then calculated from stale consumption with
  no indication on screen. Affects exactly the buildings doing fuel-switching work.
- **No test framework.** `ffGeometry()`, `ffToKBtu()` and `buildBINCompletenessAudit()`
  are pure and take plain arguments, so they are ready for tests whenever one is added.

---

## Deployment gotchas

- Netlify Functions read environment variables **at deploy time**. Adding a var requires
  a redeploy before it takes effect.
- The report only renders on the live site, since it depends on
  `/.netlify/functions/query-nyc-data`. Opening `index.html` as a local file will not
  work. Use a branch deploy or `netlify dev` to test before merging to `main`.

# NYC Energy Watch — Developer Reference

Compliance dashboard for NYC building energy laws (LL84, LL87, LL88, LL95, LL97).
Static site deployed on Netlify. No build step — `index.html` is a single self-contained file.

Last updated: August 2026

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
| DOB Violations | `3h2n-5cm9` | EGRADE, EARCX violations |
| DOB Safety Violations | `855j-jady` | FTF-EN-BENCH, FTF-EN-LL97320 |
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

---

## Multi-BIN completeness audit

Compares DOB's official BIN list for a BBL against the BINs actually covered in the
LL84 filing, and surfaces the gap.

### Functions

| Function | Role |
|---|---|
| `fetchComplianceData_v2(bbl)` | Returns **all** BINs for a BBL from the CBL sheet. Returns an array. |
| `fetchComplianceData(bbl)` | **Legacy.** Single BIN (`LIMIT 1`). Kept as fallback; not used in the search path. |
| `lookupBBLByBIN(bin)` | Reverse lookup, BIN → BBL, from the CBL sheet. |
| `extractLL84BINs(ll84Data)` | Parses the `all_bins` field (semicolon-separated) from an LL84 record. |
| `buildBINCompletenessAudit(official, ll84)` | Diffs the two lists. Returns the audit object. |
| `runBINCompletenessAudit(bbl, ll84)` | Orchestrates the above. Called from `finalizeSearch()`. |
| `renderBINAuditCard(audit)` | Builds the Compliance Overview card HTML. |
| `applyBINAuditToUI(audit)` | Injects the card, the BIN row note, and re-renders summary blocks. |

### Audit object shape

```js
{
  officialBINs: [ { bin, ll97, ll97Pathway, ll84, ll88, ll87 }, ... ],
  ll84BINsCovered: ['1077335', '1088314'],
  completeness: { total, covered, missing, percentage },
  missingBINs: [ ...same shape as officialBINs ],
  dataQualityFlags: ['⚠️ 6 of 9 buildings missing...'],
  summaryText: '...'
}
```

Stored globally as `window._binCompletionAudit` and cached alongside the search result.

### Where it surfaces

1. **Building Info card** — orange note under the BIN(s) row
2. **Executive Summary** — amber "Data quality note" paragraph
3. **Multi-BIN Compliance Overview card** — full breakdown, sits between the exec summary
   and recommended actions inside `#full-report`
4. **Recommended Actions** — red "Immediate" item to review the filing with the consultant

The card hides itself when `total === 1 && missing === 0` — nothing worth showing.

### Worked example

BBL `1000030001` (10 Battery Park):
- CBL lists **9 BINs** — three on CP4, six on CP0
- LL84 filing covers **3 BINs**
- Audit reports **6 missing, 33% coverage**

---

## Violations

Two datasets, four violation types, four penalty amounts.

| Code | Dataset | Display name | Penalty |
|---|---|---|---|
| EGRADE | `3h2n-5cm9` | Energy Grade — LL33 | $1,250 |
| EARCX | `3h2n-5cm9` | Energy Audit / Retro-commissioning — LL87 | $5,000 |
| BENCH | `855j-jady` | Benchmarking — LL84 | $500 |
| LL97320 | `855j-jady` | GHG Emissions — LL97 | **$0** |

LL97320 violations carry no fine — they're notices, not penalties.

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
CP3 — Article 321 (affordable /    One-time report by 12/31/2029.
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

---

## Caching

In-memory `Map`, 10-minute TTL, keyed on BBL (or `bin:<n>` when no BBL is known).

```js
_getCached(key)   // null if absent or expired
_setCached(key, data)
_applyCacheHit(hit)  // renderDash + restore audit UI
```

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

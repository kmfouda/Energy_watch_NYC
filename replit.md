# Energy Watch NYC

Single-page web app surfacing NYC building energy & compliance data (LL97, LL84, LL88, LL95, LL87) for property managers, owners, consultants, and engineers. Domain: nycenergy.watch. Deployed on Netlify via GitHub. User actions logged to Google Sheets.

## Tech Stack

- **Backend**: `python3 server.py` on port 5000 (simple HTTP server for static files + API proxies)
- **Frontend**: Single-file `index.html` (~3800 lines) — HTML, CSS, vanilla JS in one document
- **Charts**: Chart.js 4.4.0 via CDN
- **Fonts**: Inter via Google Fonts
- **Logging**: Google Apps Script Sheet endpoint (SHEET_URL constant)

## Page Structure

The app is a single-page site that toggles between:
- `#empty` — landing page (homepage marketing content)
- `#results` — dynamic building report (rendered after a search)

A user clicks the logo (`<a href="/">`) to return to the landing page.

## Homepage Sections (V2 Premium SaaS Design — May 2026)

1. **Header** (sticky white): logo · center nav (How It Works / Features / Case Studies / About Us) · right utilities (email, LinkedIn, outlined Case Studies CTA)
2. **Hero** (`.hero-v2`, dark navy w/ skyline overlay): split layout — headline + sub + 3 trust badges on the left, white search card on the right. Search lives ONLY in this card (preserves `#q`, `#ac-list`, `#sbtn`, `#hint`, three `.mode-btn`s).
3. **Samples Strip** (`.samples-strip`, still on dark navy): "Try a sample search" + 3 cards (Empire State / Rockefeller Center / Chrysler) with risk badges, calling `quickSearch(q, mode)`.
4. **What You Get Instantly** (`#features`, `.feat-grid`): 4 feature cards (LL97 Penalty Forecast / Violations / Benchmarking / Emissions Trends).
5. **Urgency** (`.urgency-section`): "Most NYC Buildings Are Unprepared for LL97" copy + 3-stat row.
6. **Powerful Insights** (`#how`, `.preview-section`): existing `/preview-ll97-v2.png` mock alongside 3 numbered steps.
7. **Solutions** (`#about`, `.solutions-section`): two cards — blue (Property Owners & Managers) + green (Consultants & Engineers).
8. **Real Impact** (`.impact-section`): CHP $1.6M case-study highlight with 3 stats.
9. **Final CTA** (`.cta-final`): dark navy strip with green button focusing the hero search input.
10. **Footer** (`.footer-v2`): multi-column (Brand · Product · Resources · Company · Let's Connect). Keeps `.footer` class so existing print rule still hides it.

## Critical Search Wiring (do NOT break)

- `#q` — search input (lives in `.search-card` on landing).
- `#ac-list` — autocomplete dropdown.
- `#sbtn` — search button.
- `#hint` — borough helper text (updated by `setMode`).
- `.mode-btn` × 3 — order MUST be Address, BBL, BIN (`setMode` indexes them).
- JS functions: `setMode(m)`, `quickSearch(q,m)`, `doSearch()`, `onAddressInput()`, `onAddressKey(e)`.

## Asset Inventory

`/logo.png?v=7`, `/skyline.png`, `/preview-ll97-v2.png`, `/preview-ll84.png`, `/preview-sp.png`, `/icon-shield.png`, `/icon-violation.png`, `/icon-calendar.png`, `/icon-penalty.png`, `/favicon.png`, `/energystar.jpg`. No real building photos — sample cards use emoji placeholders.

## Other Pages

- `insights.html` — Insights & Case Studies content
- `privacy.html`, `terms.html` — legal
- `sitemap.xml`

## Deployment

GitHub → Netlify. Production domain: nycenergy.watch.

## Recent Changes

- **May 2026**: Full homepage redesign to premium SaaS landing (V2). Replaced `.lp-*` system with new `.hero-v2`/`.samples-strip`/`.feat-grid`/`.urgency-section`/`.preview-section`/`.solutions-section`/`.impact-section`/`.cta-final`/`.footer-v2` system. Search moved out of header into hero card. Added top nav with anchor links.

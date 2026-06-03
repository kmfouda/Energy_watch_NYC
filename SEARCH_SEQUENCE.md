# NYC Energy Watch — Search Flow Sequence

## ⚠️ CRITICAL: LL97 Compliance Validation (Step 0)

**Google Sheet Reference:**
- Sheet ID: `1HQqHYs0PlKQiALOJeAOE9hULJRDKrBTWcIdcE-yck4k`
- **Column A:** BBL
- **Column B:** BIN
- **Column C:** LL97 CBL Y/N (YES/NO)
- **Column D:** LL97 CP (CP0, CP1, CP2, CP3, CP4)
- **Column E:** LL84 CBL Y/N
- **Column I:** Address

### Validation Logic:
```
1. Get building BIN from search result/property lookup
2. Query Google Sheet for BIN match (Column B)
3. Check Column C (LL97 CBL Y/N):
   ├─ If "N" or "NO" → BUILDING NOT SUBJECT TO LL97
   │  └─ Show: ⚠️ "This building is NOT subject to LL97 requirements"
   │  └─ Continue: Show LL84, LL88, LL87 data only (no LL97)
   │
   ├─ If "Y" or "YES" → BUILDING IS SUBJECT TO LL97
   │  ├─ Check Column D for pathway (CP0, CP1, CP2, CP3, CP4)
   │  └─ Show: "LL97 Compliance Pathway: {CP#}"
   │  └─ Continue: Show full LL97 penalty calculations
   │
   └─ If NOT FOUND → UNKNOWN STATUS
      └─ Show: ⚠️ "LL97 compliance status unknown for this building"
      └─ Continue: Show LL84 data, no LL97 (safe default)
```

### Messages to Display:

**Case 1: Not Subject (LL97 CBL = N)**
```
⚠️ This building is NOT subject to LL97 carbon reporting requirements.
[Still show LL84, LL88, LL87 compliance info]
```

**Case 2: Subject (LL97 CBL = Y)**
```
✓ This building IS subject to LL97.
  Compliance Pathway: {value from Column D}
[Show full LL97 penalty calculations, scenarios, etc.]
```

**Case 3: Not Found (BIN not in sheet)**
```
⚠️ LL97 compliance status unknown for this building.
[Show LL84 only, hide LL97 sections until confirmed]
```

---

## User Initiates Search

### Trigger Points:
1. **Homepage Header Search** → `doHdrSearch()` (line 1892)
   - Gets value from `#hdr-q` input
   - Gets mode from `_hdrMode` (address/bbl/bin)
   - Calls `quickSearch(v, _hdrMode)`

2. **Homepage Hero Search** → `doSearch()` (implied, called by form)
   - Gets value from `#q` input
   - Gets mode from `mode` global variable
   - Validates input exists

---

## Search Flow (doHdrSearch → quickSearch → doSearch)

### Step 1: doHdrSearch() — Header Search Handler
```javascript
function doHdrSearch(){
  const v = (document.getElementById('hdr-q').value || '').trim()
  if(!v) return
  quickSearch(v, _hdrMode)  // ← Delegates to quickSearch
  document.getElementById('hdr-q').value = ''
  window.scrollTo({top:0, behavior:'smooth'})
}
```

**Purpose:** Handle search from results page header
**Input:** Address, BBL, or BIN from header search input
**Output:** Calls `quickSearch()`

---

### Step 2: quickSearch() — Universal Search Setup
```javascript
function quickSearch(q, m){
  setMode(m)                    // ← Set search mode (address/bbl/bin)
  document.getElementById('q').value = q
  doSearch()                    // ← Execute the actual search
}
```

**Purpose:** Unified entry point for all search types
**Input:** Query value (q) and mode (m)
**Calls:** `setMode()` then `doSearch()`

---

### Step 3: setMode() — Update UI & Mode State
```javascript
function setMode(m){
  mode = m  // ← Global variable (address/bbl/bin)
  document.querySelectorAll('.mode-btn').forEach((b,i) => 
    b.classList.toggle('active', ['address','bbl','bin'][i] === m)
  )
  document.getElementById('q').placeholder = PLACEHOLDERS[m]
  document.getElementById('hint').textContent = HINTS[m]
}
```

**Purpose:** Update UI to reflect current search mode
**Updates:**
- `mode` global variable
- Active button styles
- Placeholder text
- Help hint text

**Search Type Placeholders:**
- Address: "e.g. 285 Fulton St, Manhattan"
- BBL: "e.g. 1012657501"
- BIN: "e.g. 1813351"

---

### Step 4: doSearch() — Main Search Execution

**Flow:**
1. Get search value: `document.getElementById('q').value`
2. Validate input based on mode:
   - **Address:** Require borough name, trim whitespace
   - **BBL:** Validate 10 digits
   - **BIN:** Validate 7 digits
3. **CRITICAL: Validate LL97 Compliance Status** ← NEW STEP!
   - Query Google Sheet by BIN (Column B)
   - Check Column C (LL97 CBL Y/N):
     - **If "N":** Set `window._ll97Required = false` + Show message
     - **If "Y":** Set `window._ll97Required = true`, get Column D pathway
     - **If not found:** Set `window._ll97Required = null` + Show warning
4. Make API call to fetch building data:
   - Endpoint: `/.netlify/functions/search-building`
   - Send: `{query, mode}`
   - Receive: Building data (LL84, LL97, violations, etc.)
5. **Conditionally include LL97 data** based on `window._ll97Required`:
   - If `false` → Don't calculate/show LL97 penalties
   - If `true` → Calculate LL97 penalties, show pathway from sheet
   - If `null` → Show LL84 only, hide LL97 sections
6. Store results:
   - `window._ll84Cache` — Historical energy data
   - `window._ll97SummaryData` — LL97 penalty calculations (if required)
   - `window._ll97Required` — Boolean or null (from sheet validation)
   - `window._ll97Pathway` — CP0/CP1/CP2/CP3/CP4 (from Column D)
   - `window._reportOpenViolations` — Active violations
   - `window._reportCivilPenaltyTotal` — Civil penalties
   - `window._reportCompliance` — Compliance pathway
7. Populate #results div with report HTML
   - Show LL97 message based on `_ll97Required`
   - Conditionally show LL97 sections/calculations
8. Add `has-results` class to body (hides landing, shows report)
9. Call `unlockReport()` or show gate email modal
10. Log search event: `logSearch(mode, query, address, borough)`

---

## Email Gate Flow

### Gate Modal Prompt
- Shows if report is unlocked for first time
- Collects: **Email** & **Role** (required)
- Buttons: "Continue" or "Cancel"

### Step 1: Gate Input Validation — checkGate()
```javascript
function checkGate(){
  const email = document.getElementById('gate-email')?.value.trim() || ''
  const role = document.getElementById('gate-role')?.value || ''
  const btn = document.getElementById('gate-btn')
  
  const valid = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && role
  btn.disabled = !valid
  btn.classList.toggle('enabled', !!valid)
}
```

**Purpose:** Enable/disable gate button based on valid email + role

---

### Step 2: Report Unlock — unlockReport()
```javascript
function unlockReport(){
  const email = document.getElementById('gate-email').value.trim()
  const role = document.getElementById('gate-role').value
  
  // Store user info
  userEmail = email
  userRole = role
  sessionStorage.setItem('nycdb_email', email)
  
  // Log unlock event
  fetch('/.netlify/functions/log-event', {
    method: 'POST',
    body: JSON.stringify({
      action: 'Unlocked Report',
      sheet: 'Activity Log',
      email: userEmail,
      role: userRole,
      searchType: mode,
      address: window._printAddress || ...,
      bbl: window._printBBL || '',
      bin: window._printBIN || ''
    })
  })
  
  // Show full report
  document.getElementById('full-report').style.display = 'block'
  
  // Populate summary blocks
  _populateSummaryBlocks()
  
  // Draw charts
  drawEUI(ll84Data)
  drawScore(ll84Data)
  drawLL97Chart(ll84Data)
}
```

**Purpose:** Unlock report content after email validation
**Actions:**
1. Store email/role in sessionStorage
2. Log unlock event to Google Sheets via Netlify Function
3. Show full report section
4. Populate executive summary & recommended actions
5. Render all charts (EUI, Score, LL97)

---

## Data Flow & Storage

### Global Variables Set During Search:
```javascript
window._ll84Cache               // Array of LL84 historical data
window._ll97SummaryData         // LL97 penalty calculations
window._reportOpenViolations    // Number of active violations
window._reportCivilPenaltyTotal // Total civil penalty amount
window._reportCompliance        // Compliance pathway info
window._printAddress            // Building address
window._printBBL                // BBL identifier
window._printBIN                // BIN identifier
window._printPropertyName       // Property name (if available)

mode                            // Current search mode (address/bbl/bin)
userEmail                       // User's email (from gate)
userRole                        // User's role (from gate)
```

### Session Storage:
```javascript
sessionStorage.getItem('nycdb_email')  // Persists email across page reload
```

---

## Report Rendering

### Executive Summary Block
- Built by: `buildExecutiveSummary(openViolations, civilPenaltyTotal)`
- Shows:
  - LL97 compliance status
  - Estimated annual penalty
  - Active violations
  - Civil penalty total
  - Compliance pathway
  - Future period warnings

### Recommended Actions Block
- Built by: `buildRecommendedActions(openViolations, civilPenaltyTotal)`
- Prioritizes actions by deadline:
  - **Immediate:** Current penalties, active violations, missed filings
  - **Near-Term:** Upcoming pathway deadlines, future penalty escalations
  - **Planning:** Long-term emissions reduction, retrofit planning

### Charts Rendered:
1. **EUI Chart:** Historical energy intensity trend
2. **ENERGY STAR Score Chart:** Score progression over time
3. **LL97 Chart:** Penalty projections across compliance periods

---

## Logging Events

### Search Logged Via:
```javascript
function logSearch(searchType, searchValue, address, borough){
  if(!userEmail) return
  fetch(SHEET_URL, {
    method: 'POST',
    body: JSON.stringify({
      action: 'Search',
      email: userEmail,
      role: userRole,
      searchType,          // 'address' | 'bbl' | 'bin'
      address: address     // Full address with borough
    })
  })
}
```

### Actions Logged:
- **Search** — When user searches for a building
- **Unlocked Report** — When user enters email to view full report
- **Contact** — When user clicks "Contact Expert"
- **Download** — When user downloads/prints report

### Logging Destination:
- Netlify Function: `/.netlify/functions/log-event`
- Google Sheets integration (via Apps Script)
- Tracks: Email, Role, Search type, Building info, Timestamp

---

## Summary of Sequence

1. **User enters query** (Address/BBL/BIN) → Types into search input
2. **doHdrSearch() / doSearch()** → Handles input validation
3. **quickSearch()** → Sets mode, validates
4. **setMode()** → Updates UI
5. **API call** → Fetches building data via Netlify Function
6. **Store globally** → Results in window._ variables
7. **Show results** → Populate #results div, add `has-results` class
8. **Email gate** → Prompt for email/role if not unlocked
9. **Unlock report** → Store email, log event
10. **Render report** → Show summary, actions, charts
11. **Log activity** → Send to Google Sheets

---

## Key Endpoints

### Netlify Functions:
- `/.netlify/functions/search-building` — Fetch building data (presumed)
- `/.netlify/functions/log-event` — Log user activity

### Data Sources:
- NYC DOB LL84 benchmarking data
- NYC DOB violations registry
- LL97 compliance pathway tracking
- ENERGY STAR scores

---

## Notes

- **Email persistence:** Email cached in `sessionStorage` across page reloads
- **Multiple searches:** User can search again from header without re-entering email
- **Print optimized:** DPR (Device Pixel Ratio) boosted to 3x for crisp printed output
- **Responsive:** Full UX on mobile with hidden email text in header

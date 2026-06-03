# LL97 Compliance Validation Implementation Guide

## Overview
Before any LL97 data is shown to the user, we must validate the building's compliance status against the official Google Sheet.

## Google Sheet Configuration
- **Sheet ID:** `1HQqHYs0PlKQiALOJeAOE9hULJRDKrBTWcIdcE-yck4k`
- **Tab Name:** (confirm which tab contains the data)
- **Lookup Column:** B (BIN)
- **Validation Column:** C (LL97 CBL Y/N)
- **Pathway Column:** D (LL97 CP)

## Implementation Approach

### Option A: Netlify Function (Recommended)
Create a new Netlify Function: `/.netlify/functions/validate-ll97`

**Function Purpose:**
- Accepts BIN as input
- Queries Google Sheet via Apps Script Web App or Google Sheets API
- Returns: `{required: boolean|null, pathway: string|null, message: string}`

**Pseudo-code:**
```javascript
// /.netlify/functions/validate-ll97.js
exports.handler = async (event) => {
  const { bin } = JSON.parse(event.body)
  
  // 1. Query Google Sheet for BIN
  const sheetData = await queryGoogleSheet(bin)
  
  // 2. Determine status
  if (!sheetData) {
    return {
      statusCode: 200,
      body: JSON.stringify({
        required: null,
        pathway: null,
        message: "LL97 compliance status unknown for this building"
      })
    }
  }
  
  // 3. Check Column C (LL97 CBL Y/N)
  const ll97Required = sheetData.ll97_cbl?.toUpperCase() === 'Y'
  
  // 4. Get Column D (LL97 CP) if required
  const pathway = ll97Required ? sheetData.ll97_cp : null
  
  return {
    statusCode: 200,
    body: JSON.stringify({
      required: ll97Required,
      pathway: pathway,
      message: ll97Required 
        ? `LL97 required. Pathway: ${pathway}`
        : "This building is NOT subject to LL97 requirements"
    })
  }
}

async function queryGoogleSheet(bin) {
  // Use Google Sheets API or cached data
  // Return: { ll97_cbl: 'Y'|'N', ll97_cp: 'CP0'|'CP1'|etc }
}
```

### Option B: Direct JavaScript Query (Simpler, but may hit rate limits)
Add to `index.html` as part of `doSearch()`:

```javascript
async function validateLL97(bin) {
  // Fetch from Google Apps Script Web App that queries the sheet
  const response = await fetch('YOUR_APPS_SCRIPT_DEPLOYMENT_URL', {
    method: 'POST',
    body: JSON.stringify({ bin: bin })
  })
  
  const data = await response.json()
  return {
    required: data.ll97_cbl?.toUpperCase() === 'Y' ? true : false,
    pathway: data.ll97_cp || null,
    found: !!data.bin
  }
}
```

### Option C: Pre-cached Data (Fastest)
Cache the entire Google Sheet locally (regenerate daily/weekly):
```javascript
const LL97_DATA = {
  '1036156': { required: true, pathway: 'CP0' },
  '1012657501': { required: false, pathway: null },
  // ... millions of entries
}

function validateLL97(bin) {
  const entry = LL97_DATA[bin]
  return {
    required: entry?.required ?? null,
    pathway: entry?.pathway ?? null,
    found: !!entry
  }
}
```

---

## Frontend Implementation (in index.html)

### Step 1: Add Global Variable
```javascript
let window._ll97ValidationData = {
  required: null,      // true, false, or null (unknown)
  pathway: null,       // 'CP0', 'CP1', 'CP2', 'CP3', 'CP4', or null
  message: ''          // User-facing message
}
```

### Step 2: Call Validation Early in doSearch()
```javascript
async function doSearch() {
  const q = document.getElementById('q').value.trim()
  if (!q) return
  
  // [1] Validate input format
  // [2] Extract/lookup BIN
  const bin = await lookupBIN(q, mode)  // Get BIN from address/BBL/BIN
  
  // [3] ⭐ VALIDATE LL97 STATUS EARLY
  const ll97Validation = await validateLL97(bin)
  window._ll97ValidationData = ll97Validation
  
  // [4] If not required, set flag to skip LL97 calculations
  if (ll97Validation.required === false) {
    window._skipLL97 = true
  }
  
  // [5] Continue with normal search flow
  // Fetch LL84, violations, etc.
  const buildingData = await fetchBuildingData(q, mode)
  
  // [6] Show results (LL97 sections will be conditionally rendered)
  renderReport(buildingData, ll97Validation)
}
```

### Step 3: Update Report Rendering
```javascript
function renderReport(buildingData, ll97Validation) {
  // Show LL97 status message
  let ll97Message = ''
  
  if (ll97Validation.required === false) {
    ll97Message = `
      <div class="alert alert-info">
        ⚠️ <strong>Not Subject to LL97:</strong> 
        This building is NOT subject to LL97 carbon reporting requirements.
      </div>
    `
  } else if (ll97Validation.required === true) {
    ll97Message = `
      <div class="alert alert-success">
        ✓ <strong>LL97 Compliant:</strong> 
        Pathway: ${ll97Validation.pathway}
      </div>
    `
  } else if (ll97Validation.required === null) {
    ll97Message = `
      <div class="alert alert-warning">
        ⚠️ <strong>Unknown Status:</strong> 
        LL97 compliance status unknown for this building.
      </div>
    `
  }
  
  // Conditionally show LL97 sections
  const ll97SectionHTML = ll97Validation.required === false 
    ? '' 
    : renderLL97Section(buildingData)
  
  // Render full report
  document.getElementById('results').innerHTML = `
    ${ll97Message}
    ${renderLL84Section(buildingData)}
    ${ll97SectionHTML}
    [other sections...]
  `
}
```

---

## Google Sheets API Setup (if using Option B or direct query)

### Create Google Apps Script Web App:

```javascript
// In Google Apps Script editor:

const SHEET_ID = '1HQqHYs0PlKQiALOJeAOE9hULJRDKrBTWcIdcE-yck4k'
const SHEET_NAME = '[Your Tab Name]'

function doPost(e) {
  const data = JSON.parse(e.postData.contents)
  const bin = data.bin
  
  // Open sheet
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME)
  const values = sheet.getDataRange().getValues()
  
  // Find BIN (Column B, index 1)
  for (let i = 1; i < values.length; i++) {
    if (values[i][1] == bin) {  // Column B
      return ContentService
        .createTextOutput(JSON.stringify({
          bin: values[i][1],                    // Column B
          ll97_cbl: values[i][2],               // Column C
          ll97_cp: values[i][3],                // Column D
          ll84_cbl: values[i][4],               // Column E
          ll88_cbl: values[i][6],               // Column G
          ll87_cbl: values[i][7],               // Column H
          address: values[i][8],                // Column I
          dof_zipcode: values[i][9],            // Column J
          dof_building_count: values[i][10],    // Column K
          dof_gsf: values[i][11]                // Column L
        }))
        .setMimeType(ContentService.MimeType.JSON)
    }
  }
  
  // Not found
  return ContentService
    .createTextOutput(JSON.stringify({ error: 'BIN not found' }))
    .setMimeType(ContentService.MimeType.JSON)
}
```

Deploy as Web App:
1. Click "Deploy" → "New deployment"
2. Select "Web app"
3. Execute as: Your account
4. Allow: Anyone
5. Copy the deployment URL

---

## Message Display Templates

### Alert CSS (add to index.html styles)
```css
.alert {
  padding: 12px 16px;
  border-radius: 8px;
  margin-bottom: 16px;
  font-size: 14px;
  line-height: 1.5;
}

.alert-info {
  background: #E3F2FD;
  border-left: 4px solid #1976D2;
  color: #0D47A1;
}

.alert-success {
  background: #E8F5E9;
  border-left: 4px solid #388E3C;
  color: #1B5E20;
}

.alert-warning {
  background: #FFF3E0;
  border-left: 4px solid #F57C00;
  color: #E65100;
}

.alert strong {
  font-weight: 600;
}
```

### User Messages
```
✓ NOT SUBJECT TO LL97
  "This building is NOT subject to LL97 carbon reporting requirements.
   Focus: LL84 benchmarking compliance and ENERGY STAR performance."

✓ SUBJECT TO LL97
  "This building IS subject to LL97 with Compliance Pathway: {CP#}.
   See penalty estimates and compliance scenarios below."

⚠️ UNKNOWN STATUS
  "LL97 compliance status could not be confirmed for this building.
   Please verify or contact our team for clarification."
```

---

## Testing Checklist

- [ ] Test with building NOT on sheet → Should show "unknown status"
- [ ] Test with building on sheet, LL97 = "N" → Should show "not required"
- [ ] Test with building on sheet, LL97 = "Y" → Should show pathway
- [ ] Test that LL97 sections hide/show based on validation
- [ ] Test that LL84 sections always show (regardless of LL97)
- [ ] Test logging includes validation status
- [ ] Test mobile responsiveness of alert messages

---

## Performance Considerations

1. **Caching:** Cache the entire sheet in Netlify KV store, refresh daily
2. **Rate Limiting:** If using Apps Script, implement rate limiting
3. **Fallback:** If validation fails, default to `required: null` (safe mode)
4. **Timeout:** Set 5-second timeout on validation API call

```javascript
Promise.race([
  validateLL97(bin),
  new Promise((_, reject) => 
    setTimeout(() => reject(new Error('Validation timeout')), 5000)
  )
]).catch(() => ({
  required: null,  // Default: unknown
  pathway: null,
  message: "Could not verify LL97 status. Showing LL84 data."
}))
```

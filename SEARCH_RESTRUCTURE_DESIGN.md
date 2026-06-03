# NYC Energy Watch — Search Flow Restructure Design

**Date:** June 3, 2026  
**Status:** Design Complete — Ready for Implementation

---

## Problem Statement

### Current Issues
1. **Single BIN lookup:** Query returns `LIMIT 1` → ignores other BINs on same BBL
2. **Data completeness unknown:** Can't tell if LL84 filing includes all official buildings
3. **No quality alerts:** Missing/conflicting data not flagged to user
4. **BBL-centric only:** Doesn't account for BIN-level LL97 variations

### Real-World Example
- **BBL:** 1000030001 (10 Battery Park)
- **Official DOB records:** 9 BINs with different LL97 pathways (3 on CP4, 6 on CP0)
- **LL84 filing:** Only 3 BINs submitted
- **Result:** 6 buildings missing from consultant's submission, user unaware

---

## Data Source Reality Check

### Google Sheet (DOB Official Records) — Authoritative
- Organized by BBL + BIN
- Each BIN has: LL97 CBL (Y/N), LL97 CP (0-4), LL84 CBL (Y/N), LL88 CBL (Y/N), LL87 CBL (Y/N)
- Buildings <10k sqft: Not on LL84 CBL
- Buildings 10k-25k sqft: On LL84 CBL but NOT on LL97 CBL
- Buildings >25k sqft: On both LL97 CBL and LL84 CBL

### LL84 Benchmarking (Socrata) — Consultant-Submitted
- Submitted by energy consultants/auditors
- Combines all BINs under one BBL filing
- Prone to errors, omissions, duplicates
- May include buildings <10k sqft when not required

---

## New Search Architecture

### Query Modification

**OLD:**
```javascript
const q = `SELECT A,C,D,E,G,H WHERE A=${bblNum} LIMIT 1`
// Returns only first BIN
```

**NEW:**
```javascript
const q = `SELECT A,B,C,D,E,G,H WHERE A=${bblNum}`
// Returns ALL BINs for this BBL
```

---

## Three Search Outcome Scenarios

### Scenario 1: Building IN Google Sheet (LL97 CBL = Y or N)

**Display:**
- All official BINs for this BBL
- Each BIN's LL97 pathway (CP0-CP4)
- Each BIN's compliance status (Y/N for LL97, LL84, LL88, LL87)
- LL84 benchmarking data (if filed)

**Data Quality Alerts:**
- If >1 BINs but LL84 filing has fewer: "X of Y buildings missing from LL84 submission"
- If conflicting BIN counts: Flag discrepancy

**Executive Summary Note:**
```
📋 Official Records vs. LL84 Filing

NYC DOB recognizes 9 separate buildings at this lot:
- 3 with CP4 pathway
- 6 with CP0 pathway

Your LL84 filing covers: Only 3 buildings
Missing: 1088311, 1088313, 1089252, 1090956, 1090973, 1090974

ACTION: Update LL84 submission to include all 9 buildings
```

---

### Scenario 2: Building NOT in Google Sheet (LL97 CBL missing)

**Display Alert:**
```
⚠️ NOT FOUND IN NYC DOB RECORDS

This address/BBL is not in NYC DOB's official LL97 compliance list.

Possible reasons:
• Building smaller than 25,000 sq ft (not subject to LL97)
• Building is exempt category
• Building not yet catalogued
• Data entry error

If this is a large building, contact DOB to verify status.
```

**Still show:** LL84 data (if available) with disclaimer

---

### Scenario 3: User Searches Specific BIN

**Display:**
- That specific BIN's full profile
- Sibling BINs for context
- Same cross-check alerts

---

## Implementation Steps

### Phase 1: Data Layer
- Modify `fetchComplianceData(bbl)` to return ALL rows
- Remove `LIMIT 1` from query
- Parse response into array of BIN objects

### Phase 2: Cross-Check Logic
- Get LL84 filing BINs from Socrata
- Compare: which DOB BINs are missing from LL84?
- Flag data quality issues

### Phase 3: Presentation Layer
- Restructure renderDash() to show all BINs
- Build BIN completeness table
- Add alerts to executive summary

### Phase 4: Testing
- Test with 10 Battery Park (9 BINs)
- Test with building NOT in Google Sheet
- Test with buildings <25k sqft

---

## Rollback Plan

If issues occur:
1. Keep old `fetchComplianceData()` as `fetchComplianceData_old()`
2. Tag new functions with `v2_` prefix
3. Quick revert: restore `LIMIT 1` query

# Brevo Form Integration — Summary of Changes

## What Changed

### 1. insights.html (Updated)
- **Replaced** the old email form modal with **Brevo iframe embed**
- **Added** a "Download PDF Now" button below the Brevo form
- **Updated** JavaScript functions:
  - `openResModal()` - now just shows the Brevo form + download button
  - `downloadCaseStudyPDF()` - new function that handles PDF downloads (asks for name/email, calls get-resource.js)
  - Removed old form submission logic (`submitResource()`, thanks modal)

### 2. netlify/functions/get-resource.js (No changes needed)
- Already has the correct PDF mapping for 'midtown-office-case'
- Ready to accept new resource IDs when you add case studies

---

## How It Works Now

**User Flow:**
1. User clicks "Download PDF" on a case study card
2. Modal opens with **Brevo signup form** (iframe)
3. User fills Brevo form (name, email, company, role)
   - ✅ Brevo subscribes them to email automation sequence
   - ✅ Brevo logs them as a new contact
4. User clicks **"Download PDF Now"** button
5. Quick prompts ask for name and email (can be same as Brevo form)
6. PDF downloads with secure token
   - ✅ Activity logged to Google Sheets
   - ✅ 15-minute expiring link

---

## Adding New Case Studies

### Step 1: Add to insights.html RESOURCES array
```javascript
const RESOURCES = [
  // ... existing entries ...
  {
    id: 'brooklyn-retail-case',           // ← Unique ID (no spaces)
    type: 'Case Study',
    title: 'Brooklyn Retail Complex Energy Efficiency Retrofit',
    description: 'How a 150K sq ft retail property reduced energy costs by $230K annually...',
    date: 'June 2026',
    readTime: '12 min read',
    icon: 'building',
    slug: '',
    fileId: ''
  },
]
```

### Step 2: Add PDF mapping to get-resource.js
```javascript
const RESOURCES = {
  'midtown-office-case': 'BofA_Tower-One_Bryant_Park-Case_Study-CHP_vs_Grid_Transition.pdf',
  'brooklyn-retail-case': 'brooklyn_retail_case_study.pdf',    // ← Add this
  // 'next-case': 'filename.pdf',
}
```

### Step 3: Upload PDF to /pdfs/ folder
- Place your PDF in: `Energy_watch_NYC/pdfs/brooklyn_retail_case_study.pdf`
- File name must match exactly (case-sensitive)

---

## What Stays the Same

✅ **PDF security:** Still using signed tokens with 15-minute expiry  
✅ **Activity logging:** Still logs to Google Sheets Activity Log  
✅ **Blog articles:** Still work exactly as before (read online)  
✅ **get-resource.js:** No changes needed — already configured  

---

## Testing Locally

If you're testing before pushing:
```bash
# 1. Make sure netlify functions are running
# 2. Visit insights.html
# 3. Click "Download PDF" on the midtown-office-case card
# 4. You should see:
#    - Brevo form (iframe)
#    - "Download PDF Now" button
# 5. Fill Brevo form (for email)
# 6. Click "Download PDF Now" (for PDF download)
```

---

## Summary

| Component | Before | Now |
|-----------|--------|-----|
| Form | Custom HTML modal | Brevo iframe |
| Email capture | Local form | Brevo handles it |
| Email list | Manual | Automatic via Brevo |
| PDF download | Built into form | Separate button |
| Multiple case studies | Would need duplicate forms | Same Brevo form for all |
| New case studies | Update form 2 places | Update 2 places (insights.html + get-resource.js) |

---

## If You Want to Undo

Just let me know and I'll revert insights.html back to the old custom form modal. All other files stay the same.

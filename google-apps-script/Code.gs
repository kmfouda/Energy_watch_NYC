/**
 * Google Apps Script for nycenergy.watch resource-download logging.
 *
 * HOW TO INSTALL / UPDATE:
 *   1. Open your Google Sheet (the one whose URL is wired into
 *      netlify/functions/get-resource.js as SHEET_URL).
 *   2. Extensions  ->  Apps Script
 *   3. Replace the entire contents of Code.gs with this file.
 *   4. Click Save.
 *   5. Deploy  ->  Manage deployments  ->  pencil icon on the active
 *      deployment  ->  Version: "New version"  ->  Deploy.
 *      (If you skip the redeploy, the old code keeps running.)
 *
 * WHAT IT DOES:
 *   - Reads the JSON payload sent by the Netlify function.
 *   - Routes Resource Downloads to a dedicated 2nd tab called
 *     "Resource Downloads" (auto-created on first use, with headers).
 *   - Falls back to the original tab/columns for any legacy payloads,
 *     so nothing already in the sheet breaks.
 */

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // The Netlify function sends `sheet: "Resource Downloads"` for
    // gated PDF downloads. Anything else falls back to the default tab.
    const tabName = data.sheet || 'Sheet1';
    let sheet = ss.getSheetByName(tabName);

    // Auto-create the tab the first time we see it, with headers.
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
      if (tabName === 'Resource Downloads') {
        sheet.appendRow([
          'Timestamp', 'Name', 'Email', 'Role',
          'Resource Title', 'Resource Type', 'Resource ID',
          'Drive URL', 'IP', 'User Agent', 'Referer'
        ]);
        sheet.setFrozenRows(1);
      }
    }

    if (tabName === 'Resource Downloads') {
      sheet.appendRow([
        data.timestamp     || new Date().toISOString(),
        data.name          || '',
        data.email         || '',
        data.role          || '',
        data.resourceTitle || '',
        data.resourceType  || '',
        data.resourceId    || '',
        data.driveUrl      || '',
        data.ip            || '',
        data.userAgent     || '',
        data.referer       || ''
      ]);
    } else {
      // Legacy / catch-all logging — keeps the original tab working.
      sheet.appendRow([
        data.timestamp  || new Date().toISOString(),
        data.action     || '',
        data.email      || '',
        data.name       || '',
        data.role       || '',
        data.resourceId || ''
      ]);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Optional: lets you hit the deployment URL in a browser to verify it's live.
 */
function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, service: 'nycenergy-watch logger' }))
    .setMimeType(ContentService.MimeType.JSON);
}

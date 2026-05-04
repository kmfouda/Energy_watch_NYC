function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents)
    const ss = SpreadsheetApp.getActiveSpreadsheet()
    const ip = data.ip || ''
    const timestamp = data.timestamp || new Date().toLocaleString('en-US')
    const action = String(data.action || '')

    let sheetName = 'Unlock Log'
    let row = []

    if (action === 'Resource Download') {
      sheetName = 'Resource Downloads'
      row = [new Date().toLocaleString('en-US').replace(',', ''), data.name || '', data.email || '', data.role || '', data.resourceTitle || '', data.resourceType || '', data.resourceId || '', data.driveUrl || '', ip, data.userAgent || '', data.referer || '']
    } else {
      row = [timestamp, data.email || '', data.name || '', data.role || '', action || '', data.searchType || '', data.address || '', data.bbl || '', data.bin || '', ip]
    }

    let sheet = ss.getSheetByName(sheetName)
    if (!sheet) {
      sheet = ss.insertSheet(sheetName)
      if (sheetName === 'Unlock Log') sheet.appendRow(['Timestamp', 'Email', 'Name', 'Role', 'Action', 'Search Type', 'Address', 'BBL', 'BIN', 'IP'])
      if (sheetName === 'Resource Downloads') sheet.appendRow(['Timestamp', 'Name', 'Email', 'Role', 'Resource Title', 'Resource Type', 'Resource ID', 'Drive URL', 'IP', 'User Agent', 'Referer'])
      sheet.setFrozenRows(1)
    }

    sheet.appendRow(row)

    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON)
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON)
  }
}

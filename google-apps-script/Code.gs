function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents)
    const ss = SpreadsheetApp.getActiveSpreadsheet()
    const ip = data.ip || ''
    const timestamp = data.timestamp || new Date().toLocaleString('en-US')
    const action = String(data.action || '')
    let sheetName = 'Resources'
    let row = []

    if (action === 'Unlocked Report') {
      sheetName = 'Unlock Log'
      row = [timestamp, data.email || '', data.name || '', data.role || '', data.searchType || '', data.address || '', data.bbl || '', data.bin || '', ip]
    } else if (action === 'Print') {
      sheetName = 'Print Log'
      row = [timestamp, data.email || '', data.role || '', data.address || '', data.bbl || '', data.bin || '', ip]
    } else if (action === 'Contact') {
      sheetName = 'Contact Log'
      row = [timestamp, data.email || '', data.role || '', data.address || '', data.bbl || '', data.bin || '', ip]
    } else if (action === 'Print Report' || action === 'Export One-Page PDF' || action === 'Contact Email') {
      sheetName = 'Print Log'
      row = [timestamp, data.email || '', data.role || '', data.address || '', data.bbl || '', data.bin || '', ip]
    } else if (action === 'Resource Download') {
      sheetName = 'Resource Downloads'
      row = [timestamp, data.name || '', data.email || '', data.role || '', data.resourceTitle || '', data.resourceType || '', data.resourceId || '', data.driveUrl || '', ip, data.userAgent || '', data.referer || '']
    } else {
      row = [timestamp, data.email || '', data.action || '', data.address || '', data.bbl || '', data.bin || '', ip]
    }

    let sheet = ss.getSheetByName(sheetName)
    if (!sheet) {
      sheet = ss.insertSheet(sheetName)
      if (sheetName === 'Unlock Log') sheet.appendRow(['Timestamp', 'Email', 'Name', 'Role', 'Search Type', 'Address', 'BBL', 'BIN', 'IP'])
      if (sheetName === 'Print Log') sheet.appendRow(['Timestamp', 'Email', 'Role', 'Address', 'BBL', 'BIN', 'IP'])
      if (sheetName === 'Contact Log') sheet.appendRow(['Timestamp', 'Email', 'Role', 'Address', 'BBL', 'BIN', 'IP'])
      if (sheetName === 'Resource Downloads') sheet.appendRow(['Timestamp', 'Name', 'Email', 'Role', 'Resource Title', 'Resource Type', 'Resource ID', 'Drive URL', 'IP', 'User Agent', 'Referer'])
      if (sheetName === 'Resources') sheet.appendRow(['Timestamp', 'Email', 'Action', 'Address', 'BBL', 'BIN', 'IP'])
      sheet.setFrozenRows(1)
    }

    sheet.appendRow(row)

    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON)
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON)
  }
}

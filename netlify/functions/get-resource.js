// netlify/functions/get-resource.js
// ─────────────────────────────────────────────────────────────────
// Gated PDF download function for NYCenergy.watch Insights page
//
// HOW IT WORKS:
//   1. Browser sends: { resourceId, name, email, role }
//   2. This function looks up the real Google Drive File ID
//   3. Logs the download to your Google Sheet
//   4. Returns the real Drive URL — never exposed in browser source
//
// TO ADD A NEW PDF:
//   Just add a new entry to the RESOURCES object below.
//   Format: 'resource-id': 'GOOGLE_DRIVE_FILE_ID'
//   The File ID is the long string in your Drive share link:
//   drive.google.com/file/d/THIS_PART_HERE/view
// ─────────────────────────────────────────────────────────────────

// ── YOUR PDF LIBRARY ─────────────────────────────────────────────
// Add a new line here every time you upload a new PDF to Drive.
// Never put the full Drive URL — just the File ID.
const RESOURCES = {
  'll97-overview-2026':    'PASTE_DRIVE_FILE_ID_HERE',
  'midtown-office-case':   '1DoX7btcSCHslafvlh71r5vtZZqISpfzt',
  'benchmarking-guide':    'PASTE_DRIVE_FILE_ID_HERE',
  // ↓ Add new ones below — one line per PDF
  // 'your-new-resource-id': 'PASTE_DRIVE_FILE_ID_HERE',
}

// ── YOUR GOOGLE SHEET LOGGER URL ─────────────────────────────────
const SHEET_URL = 'https://script.google.com/macros/s/AKfycbzocj0YSU4Fij8eTrcb7zg8Z4He4nqcoxGppOi1x3D-SfeP7KL2o6XvCPy5KY8cyn-R/exec'

// ─────────────────────────────────────────────────────────────────
exports.handler = async function(event) {

  // Only allow POST requests
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' }
  }

  // Parse the incoming request
  let body
  try {
    body = JSON.parse(event.body)
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid request' }) }
  }

  const { resourceId, resourceTitle, resourceType, name, email, role } = body

  // Validate required fields
  if (!resourceId || !email || !name) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Name, email, and resource ID are required' })
    }
  }

  // Validate email format
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  if (!emailOk) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Invalid email address' })
    }
  }

  // Look up the File ID for this resource
  const fileId = RESOURCES[resourceId]
  if (!fileId || fileId === 'PASTE_DRIVE_FILE_ID_HERE') {
    return {
      statusCode: 404,
      body: JSON.stringify({ error: 'Resource not found' })
    }
  }

  // Build the real Google Drive URL
  const driveUrl = `https://drive.google.com/file/d/${fileId}/view?usp=sharing`

  // Log the download to your Google Sheet (fire and forget — don't block the response)
  // The `sheet` field tells the Apps Script which tab to write to.
  try {
    const ip = (event.headers['x-forwarded-for'] || '').split(',')[0].trim() || ''
    const userAgent = event.headers['user-agent'] || ''
    const referer   = event.headers['referer'] || ''

    fetch(SHEET_URL, {
      method: 'POST',
      body: JSON.stringify({
        action:        'Resource Download',
        sheet:         'Resource Downloads',  // 2nd tab in your spreadsheet
        timestamp:     new Date().toISOString(),
        name,
        email,
        role:          role || '',
        resourceId,
        resourceTitle: resourceTitle || '',
        resourceType:  resourceType  || '',
        driveUrl,
        ip,
        userAgent,
        referer
      })
    }).catch(() => {}) // silently ignore Sheet errors
  } catch (e) {}

  // Return the real Drive URL to the browser
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': 'https://nycenergy.watch'
    },
    body: JSON.stringify({ url: driveUrl })
  }
}

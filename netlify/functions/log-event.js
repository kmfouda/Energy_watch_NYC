// netlify/functions/log-event.js
// ─────────────────────────────────────────────────────────────────
// Log events to Google Sheets (hides the Apps Script URL from browser)
// Called from index.html instead of direct fetch to SHEET_URL
// ─────────────────────────────────────────────────────────────────

const SHEET_URL = 'https://script.google.com/macros/s/AKfycbzocj0YSU4Fij8eTrcb7zg8Z4He4nqcoxGppOi1x3D-SfeP7KL2o6XvCPy5KY8cyn-R/exec'

exports.handler = async function(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' }
  }

  let body
  try {
    body = JSON.parse(event.body)
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) }
  }

  // body should contain: { action, sheet, ...data }
  const { action, sheet, ...data } = body

  if (!action || !sheet) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'action and sheet are required' })
    }
  }

  try {
    // Forward the exact same payload to Google Sheets
    const response = await fetch(SHEET_URL, {
      method: 'POST',
      body: JSON.stringify({
        action,
        sheet,
        timestamp: new Date().toISOString(),
        ...data
      })
    })

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: true })
    }
  } catch (e) {
    console.error('Log event error:', e.message)
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Failed to log event' })
    }
  }
}

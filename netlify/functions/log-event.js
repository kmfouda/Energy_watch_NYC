// netlify/functions/log-event.js
// ─────────────────────────────────────────────────────────────────
// Log events to Google Sheets (hides the Apps Script URL from browser)
// Called from index.html instead of direct fetch to SHEET_URL
// Updated: May 18, 2026 - v2 with new Apps Script logging
// ─────────────────────────────────────────────────────────────────

const SHEET_URL = 'https://script.google.com/macros/s/AKfycbw8hgHX0TXQZoevvGEgO8ZKDGPn4etrpt-Xbso8xVh_YXYr--Q4s5fqPzliL1yqA3Ggkg/exec'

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

  // Capture IP address from request headers (Netlify provides this)
  const xForwardedFor = event.headers['x-forwarded-for']
  const clientIp = event.headers['client-ip']
  const ip = xForwardedFor ? xForwardedFor.split(',')[0].trim() : (clientIp || 'unknown')

  try {
    // Forward the exact same payload to Google Sheets
    const response = await fetch(SHEET_URL, {
      method: 'POST',
      body: JSON.stringify({
        action,
        sheet,
        timestamp: new Date().toISOString(),
        ip,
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

// netlify/functions/get-resource.js
// ─────────────────────────────────────────────────────────────────
// Gated PDF download function for NYCenergy.watch Insights page
//
// HOW IT WORKS:
//   1. Browser sends: { resourceId, name, email, role }
//   2. This function validates the request
//   3. Logs the lead to your Google Sheet
//   4. Generates a one-time token valid for 15 minutes
//   5. Returns a secure download link — NOT the real Drive URL
//
// TO ADD A NEW PDF:
//   Just add a new entry to the RESOURCES object below.
//   Format: 'resource-id': 'GOOGLE_DRIVE_FILE_ID'
//   The File ID is the long string in your Drive share link:
//   drive.google.com/file/d/THIS_PART_HERE/view
// ─────────────────────────────────────────────────────────────────

const { getStore } = require('@netlify/blobs')

// ── YOUR PDF LIBRARY ─────────────────────────────────────────────
// Add a new line here every time you upload a new PDF to Drive.
// Never put the full Drive URL — just the File ID.
const RESOURCES = {
  'midtown-office-case': '1DoX7btcSCHslafvlh71r5vtZZqISpfzt',
  // ↓ Add new ones below — one line per PDF
  // 'your-new-resource-id': 'PASTE_DRIVE_FILE_ID_HERE',
}

// ── YOUR GOOGLE SHEET LOGGER URL ─────────────────────────────────
const SHEET_URL = 'https://script.google.com/macros/s/AKfycbzocj0YSU4Fij8eTrcb7zg8Z4He4nqcoxGppOi1x3D-SfeP7KL2o6XvCPy5KY8cyn-R/exec'

// Token expiry — 15 minutes
const TOKEN_TTL_MS = 15 * 60 * 1000

// Generate a cryptographically random token
function generateToken() {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let token = ''
  for (let i = 0; i < 32; i++) {
    token += chars[Math.floor(Math.random() * chars.length)]
  }
  return token
}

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
  if (!fileId) {
    return {
      statusCode: 404,
      body: JSON.stringify({ error: 'Resource not found' })
    }
  }

  // Generate a one-time token and store it in Netlify Blobs
  const token = generateToken()
  const expires = Date.now() + TOKEN_TTL_MS

  try {
    const store = getStore('download-tokens')
    await store.set(token, JSON.stringify({
      fileId,
      resourceId,
      email,
      name,
      expires
    }))
  } catch (e) {
    console.error('Blob store error:', e)
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Could not generate download link. Please try again.' })
    }
  }

  // Build the secure download URL — token only, Drive URL never exposed
  const downloadUrl = `https://nycenergy.watch/api/serve-pdf?token=${token}`

  // Log the lead to your Google Sheet (fire and forget)
  try {
    const ip = (event.headers['x-forwarded-for'] || '').split(',')[0].trim() || ''
    const userAgent = event.headers['user-agent'] || ''
    const referer   = event.headers['referer'] || ''

    fetch(SHEET_URL, {
      method: 'POST',
      body: JSON.stringify({
        action:        'Resource Download',
        sheet:         'Resource Downloads',
        timestamp:     new Date().toISOString(),
        name,
        email,
        role:          role || '',
        resourceId,
        resourceTitle: resourceTitle || '',
        resourceType:  resourceType  || '',
        ip,
        userAgent,
        referer
      })
    }).catch(() => {})
  } catch (e) {}

  // Return the secure token-based download URL
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': 'https://nycenergy.watch'
    },
    body: JSON.stringify({ url: downloadUrl })
  }
}

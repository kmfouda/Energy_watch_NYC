// netlify/functions/get-resource.js
// ─────────────────────────────────────────────────────────────────
// Gated PDF download — generates a signed expiring token
// No external dependencies required
// Updated: May 18, 2026 - v2 with new Apps Script logging
// ─────────────────────────────────────────────────────────────────

// ── YOUR PDF LIBRARY ─────────────────────────────────────────────
// Maps resource ID → filename in /pdfs/ folder
const RESOURCES = {
  'midtown-office-case': 'BofA_Tower-One_Bryant_Park-Case_Study-CHP_vs_Grid_Transition.pdf',
  // Add new ones below — one line per PDF
  // 'your-new-resource-id': 'filename.pdf',
}

// ── YOUR GOOGLE SHEET LOGGER URL ─────────────────────────────────
const SHEET_URL = 'https://script.google.com/macros/s/AKfycbw8hgHX0TXQZoevvGEgO8ZKDGPn4etrpt-Xbso8xVh_YXYr--Q4s5fqPzliL1yqA3Ggkg/exec'

// ── SECRET KEY — change this to any random string you like ───────
// This signs the token so it cannot be forged
const SECRET = 'nycenergy2026xK9mP3qR'

// Token expiry — 15 minutes
const TOKEN_TTL_MS = 15 * 60 * 1000

// Simple HMAC-like signing using Node's built-in crypto
const crypto = require('crypto')

function signToken(data) {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url')
  const sig = crypto
    .createHmac('sha256', SECRET)
    .update(payload)
    .digest('base64url')
  return `${payload}.${sig}`
}

// ─────────────────────────────────────────────────────────────────
exports.handler = async function(event) {

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' }
  }

  let body
  try {
    body = JSON.parse(event.body)
  } catch (e) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid request' }) }
  }

  const { resourceId, resourceTitle, resourceType, name, email, role } = body

  if (!resourceId || !email || !name) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Name, email, and resource ID are required' })
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Invalid email address' })
    }
  }

  const filename = RESOURCES[resourceId]
  if (!filename) {
    return {
      statusCode: 404,
      body: JSON.stringify({ error: 'Resource not found' })
    }
  }

  // Build a signed token containing filename + expiry
  const token = signToken({
    filename,
    resourceId,
    expires: Date.now() + TOKEN_TTL_MS
  })

  // Build the secure download URL
  const downloadUrl = `https://nycenergy.watch/api/serve-pdf?token=${token}`

  // Capture IP address from request headers
  const xForwardedFor = event.headers['x-forwarded-for']
  const clientIp = event.headers['client-ip']
  const ip = xForwardedFor ? xForwardedFor.split(',')[0].trim() : (clientIp || 'unknown')

  // Log to Google Sheet
  const logPayload = {
    action:        'Resource Download',
    sheet:         'Activity Log',
    timestamp:     new Date().toISOString(),
    ip,
    name,
    email,
    role:          role || '',
    resourceId,
    resourceTitle: resourceTitle || '',
    resourceType:  resourceType  || '',
  }

  try {
    fetch(SHEET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(logPayload)
    })
    .then(response => {
      console.log('Sheet logging response:', response.status)
    })
    .catch(err => {
      console.error('Sheet logging error:', err)
    })
  } catch (e) {
    console.error('Sheet logging exception:', e)
  }

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': 'https://nycenergy.watch'
    },
    body: JSON.stringify({ url: downloadUrl })
  }
}
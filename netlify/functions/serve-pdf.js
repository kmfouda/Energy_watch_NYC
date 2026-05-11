// netlify/functions/serve-pdf.js
// ─────────────────────────────────────────────────────────────────
// Validates signed token and redirects to Google Drive PDF
// No external dependencies required
// ─────────────────────────────────────────────────────────────────

const crypto = require('crypto')

// Must match the SECRET in get-resource.js exactly
const SECRET = 'nycenergy2026xK9mP3qR'

function verifyToken(token) {
  try {
    const [payload, sig] = token.split('.')
    if (!payload || !sig) return null

    // Verify signature
    const expectedSig = crypto
      .createHmac('sha256', SECRET)
      .update(payload)
      .digest('base64url')

    if (sig !== expectedSig) return null

    // Decode payload
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return data
  } catch (e) {
    return null
  }
}

// ─────────────────────────────────────────────────────────────────
exports.handler = async function(event) {

  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, body: 'Method not allowed' }
  }

  const token = event.queryStringParameters?.token

  if (!token) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'text/html' },
      body: errorPage('Invalid Link', 'This download link is missing required information.')
    }
  }

  // Verify the token signature
  const data = verifyToken(token)

  if (!data) {
    return {
      statusCode: 410,
      headers: { 'Content-Type': 'text/html' },
      body: errorPage(
        'Invalid Download Link',
        'This download link is invalid. Please return to the Insights page and request a new download.'
      )
    }
  }

  // Check expiry
  if (Date.now() > data.expires) {
    return {
      statusCode: 410,
      headers: { 'Content-Type': 'text/html' },
      body: errorPage(
        'Download Link Expired',
        'This download link expired after 15 minutes. Please return to the Insights page and request a new download.'
      )
    }
  }

  // Token is valid — redirect to Google Drive
  const driveUrl = `https://drive.google.com/file/d/${data.fileId}/view?usp=sharing`

  return {
    statusCode: 302,
    headers: {
      'Location': driveUrl,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
    body: ''
  }
}

// ── Error page ────────────────────────────────────────────────────
function errorPage(title, message) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title} — NYCenergy.watch</title>
<link rel="icon" type="image/png" href="/favicon.png"/>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet"/>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Inter',-apple-system,sans-serif;background:#F0F4F8;color:#0D1F33;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.box{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:48px 40px;max-width:480px;width:100%;text-align:center;box-shadow:0 4px 24px rgba(13,31,51,.08)}
.icon{width:64px;height:64px;border-radius:50%;background:#fef2f2;display:flex;align-items:center;justify-content:center;margin:0 auto 20px;font-size:28px}
h1{font-size:22px;font-weight:700;color:#123E6E;margin-bottom:12px;line-height:1.3}
p{font-size:14px;color:#475569;line-height:1.7;margin-bottom:28px}
a.btn{display:inline-block;padding:12px 28px;background:#123E6E;color:#fff;font-weight:600;font-size:14px;border-radius:8px;text-decoration:none}
a.btn:hover{background:#0d2e54}
.sub{font-size:12px;color:#94a3b8;margin-top:16px;margin-bottom:0}
.sub a{color:#1D5F8C;text-decoration:none;font-size:12px}
</style>
</head>
<body>
<div class="box">
  <div class="icon">⚠️</div>
  <h1>${title}</h1>
  <p>${message}</p>
  <a href="/insights.html" class="btn">← Back to Insights</a>
  <p class="sub">Need help? Email <a href="mailto:info@nycenergy.watch">info@nycenergy.watch</a></p>
</div>
</body>
</html>`
}
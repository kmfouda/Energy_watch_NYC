// netlify/functions/serve-pdf.js
// ─────────────────────────────────────────────────────────────────
// One-time expiring PDF download function for NYCenergy.watch
//
// HOW IT WORKS:
//   1. User clicks their secure download link (/api/serve-pdf?token=xxx)
//   2. This function looks up the token in Netlify Blobs
//   3. If valid and not expired → redirect to Google Drive PDF
//                                  delete the token immediately
//   4. If expired or already used → show a friendly error page
// ─────────────────────────────────────────────────────────────────

const { getStore } = require('@netlify/blobs')

// ─────────────────────────────────────────────────────────────────
exports.handler = async function(event) {

  // Only allow GET requests
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, body: 'Method not allowed' }
  }

  const token = event.queryStringParameters?.token

  // No token provided
  if (!token) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'text/html' },
      body: errorPage('Invalid Link', 'This download link is missing required information.')
    }
  }

  let tokenData
  try {
    const store = getStore('download-tokens')
    const raw = await store.get(token)

    // Token not found — already used or never existed
    if (!raw) {
      return {
        statusCode: 410,
        headers: { 'Content-Type': 'text/html' },
        body: errorPage(
          'Link Already Used or Expired',
          'This download link has already been used or has expired. Please return to the Insights page and request a new download.'
        )
      }
    }

    tokenData = JSON.parse(raw)

    // Token expired
    if (Date.now() > tokenData.expires) {
      // Clean up expired token
      await store.delete(token).catch(() => {})
      return {
        statusCode: 410,
        headers: { 'Content-Type': 'text/html' },
        body: errorPage(
          'Download Link Expired',
          'This download link expired after 15 minutes. Please return to the Insights page and request a new download.'
        )
      }
    }

    // Token is valid — delete it immediately (one-time use)
    await store.delete(token).catch(() => {})

  } catch (e) {
    console.error('serve-pdf error:', e)
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'text/html' },
      body: errorPage(
        'Something Went Wrong',
        'We could not process your download. Please try again from the Insights page.'
      )
    }
  }

  // Build the real Google Drive URL and redirect
  const driveUrl = `https://drive.google.com/file/d/${tokenData.fileId}/view?usp=sharing`

  return {
    statusCode: 302,
    headers: {
      'Location': driveUrl,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
    body: ''
  }
}

// ── Error page HTML ───────────────────────────────────────────────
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
a{display:inline-block;padding:12px 28px;background:#123E6E;color:#fff;font-weight:600;font-size:14px;border-radius:8px;text-decoration:none;transition:background .15s}
a:hover{background:#0d2e54}
.sub{font-size:12px;color:#94a3b8;margin-top:16px;margin-bottom:0}
</style>
</head>
<body>
<div class="box">
  <div class="icon">⚠️</div>
  <h1>${title}</h1>
  <p>${message}</p>
  <a href="/insights.html">← Back to Insights</a>
  <p class="sub">Need help? Email us at <a href="mailto:info@nycenergy.watch" style="color:#1D5F8C;background:none;padding:0;font-size:12px;display:inline">info@nycenergy.watch</a></p>
</div>
</body>
</html>`
}

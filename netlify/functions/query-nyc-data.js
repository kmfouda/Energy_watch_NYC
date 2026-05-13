// netlify/functions/query-nyc-data.js
// ─────────────────────────────────────────────────────────────────
// Query NYC Open Data (hides direct calls from browser)
// Replaces nycFetch() calls to data.cityofnewyork.us
// ─────────────────────────────────────────────────────────────────

const OD = 'https://data.cityofnewyork.us/resource'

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

  const { dataset, where, order, limit = 50 } = body

  if (!dataset || !where || !order) {
    return {
      statusCode: 400,
      body: JSON.stringify({
        error: 'dataset, where, and order are required'
      })
    }
  }

  try {
    // Encode where clause but preserve % for LIKE wildcards
    const whereEnc = encodeURIComponent(where).replace(/%25/g, '%25')
    const orderEnc = encodeURIComponent(order)
    const url = `${OD}/${dataset}?$where=${whereEnc}&$order=${orderEnc}&$limit=${limit}`

    const timeoutPromise = new Promise((_, rej) =>
      setTimeout(() => rej(new Error(`Timeout: ${dataset}`)), 20000)
    )

    const response = await Promise.race([
      fetch(url, { headers: { 'Accept': 'application/json' } }),
      timeoutPromise
    ])

    if (!response.ok) {
      return {
        statusCode: response.status,
        body: JSON.stringify({
          error: `NYC Open Data HTTP ${response.status}`
        })
      }
    }

    const data = await response.json()

    if (!Array.isArray(data)) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Expected array response from NYC Open Data' })
      }
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }
  } catch (e) {
    console.error('NYC Data query error:', e.message)
    return {
      statusCode: 500,
      body: JSON.stringify({ error: e.message })
    }
  }
}

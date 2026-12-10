// netlify/functions/geocode-address.js
// ─────────────────────────────────────────────────────────────────
// Geocode addresses using OpenStreetMap Nominatim
// Hides the direct API call from the browser
// ─────────────────────────────────────────────────────────────────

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

  const { address, borough } = body

  if (!address) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'address is required' })
    }
  }

  try {
    const fullAddress = address + (borough ? ', ' + borough : '') + ', New York'

    const timeoutPromise = new Promise((_, rej) =>
      setTimeout(() => rej(new Error('Geocoding timeout')), 8000)
    )

    const response = await Promise.race([
      fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(fullAddress)}&format=json&limit=1&countrycodes=us`,
        // Nominatim's usage policy rejects requests (HTTP 403) without an identifying User-Agent
        { headers: { 'Accept-Language': 'en', 'User-Agent': 'NYCEnergyWatch/1.0 (https://nycenergy.watch; info@nycenergy.watch)' } }
      ),
      timeoutPromise
    ])

    if (!response.ok) {
      return {
        statusCode: response.status,
        body: JSON.stringify({ error: `Nominatim HTTP ${response.status}` })
      }
    }

    const results = await response.json()

    if (!Array.isArray(results) || results.length === 0) {
      return {
        statusCode: 404,
        body: JSON.stringify({
          error: 'No geocoding results found',
          address: fullAddress
        })
      }
    }

    const result = results[0]
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lat: parseFloat(result.lat),
        lon: parseFloat(result.lon),
        displayName: result.display_name
      })
    }
  } catch (e) {
    console.error('Geocoding error:', e.message)
    return {
      statusCode: 500,
      body: JSON.stringify({ error: e.message })
    }
  }
}

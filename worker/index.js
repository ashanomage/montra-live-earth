const MONTRA_STREAM = 'https://api.montramarkets.xyz/api/stream'
const TTL = 90
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const NO_STORE = { 'Cache-Control': 'no-store' }

function error(status, message, headers = {}) {
  return Response.json({ error: message }, { status, headers: { ...NO_STORE, ...headers } })
}

async function stream(request, url) {
  if (request.method !== 'GET') return error(405, 'GET required', { Allow: 'GET' })
  const headers = new Headers({ Accept: 'text/event-stream' })
  const cursor = request.headers.get('Last-Event-ID')
  const after = url.searchParams.get('after')
  if (cursor) {
    if (cursor.length > 256) return error(400, 'Invalid Last-Event-ID')
    headers.set('Last-Event-ID', cursor)
  } else if (after !== null) {
    if (!/^\d{1,30}$/.test(after)) return error(400, 'Invalid stream cursor')
    headers.set('Last-Event-ID', after)
  }
  // Bound the initial connection, leaving the established stream open.
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  let upstream
  try {
    upstream = await fetch(MONTRA_STREAM, {
      headers,
      signal: controller.signal,
      redirect: 'manual',
      cache: 'no-store',
    })
  } catch {
    return error(502, 'Montra stream unavailable')
  } finally {
    clearTimeout(timeout)
  }
  if (
    upstream.status !== 200 ||
    !upstream.body ||
    !/^text\/event-stream(?:\s*;|$)/i.test(upstream.headers.get('Content-Type') || '')
  ) {
    await upstream.body?.cancel().catch(() => {})
    const retry = upstream.headers.get('Retry-After')
    return error(
      upstream.status === 429 ? 429 : 502,
      'Montra stream unavailable',
      retry ? { 'Retry-After': retry } : {},
    )
  }
  // Forward the ReadableStream directly for low latency and cancellation.
  return new Response(upstream.body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function maintenance(db, now) {
  return [
    db.prepare(
      'CREATE TABLE IF NOT EXISTS montra_presence (id TEXT PRIMARY KEY, country TEXT NOT NULL, expires INTEGER NOT NULL)',
    ),
    db.prepare('CREATE INDEX IF NOT EXISTS montra_presence_expiry ON montra_presence (expires)'),
    db.prepare('DELETE FROM montra_presence WHERE expires <= ?').bind(now),
  ]
}

async function presence(request, env, url) {
  const { method } = request
  if (!['GET', 'POST', 'DELETE'].includes(method)) {
    return error(405, 'Unsupported method', { Allow: 'GET, POST, DELETE' })
  }
  if (!env.DB) return error(503, 'Visitor presence unavailable')
  const now = Math.floor(Date.now() / 1000)
  const db = env.DB
  const queries = maintenance(db, now)
  if (method !== 'GET') {
    const origin = request.headers.get('Origin')
    if (origin && origin !== url.origin) return error(403, 'Cross-origin update denied')
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) {
      return error(415, 'JSON required')
    }
    if (Number(request.headers.get('Content-Length')) > 512) return error(413, 'Payload too large')
    const body = await request.json().catch(() => null)
    if (typeof body?.id !== 'string' || !UUID.test(body.id)) return error(400, 'Random UUID required')
    const id = body.id.toLowerCase()
    if (method === 'DELETE') {
      queries.push(db.prepare('DELETE FROM montra_presence WHERE id = ?').bind(id))
    } else {
      const country = request.cf?.country
      if (!/^[A-Z]{2}$/.test(country || '') || country === 'XX') {
        return error(503, 'Country information unavailable')
      }
      queries.push(
        db
          .prepare('INSERT OR REPLACE INTO montra_presence (id, country, expires) VALUES (?, ?, ?)')
          .bind(id, country, now + TTL),
      )
    }
  }
  queries.push(
    db
      .prepare(
        'SELECT country, COUNT(*) AS count FROM montra_presence WHERE expires > ? GROUP BY country ORDER BY count DESC, country ASC',
      )
      .bind(now),
  )
  const result = await db.batch(queries)
  const countries = result[result.length - 1].results
  const total = countries.reduce((sum, row) => sum + row.count, 0)
  return Response.json({ countries, total, ttl: TTL }, { headers: NO_STORE })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/api/stream') return stream(request, url)
    if (url.pathname === '/api/presence') {
      try {
        return await presence(request, env, url)
      } catch {
        return error(503, 'Visitor presence unavailable')
      }
    }
    return env.ASSETS.fetch(request)
  },
  // An optional cron trigger removes expired records during periods without visitors.
  async scheduled(_event, env) {
    if (env.DB) await env.DB.batch(maintenance(env.DB, Math.floor(Date.now() / 1000)))
  },
}

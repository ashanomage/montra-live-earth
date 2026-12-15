import assert from 'node:assert/strict'
import test from 'node:test'
import worker from '../worker/index.js'
const origin = 'https://earth.example'
const invoke = (path, options = {}, env = {}) => worker.fetch(new Request(origin + path, options), env)
test('Stream validates cursor and method', async () => {
  assert.equal((await invoke('/api/stream?after=negative')).status, 400)
  assert.equal((await invoke('/api/stream', { method: 'POST' })).status, 405)
})
test('Presence is unavailable without D1 or a valid country', async () => {
  assert.equal((await invoke('/api/presence')).status, 503)
  const request = {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: crypto.randomUUID() }),
  }
  const env = {
    DB: {
      prepare() {
        return { bind() {} }
      },
    },
  }
  assert.equal((await invoke('/api/presence', request, env)).status, 503)
  request.headers.Origin = 'https://another.example'
  assert.equal((await invoke('/api/presence', request, env)).status, 403)
})

import { createServer } from 'node:http'
import { createOwnerChat, origin } from '../proxy.js'

export const member = { uid: 'user-2', email: 'relative@example.test', email_verified: true, firebase: { sign_in_provider: 'google.com' } }
export const other = { ...member, uid: 'user-3', email: 'unknown@example.test' }
export const key = 'mock-provider-key'
export const email = 'owner@example.test'
export const user = { uid: 'user-1', email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }
export const payload = JSON.stringify({ question: '오늘의 기록을 알려 주세요.' })
export const mockAnswer = () => Response.json({
  status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '답변' }] }],
})

export async function listen(t, handler) {
  const loopback = globalThis.fetch
  const upstream = t.mock.method(globalThis, 'fetch', async () => { throw Error('No external requests') })
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    req.rawBody = Buffer.concat(chunks)
    await handler(req, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => {
    server.close(resolve)
    server.closeAllConnections()
  }))
  const url = 'http://127.0.0.1:' + server.address().port
  const request = (path, method, headers, body) => loopback(url + path, {
    method, headers: { origin, ...headers }, body, signal: AbortSignal.timeout(5000),
  })
  return { request, upstream }
}


// Snapshot reads and staged writes approximate a Firestore transaction. Change
// the revision between read and commit to exercise callback retries deterministically.
function memoryDb(t) {
  const records = new Map()
  let revision = 0
  const snapshot = data => ({ data: () => data })
  const db = {
    records,
    retries: 0,
    doc: t.mock.fn(path => ({ path, get: async () => snapshot(records.get(path)) })),
    write(path, value) {
      records.set(path, value)
      revision++
    },
    runTransaction: t.mock.fn(async operation => {
      for (let attempt = 0; attempt < 8; attempt++) {
        const seen = revision
        const reads = new Map(records)
        const writes = []
        const result = await operation({
          get: async ref => snapshot(reads.get(ref.path)),
          set: (ref, data) => writes.push([ref.path, data]),
        })
        if (db.beforeCommit) {
          const callback = db.beforeCommit
          db.beforeCommit = null
          callback()
        }
        if (revision !== seen) {
          db.retries++
          continue
        }
        for (const [path, data] of writes) db.write(path, data)
        return result
      }
      throw Error('Transaction retries exceeded')
    }),
  }
  return db
}

export async function fixture(t, overrides = {}) {
  const db = memoryDb(t)
  const verifyToken = t.mock.fn(async token => {
    if (token === 'fake-token') return user
    if (token === 'member') return member
    if (token === 'other') return other
    throw Error('Invalid mock token')
  })
  const getKey = t.mock.fn(() => key)
  const handler = createOwnerChat({
    verifyToken, getKey, getOwner: () => email.toUpperCase(), getDb: () => db, ...overrides,
  })
  const { request, upstream } = await listen(t, handler)
  const chat = (headers, body = payload) => request('/api/chat', 'POST', {
    authorization: 'Bearer fake-token', 'content-type': 'application/json', ...headers,
  }, body)
  const speech = (headers, body = Buffer.alloc(12800, 1)) => request('/api/transcribe', 'POST', {
    authorization: 'Bearer fake-token', 'content-type': 'application/octet-stream', ...headers,
  }, body)
  const post = path => (body, headers) => request(path, 'POST', {
    authorization: 'Bearer fake-token', 'content-type': 'application/json', ...headers,
  }, typeof body === 'string' ? body : JSON.stringify(body))
  const status = (token = 'fake-token') => request('/api/status', 'GET', { authorization: 'Bearer ' + token })
  const family = (token, body) => request('/api/family', body === undefined ? 'GET' : 'POST', {
    authorization: 'Bearer ' + token, 'content-type': 'application/json',
  }, typeof body === 'string' ? body : JSON.stringify(body))
  return { family, chat, speech, live: post('/api/live'), classify: post('/api/classify'), status, db, verifyToken, getKey, upstream }
}

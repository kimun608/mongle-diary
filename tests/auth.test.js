import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OAuth2Client } from 'google-auth-library'
import { createAuth } from '../auth-server.js'

const id = '1234567890-mock.apps.googleusercontent.com'
const state = { profile: { name: '하윤', birth: '2026-05-12' }, checks: { 6: [0] }, entries: [] }

async function fixture(t, clientId = id) {
  const dataDir = mkdtempSync(join(tmpdir(), 'mongle-auth-'))
  let auth = createAuth({ dataDir, clientId })
  const server = createServer((req, res) => auth(req, res, () => res.end('{"next":true}')))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    rmSync(dataDir, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  let cookie = ''
  async function api(path, body, extra = {}) {
    const response = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin, cookie, 'Content-Type': 'application/json', ...extra },
      body: JSON.stringify(body),
    })
    const issued = response.headers.get('set-cookie')
    if (issued) {
      assert.match(issued, /HttpOnly; SameSite=Strict/)
      cookie = issued.split(';')[0]
    }
    return { status: response.status, ...await response.json() }
  }
  let signedNonce
  const verify = t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async ({ idToken }) => {
    if (idToken === 'invalid') throw new Error('private failure')
    return { getPayload: () => ({ sub: idToken, email: 'test@example.test', name: '보호자', nonce: signedNonce }) }
  })
  async function signIn(subject) {
    signedNonce = (await api('/api/session')).nonce
    assert.equal((await api('/api/google', { nonce: signedNonce, credential: subject })).status, 200)
    assert.equal(verify.mock.calls.at(-1).arguments[0].audience, id)
    const session = await api('/api/session')
    assert.notEqual(session.nonce, signedNonce)
    assert.deepEqual(session.user, { email: 'test@example.test', name: '보호자' })
    return { session, headers: { 'X-Mongle-Nonce': session.nonce } }
  }
  return {
    api, verify, signIn, dataDir,
    cookie: () => cookie,
    restart: () => { auth = createAuth({ dataDir, clientId }) },
  }
}

test('Google setup is local, first-time only and persisted across restarts', async t => {
  const { api, restart } = await fixture(t, '')
  assert.equal((await api('/')).next, true)
  assert.equal((await api('/api/session')).clientId, '')
  assert.equal((await api('/api/status')).next, true)
  assert.equal((await api('/api/chat', {})).next, true)
  assert.equal((await api('/api/setup', { clientId: id }, { origin: 'http://127.0.0.1:1' })).status, 403)
  assert.equal((await api('/api/setup', { clientId: 'abc.apps.googleusercontent.com' })).status, 400)
  assert.equal((await api('/api/setup', { clientId: id })).ok, true)
  restart()
  assert.equal((await api('/api/session')).clientId, id)
  assert.equal((await api('/api/setup', { clientId: id })).status, 409)
  assert.equal((await api('/api/status')).status, 401)
  assert.equal((await api('/api/chat', {})).status, 401)
})

test('Google login requires same-origin, browser challenge, matching signed nonce and valid token', async t => {
  const { api, cookie, verify, signIn } = await fixture(t)
  const { nonce, user, state: saved } = await api('/api/session')
  assert.equal(user, null)
  assert.equal(saved, null)
  const challengeCookie = cookie()
  const body = { nonce, credential: 'subject' }
  assert.equal((await api('/api/google', body, { origin: 'https://example.com' })).status, 403)
  assert.equal((await api('/api/google', body, { cookie: '' })).status, 403)
  assert.equal((await api('/api/google', { ...body, nonce: 'wrong' })).status, 403)
  assert.equal(verify.mock.calls.length, 0)
  assert.equal((await api('/api/google', body)).status, 401)
  const failure = await api('/api/google', { nonce, credential: 'invalid' })
  assert.equal(failure.status, 401)
  assert.doesNotMatch(failure.error, /private/)
  await signIn('subject')
  assert.notEqual(cookie(), challengeCookie)
  assert.equal((await api('/api/google', body, { cookie: challengeCookie })).status, 403)
  assert.equal((await api('/api/status')).next, true)
  assert.equal((await api('/api/chat', {})).next, true)
})

test('Journal is scoped by subject, versioned and private after logout or restart', async t => {
  const { api, signIn, cookie, restart, dataDir } = await fixture(t)
  const input = { state, version: 0 }
  assert.equal((await api('/api/state', input)).status, 401)
  const { headers } = await signIn('subject-one')
  const oldCookie = cookie()
  assert.equal((await api('/api/state', input)).status, 403)
  assert.equal((await api('/api/state', { version: 0, state: {} }, headers)).status, 400)
  const results = await Promise.all([api('/api/state', input, headers), api('/api/state', input, headers)])
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409])
  assert.equal(results.find(result => result.status === 200).version, 1)
  assert.deepEqual((await api('/api/session')).state, state)
  const files = readdirSync(join(dataDir, 'accounts'))
  assert.equal(files.length, 1)
  assert.match(files[0], /^[a-f0-9]{64}\.json$/)
  assert.equal((await api('/api/logout', {})).status, 403)
  assert.equal((await api('/api/logout', {}, headers)).ok, true)
  assert.equal((await api('/api/session', undefined, { cookie: oldCookie })).user, null)
  const second = await signIn('subject-two')
  assert.equal(second.session.state, null)
  assert.equal((await api('/api/state', input, headers)).status, 403)
  restart()
  assert.equal((await api('/api/session')).state, null)
  const first = await signIn('subject-one')
  assert.deepEqual(first.session.state, state)
  assert.equal(first.session.version, 1)
  assert.equal((await api('/api/state', { state, version: 1 }, first.headers)).version, 2)
})

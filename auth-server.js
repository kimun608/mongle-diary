import { createHash, randomBytes } from 'node:crypto'
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OAuth2Client } from 'google-auth-library'

const routes = new Set(['/api/session', '/api/setup', '/api/google', '/api/logout', '/api/state', '/api/chat', '/api/status'])
const clientPattern = /^\d+(?:-[a-zA-Z0-9_-]+)?\.apps\.googleusercontent\.com$/
const random = () => randomBytes(32).toString('base64url')
const object = v => v && typeof v === 'object' && !Array.isArray(v)

function sameOrigin(req) {
  const { host, origin, 'sec-fetch-site': site } = req.headers
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return false
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) return false
  if (site && site !== 'same-origin' && site !== 'none') return false
  const scheme = req.socket.encrypted ? 'https' : 'http'
  return (req.method === 'GET' && origin === undefined) || origin === `${scheme}://${host}`
}

function readJSON(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

// The exclusive temporary file serializes version checks even across dev and preview.
function save(file, state, version) {
  const pending = file + '.pending'
  const fd = openSync(pending, 'wx', 0o600)
  let committed = false
  try {
    try {
      if ((readJSON(file)?.version ?? 0) !== version) return false
      writeFileSync(fd, JSON.stringify({ state, version: version + 1 }))
    } finally {
      closeSync(fd)
    }
    renameSync(pending, file)
    committed = true
    return true
  } finally {
    if (!committed) rmSync(pending, { force: true })
  }
}

async function readBody(req, limit) {
  const chunks = []
  let bytes = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length
    if (bytes > limit) {
      req.resume()
      return
    }
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function createAuth({ clientId = process.env.GOOGLE_CLIENT_ID, dataDir = join(homedir(), '.mongle') } = {}) {
  const verifier = new OAuth2Client()
  const sessions = new Map()
  const config = join(dataDir, 'google.json')
  const accounts = join(dataDir, 'accounts')

  return async function auth(req, res, next) {
    const path = req.url.split('?')[0]
    if (!routes.has(path)) return next()
    const send = (status, body) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(JSON.stringify(body))
    }
    const fail = (status, error) => send(status, { error })
    if (!sameOrigin(req)) return fail(403, '이 기기의 몽글 화면에서만 이용할 수 있어요.')

    try {
      const id = clientId?.trim() || readJSON(config)?.clientId || ''
      const name = 'mongle_' + req.socket.localPort
      const cookie = req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1)
      const setCookie = (value, seconds) => res.setHeader('Set-Cookie',
        `${name}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}${req.socket.encrypted ? '; Secure' : ''}`)
      for (const [key, value] of sessions) {
        if (value.expires <= Date.now() || value.clientId !== id) sessions.delete(key)
      }
      const current = sessions.get(cookie)
      function issue(user = null, file = null) {
        const key = random()
        const seconds = user ? 7 * 86400 : 600
        const session = { nonce: random(), expires: Date.now() + seconds * 1000, clientId: id, user, file }
        sessions.set(key, session)
        setCookie(key, seconds)
        return session
      }

      if (path === '/api/chat' || path === '/api/status') {
        if (id && !current?.user) return fail(401, '먼저 로그인해 주세요.')
        return next()
      }
      if (req.method !== (path === '/api/session' ? 'GET' : 'POST')) {
        return fail(405, '지원하지 않는 요청이에요.')
      }
      if (path === '/api/session') {
        const session = current || (id ? issue() : null)
        const saved = session?.user ? readJSON(session.file) : null
        return send(200, {
          clientId: id, nonce: session?.nonce ?? '', user: session?.user ?? null,
          state: saved?.state ?? null, version: saved?.version ?? 0,
        })
      }
      if (path === '/api/state' && !current?.user) return fail(401, '로그인한 뒤 저장해 주세요.')
      if (current?.user && (path === '/api/state' || path === '/api/logout') &&
          req.headers['x-mongle-nonce'] !== current.nonce) {
        return fail(403, '로그인이 변경됐어요. 화면을 새로고침해 주세요.')
      }
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return fail(415, 'JSON 형식으로 요청해 주세요.')
      }
      let body
      try {
        body = await readBody(req, path === '/api/state' ? 8 * 1024 * 1024 : 16384)
      } catch {
        return fail(400, '요청 내용을 읽을 수 없어요.')
      }
      if (body === undefined) return fail(413, '저장할 수 있는 용량을 초과했어요.')
      if (!object(body)) return fail(400, '요청 내용을 확인해 주세요.')
      if (path === '/api/setup') {
        if (id) return fail(409, '이미 Google 로그인이 설정되어 있어요.')
        const value = typeof body.clientId === 'string' ? body.clientId.trim() : ''
        if (!clientPattern.test(value)) return fail(400, 'Google 웹 클라이언트 ID를 확인해 주세요.')
        mkdirSync(dataDir, { recursive: true, mode: 0o700 })
        writeFileSync(config, JSON.stringify({ clientId: value }), { flag: 'wx', mode: 0o600 })
        return send(200, { ok: true })
      }
      if (path === '/api/logout') {
        sessions.delete(cookie)
        setCookie('', 0)
        return send(200, { ok: true })
      }
      if (path === '/api/google') {
        if (!id) return fail(503, 'Google 로그인 설정이 필요해요.')
        if (!current || current.user || current.nonce !== body.nonce || !sessions.has(cookie)) {
          return fail(403, '화면을 새로고침하고 다시 로그인해 주세요.')
        }
        if (typeof body.credential !== 'string' || !body.credential) return fail(400, '인증 정보가 필요해요.')
        let payload
        try {
          const ticket = await verifier.verifyIdToken({ idToken: body.credential, audience: id })
          payload = ticket.getPayload()
        } catch {
          return fail(401, 'Google 인증에 실패했어요. 다시 로그인해 주세요.')
        }
        if (!payload?.sub || payload.nonce !== current.nonce || current.expires <= Date.now() || !sessions.delete(cookie)) {
          return fail(401, '로그인 요청을 확인할 수 없어요. 화면을 새로고침해 주세요.')
        }
        const hash = createHash('sha256').update(payload.sub).digest('hex')
        issue({ name: payload.name || payload.email || '보호자', email: payload.email || '' }, join(accounts, hash + '.json'))
        return send(200, { ok: true })
      }

      const { state, version } = body
      if (!sessions.has(cookie) || current.expires <= Date.now()) {
        return fail(401, '로그인이 변경됐어요. 화면을 새로고침해 주세요.')
      }
      if (!Number.isSafeInteger(version) || version < 0 || !object(state?.profile) ||
          !object(state.checks) || !Array.isArray(state.entries)) {
        return fail(400, '저장할 기록 형식을 확인해 주세요.')
      }
      mkdirSync(accounts, { recursive: true, mode: 0o700 })
      if (!save(current.file, state, version)) {
        return fail(409, '다른 창에서 먼저 저장했어요. 새로고침 후 다시 확인해 주세요.')
      }
      return send(200, { version: version + 1 })
    } catch (err) {
      if (err.code === 'EEXIST') return fail(409, '다른 창에서 저장 중이에요. 잠시 후 다시 확인해 주세요.')
      return fail(500, '이 기기의 저장 공간을 확인하고 다시 시도해 주세요.')
    }
  }
}

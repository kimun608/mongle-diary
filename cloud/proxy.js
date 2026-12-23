import { createHash } from 'node:crypto'
import { createChatAPI } from './shared-chat.js'
import { changeFamily, FamilyError, readFamily } from './family.js'
import { checkAudio, transcribe, SpeechError } from './transcribe.js'
import { liveCall, readOffer } from './live.js'
import { classify, readTranscript } from './classify.js'

export const projectId = 'mongle-diary-518116'
export const origin = `https://${projectId}.firebaseapp.com`
const dayInSeoul = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' })
const dailyLimit = 30

async function requireFamilyAccess(db, viewer, now, tx) {
  const { role } = await readFamily(db, viewer, now, tx)
  if (role !== 'owner' && role !== 'member') {
    throw new FamilyError(403, 'GPT를 사용할 수 있는 가족 계정인지 확인해 주세요.')
  }
}

// Chat and dictation use independent counters. Neither stores request contents.
async function reserve(db, viewer, now, collection) {
  const hash = createHash('sha256').update(viewer.owner).digest('hex')
  return db.runTransaction(async tx => {
    // Revoking a member during a reservation forces Firestore to retry the authorization.
    await requireFamilyAccess(db, viewer, now, tx)
    const day = dayInSeoul.format(now())
    const ref = db.doc(collection + '/' + hash)
    const data = (await tx.get(ref)).data()
    const count = data?.day === day ? data.count : 0
    if (!Number.isSafeInteger(count) || count < 0) throw Error()
    if (count >= dailyLimit) return false
    tx.set(ref, { day, count: count + 1 })
    return true
  })
}

export function createOwnerChat({ verifyToken, getOwner, getKey, getDb, now = Date.now }) {
  const chat = createChatAPI({ getKey, allowRequest: req => req.headers.origin === origin })
  return async (req, res) => {
    const json = (code, value) => {
      if (res.destroyed || res.writableEnded) return
      if (!res.headersSent) {
        res.writeHead(code, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        })
      }
      res.end(JSON.stringify(value) + '\n')
    }
    const fail = (code, error) => json(code, { error })
    const path = req.url.split('?')[0]
    if (req.headers.origin !== origin) return fail(403, '몽글 앱에서만 사용할 수 있어요.')
    const family = path === '/api/family'
    const grouping = path === '/api/classify'
    const live = path === '/api/live'
    const speech = live || path === '/api/transcribe'
    if (!family && !speech && !grouping && !['/api/chat', '/api/status'].includes(path)) return fail(404, '지원하지 않는 주소예요.')
    if (family ? !['GET', 'POST'].includes(req.method) : req.method !== (path === '/api/status' ? 'GET' : 'POST')) {
      return fail(405, '지원하지 않는 요청이에요.')
    }

    const bearer = /^Bearer ([^\s,]+)$/i.exec(req.headers.authorization || '')
    if (!bearer) return fail(401, '먼저 Google 계정으로 로그인해 주세요.')
    let user
    try {
      user = await verifyToken(bearer[1])
    } catch {
      return fail(401, '다시 로그인해 주세요.')
    }

    try {
      const owner = getOwner()?.trim().toLowerCase()
      if (!owner || !user?.uid || user.firebase?.sign_in_provider !== 'google.com' ||
          user.email_verified !== true || typeof user.email !== 'string' || !user.email.trim()) {
        return fail(403, '이메일이 확인된 Google 계정으로 로그인해 주세요.')
      }
      const viewer = { owner, uid: user.uid, email: user.email.toLowerCase() }
      const contentType = req.headers['content-type']?.split(';')[0].trim().toLowerCase()
      if (req.method === 'POST' && path !== '/api/transcribe') {
        if (contentType !== 'application/json') {
          return fail(415, 'JSON 형식으로 요청해 주세요.')
        }
        if (req.rawBody?.length > (family ? 4096 : 65536)) return fail(413, '요청 내용을 조금 줄여 주세요.')
      }
      if (grouping) {
        const text = readTranscript(req)
        if (!(await reserve(getDb(), viewer, now, 'mongleClassificationQuota'))) {
          return fail(429, '오늘의 가족 AI 분류 30회를 모두 사용했어요.')
        }
        if (res.destroyed) return
        const cancel = new AbortController()
        res.once('close', () => cancel.abort())
        return json(200, await classify(text, getKey(), cancel.signal))
      }
      if (speech) {
        const offer = live ? readOffer(req) : null
        if (!live) checkAudio(contentType, req.rawBody)
        if (!(await reserve(getDb(), viewer, now, 'mongleSpeechQuota'))) {
          return fail(429, '오늘의 가족 AI 음성 인식 30회를 모두 사용했어요. 한국 시간 자정에 초기화돼요.')
        }
        if (res.destroyed) return
        const cancel = new AbortController()
        res.once('close', () => cancel.abort())
        if (live) return json(200, { sdp: await liveCall(offer, getKey(), cancel.signal) })
        const text = await transcribe(req.rawBody, getKey(), cancel.signal)
        return json(200, { text })
      }
      const db = getDb()
      if (family) {
        let state
        if (req.method === 'GET') {
          state = await readFamily(db, viewer, now)
        } else {
          let body
          try {
            body = req.rawBody ? JSON.parse(req.rawBody.toString('utf8')) : req.body
          } catch {
            return fail(400, '가족 연결 요청을 읽을 수 없어요.')
          }
          state = await changeFamily(db, viewer, body, now)
        }
        return json(200, state)
      }
      if (path === '/api/status') {
        await requireFamilyAccess(db, viewer, now)
      } else if (!(await reserve(db, viewer, now, 'mongleChatQuota'))) {
        return fail(429, '오늘의 가족 GPT 질문 30회를 모두 사용했어요. 한국 시간으로 자정에 다시 사용할 수 있어요.')
      }
      await chat(req, res, () => fail(404, '지원하지 않는 주소예요.'))
    } catch (error) {
      // Keep provider errors and all request data out of Firebase logs.
      if (error instanceof FamilyError || error instanceof SpeechError) return fail(error.status, error.message)
      if (speech) return fail(503, '음성 인식에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
      if (family) return fail(503, '가족 연결 상태를 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
      fail(503, 'GPT 연결을 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
    }
  }
}

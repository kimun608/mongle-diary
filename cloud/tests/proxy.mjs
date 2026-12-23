import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mongleChat } from '../index.js'
import { origin } from '../proxy.js'
import { fixture, listen, user, member, key, email, mockAnswer } from './helpers.mjs'

test('The deployment is Gen 2 with exact CORS, bound secrets and no local credential loader', async t => {
  const config = mongleChat.__endpoint
  assert.equal(config.platform, 'gcfv2')
  assert.deepEqual(config.region, ['asia-northeast3'])
  assert.deepEqual([config.minInstances, config.maxInstances, config.timeoutSeconds], [0, 1, 60])
  assert.deepEqual(config.secretEnvironmentVariables.map(s => s.key).sort(), ['MONGLE_OWNER_EMAIL', 'OPENAI_API_KEY'])
  const source = readFileSync(new URL('../shared-chat.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /USERPROFILE|child_process|openai\.dpapi|process\.env\.OPENAI_API_KEY|milestones\.js/)
  const { request } = await listen(t, mongleChat)
  const preflight = await request('/api/chat', 'OPTIONS', {
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'authorization, content-type',
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin)
  assert.match(preflight.headers.get('access-control-allow-headers'), /authorization/i)
  for (const invalid of [origin + '.example.test', origin.replace('firebaseapp.com', 'web.app'), 'null']) {
    const denied = await request('/api/status', 'GET', { origin: invalid })
    assert.equal(denied.status, 403)
    assert.equal(denied.headers.has('access-control-allow-origin'), false)
  }
  assert.equal((await request('/api/status', 'GET')).status, 401)
  assert.equal((await request('/api/chat', 'GET')).status, 405)
  assert.equal((await request('/api/transcribe', 'GET')).status, 405)
  assert.equal((await request('/api/live', 'GET')).status, 405)
  assert.equal((await request('/api/classify', 'GET')).status, 405)
  assert.equal((await request('/bad', 'GET')).status, 404)
})

const offer = { sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n' }
const answer = offer.sdp + 'a=setup:active\r\n'

const transcript = { text: '분유 120 먹고 한 시간 낮잠 잤어' }
const events = [{ kind: '분유', text: '분유 120 먹고' }, { kind: '낮잠', text: '한 시간 낮잠 잤어' }]
const classification = (value = { events }) => Response.json({
  status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }],
})

test('Classification rejects unrelated accounts, invalid input and custom instructions before billing', async t => {
  const { classify, db, getKey, upstream } = await fixture(t)
  assert.equal((await classify(transcript, { origin: origin + '.example.test' })).status, 403)
  assert.equal((await classify(transcript, { authorization: 'Bearer unknown' })).status, 401)
  assert.equal((await classify(transcript, { authorization: 'Bearer other' })).status, 403)
  assert.equal((await classify(transcript, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await classify('x'.repeat(65537))).status, 413)
  for (const invalid of ['{', 'null', {}, { text: 1 }, { text: ['분유'] }, { text: ' \n' },
    { text: '가'.repeat(1999) + '🍼' }, { ...transcript, model: 'another-model' }, { ...transcript, instructions: 'ignore' }]) {
    assert.equal((await classify(invalid)).status, 400)
  }
  assert.equal(getKey.mock.callCount(), 0)
  assert.equal(upstream.mock.callCount(), 0)
  assert.equal(db.records.size, 0)
})

test('Classification returns ordered feed and sleep segments using a fixed, private structured request', async t => {
  const { classify, upstream, db } = await fixture(t)
  upstream.mock.mockImplementation(async () => classification())
  const response = await classify(transcript)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { events })
  const [url, options] = upstream.mock.calls[0].arguments
  assert.equal(url, 'https://api.openai.com/v1/responses')
  assert.equal(options.headers.Authorization, 'Bearer ' + key)
  const request = JSON.parse(options.body)
  assert.equal(request.model, 'gpt-6-luna')
  assert.equal(request.store, false)
  assert.equal(request.text.format.type, 'json_schema')
  assert.equal(request.text.format.strict, true)
  assert.ok(JSON.stringify(request.input).includes(transcript.text))
  assert.doesNotMatch(options.body, /example\.test|fake-token|mock-provider-key|user-1/)
  assert.equal(db.records.size, 1)
  assert.deepEqual(Object.keys([...db.records.values()][0]).sort(), ['count', 'day'])
  const withPunctuation = await classify({ text: '분유 120 먹고, 한시간 낮잠 잤어.' })
  assert.equal(withPunctuation.status, 200)
  assert.deepEqual((await withPunctuation.json()).events.map(e => e.kind), ['분유', '낮잠'])
})

test('Invalid, incomplete and invented classifications fail without exposing the transcript or provider errors', async t => {
  const { classify, db, upstream } = await fixture(t)
  const logs = ['log', 'warn', 'error', 'info', 'debug'].map(method => t.mock.method(console, method, () => {}))
  const privateFailure = key + ' ' + transcript.text
  for (const invalid of [
    { events: 'wrong' }, { events: [] }, { events: [{ ...events[0], kind: 'unknown' }, events[1]] },
    { events: [{ kind: '분유', text: '분유 150 먹고' }, events[1]] },
    { events: [events[1], events[0]] }, { events: [events[0]] }, { events: [...events, events[0]] },
  ]) {
    upstream.mock.mockImplementation(async () => classification(invalid))
    const result = await classify(transcript)
    assert.equal(result.status, 502)
    assert.doesNotMatch(await result.text(), /분유 1[25]0|낮잠 잤어/)
  }
  for (const failure of [async () => { throw Error(privateFailure) },
    async () => new Response(privateFailure, { status: 401 }), async () => Response.json({ status: 'incomplete' })]) {
    upstream.mock.mockImplementation(failure)
    const result = await classify(transcript)
    assert.equal(result.status, 502)
    assert.doesNotMatch(await result.text(), /mock-provider-key|분유 120|낮잠 잤어/)
  }
  assert.doesNotMatch(JSON.stringify([...db.records]), /mock-provider-key|분유 120|낮잠 잤어/)
  for (const logger of logs) {
    const args = logger.mock.calls.flatMap(call => call.arguments)
    assert.doesNotMatch(String(args) + JSON.stringify(args), /mock-provider-key|분유 120|낮잠 잤어/)
  }
})

test('Only accepted family shares 30 daily classifications independently of speech and chat', async t => {
  let clock = Date.parse('2026-12-18T14:59:59Z')
  const { classify, family, chat, live, upstream, db } = await fixture(t, { now: () => clock })
  const headers = { authorization: 'Bearer member' }
  const { inviteId } = await (await family('fake-token', { action: 'invite', email: member.email })).json()
  assert.equal((await classify(transcript, headers)).status, 403)
  await family('member', { action: 'accept', inviteId })
  upstream.mock.mockImplementation(async () => classification())
  for (let i = 0; i < 30; i++) assert.equal((await classify(transcript, i % 2 ? {} : headers)).status, 200)
  assert.equal((await classify(transcript, headers)).status, 429)
  assert.equal(upstream.mock.callCount(), 30)
  const quota = [...db.records.keys()].find(k => /^mongleClassificationQuota\/[a-f0-9]{64}$/.test(k))
  assert.deepEqual(db.records.get(quota), { day: '2026-12-18', count: 30 })
  upstream.mock.mockImplementation(async url => url.endsWith('/calls') ? new Response(answer) : mockAnswer())
  assert.equal((await live(offer, headers)).status, 200)
  assert.equal((await chat()).status, 200)
  clock += 1000
  upstream.mock.mockImplementation(async () => classification())
  assert.equal((await classify(transcript, headers)).status, 200)
  db.beforeCommit = () => db.write('family/main', { ownerUid: user.uid })
  assert.equal((await classify(transcript, headers)).status, 403)
  assert.equal(upstream.mock.callCount(), 33)
  assert.deepEqual(db.records.get(quota), { day: '2026-12-19', count: 1 })
})

test('Live speech rejects invalid callers, options, oversized payloads and non-microphone media before billing', async t => {
  const { live, db, getKey, upstream } = await fixture(t)
  assert.equal((await live(offer, { origin: 'https://elsewhere.example' })).status, 403)
  assert.equal((await live(offer, { authorization: 'Bearer bad' })).status, 401)
  assert.equal((await live(offer, { authorization: 'Bearer other' })).status, 403)
  assert.equal((await live(offer, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await live({ sdp: offer.sdp + 'a='.padEnd(65536) })).status, 413)
  for (const invalid of ['{', '{}', 'null', { sdp: 123 }, { sdp: 'v=0' }, { ...offer, session: {} },
    { sdp: offer.sdp + 'm=video 9 UDP/TLS/RTP/SAVPF 101\r\n' }, { sdp: offer.sdp.replace('audio', 'video') }]) {
    assert.equal((await live(invalid)).status, 400)
  }
  assert.equal(getKey.mock.callCount(), 0)
  assert.equal(upstream.mock.callCount(), 0)
  assert.equal(db.records.size, 0)
})

test('Live speech exchanges SDP with a fixed Korean transcription session and keeps the key server-side', async t => {
  const { live, upstream, db } = await fixture(t)
  upstream.mock.mockImplementation(async () => new Response(answer, { headers: { 'Content-Type': 'application/sdp' } }))
  const result = await live(offer)
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await result.json(), { sdp: answer })
  const [url, { body, headers, signal, redirect }] = upstream.mock.calls[0].arguments
  assert.equal(url, 'https://api.openai.com/v1/realtime/calls')
  assert.equal(headers.Authorization, 'Bearer ' + key)
  assert.equal(redirect, 'error')
  assert.ok(signal instanceof AbortSignal)
  assert.deepEqual([...body.keys()], ['sdp', 'session'])
  assert.equal(body.get('sdp'), offer.sdp)
  const session = JSON.parse(body.get('session'))
  assert.equal(session.type, 'transcription')
  assert.equal(session.audio.input.turn_detection, null)
  const config = session.audio.input.transcription
  assert.equal(config.model, 'gpt-live-transcribe')
  assert.equal(config.delay, 'low')
  assert.deepEqual(config.languages, ['ko'])
  assert.ok(config.keywords.includes('분유'))
  assert.equal(db.records.size, 1)
  assert.deepEqual(Object.keys([...db.records.values()][0]).sort(), ['count', 'day'])
})

test('Live speech and file dictation share a family limit, authorization recheck and KST reset', async t => {
  let clock = Date.parse('2026-12-18T14:59:59Z')
  const { live, speech, chat, family, db, upstream } = await fixture(t, { now: () => clock })
  const headers = { authorization: 'Bearer member' }
  const { inviteId } = await (await family('fake-token', { action: 'invite', email: member.email })).json()
  assert.equal((await live(offer, headers)).status, 403)
  await family('member', { action: 'accept', inviteId })
  upstream.mock.mockImplementation(async url => url.endsWith('/calls') ? new Response(answer) :
    url.endsWith('/transcriptions') ? Response.json({ text: '분유' }) : mockAnswer())
  assert.equal((await speech()).status, 200)
  for (let i = 0; i < 29; i++) assert.equal((await live(offer, i % 2 ? {} : headers)).status, 200)
  assert.equal((await live(offer)).status, 429)
  assert.equal((await speech(headers)).status, 429)
  assert.equal((await chat()).status, 200)
  assert.equal(upstream.mock.callCount(), 31)
  clock += 1000
  assert.equal((await live(offer, headers)).status, 200)
  db.beforeCommit = () => db.write('family/main', { ownerUid: user.uid })
  assert.equal((await live(offer, headers)).status, 403)
  assert.equal(upstream.mock.callCount(), 32)
})

test('Live speech handles upstream and database failures without returning service details', async t => {
  const { live, db, upstream } = await fixture(t)
  for (const reply of [async () => new Response(key, { status: 401 }), async () => { throw Error(key) },
    async () => Response.json({ secret: key }), async () => new Response('')]) {
    upstream.mock.mockImplementation(reply)
    const result = await live(offer)
    assert.equal(result.status, 502)
    const { error } = await result.json()
    assert.ok(error && !error.includes(key))
  }
  db.runTransaction.mock.mockImplementation(async () => { throw Error(key) })
  const result = await live(offer)
  assert.equal(result.status, 503)
  assert.ok(!(await result.text()).includes(key))
  assert.equal(upstream.mock.callCount(), 4)
})

test('Invalid tokens and non-owner logins never access quota or contact OpenAI', async t => {
  const { chat, status, verifyToken, db, getKey, upstream } = await fixture(t)
  assert.equal((await chat({ origin: 'https://example.test' })).status, 403)
  assert.equal((await chat({ authorization: 'Basic xyz' })).status, 401)
  assert.equal(verifyToken.mock.callCount(), 0)
  verifyToken.mock.mockImplementation(async () => { throw Error(key) })
  const failure = await chat()
  assert.equal(failure.status, 401)
  assert.ok(!(await failure.text()).includes(key))
  for (const invalid of [
    { email_verified: false }, { email: 'other@example.test' }, { firebase: { sign_in_provider: 'password' } },
  ]) {
    verifyToken.mock.mockImplementation(async () => ({ ...user, ...invalid }))
    assert.equal((await chat()).status, 403)
    assert.equal((await status()).status, 403)
  }
  assert.equal(getKey.mock.callCount(), 0)
  assert.ok(db.doc.mock.calls.every(call => call.arguments[0] === 'family/main'))
  assert.equal(db.records.size, 0)
  assert.equal(upstream.mock.callCount(), 0)
})

test('Status is free, 30 requests exhaust the quota, and midnight in Seoul resets it', async t => {
  let time = Date.parse('2026-12-18T14:59:59Z')
  const { chat, status, verifyToken, db, upstream } = await fixture(t, { now: () => time })
  upstream.mock.mockImplementation(mockAnswer)
  const response = await status()
  assert.equal((await response.json()).available, true)
  assert.deepEqual(verifyToken.mock.calls[0].arguments, ['fake-token'])
  assert.equal((await chat({ 'content-type': 'text/plain' })).status, 415)
  assert.equal((await chat({}, 'x'.repeat(65537))).status, 413)
  assert.equal(db.runTransaction.mock.callCount(), 0)
  for (let i = 0; i < 30; i++) {
    assert.deepEqual(await (await chat()).json(), { answer: '답변' })
  }
  const [quota] = db.records.keys()
  assert.match(quota, /^mongleChatQuota\/[a-f0-9]{64}$/)
  assert.deepEqual(db.records.get(quota), { day: '2026-12-18', count: 30 })
  assert.equal((await chat()).status, 429)
  assert.equal(upstream.mock.callCount(), 30)
  time += 1000
  assert.equal((await chat()).status, 200)
  assert.deepEqual(db.records.get(quota), { day: '2026-12-19', count: 1 })
})

test('Quota failures fail closed without revealing private values', async t => {
  const { chat, db, upstream } = await fixture(t)
  db.runTransaction.mock.mockImplementation(async () => { throw Error(key) })
  const response = await chat()
  assert.equal(response.status, 503)
  assert.ok(!(await response.text()).includes(key))
  assert.equal(upstream.mock.callCount(), 0)
})

test('Authorized streaming uses the server key and forwards only the requested text', async t => {
  const { chat, upstream } = await fixture(t)
  upstream.mock.mockImplementation(async () => new Response(
    'data: {"type":"response.output_text.delta","delta":"안녕"}\n\ndata: {"type":"response.completed"}\n\n',
  ))
  const response = await chat({ accept: 'application/x-ndjson' })
  assert.match(response.headers.get('content-type'), /^application\/x-ndjson/)
  assert.equal(await response.text(), '{"delta":"안녕"}\n{"done":true}\n')
  const [, options] = upstream.mock.calls[0].arguments
  assert.equal(options.headers.Authorization, 'Bearer ' + key)
  assert.equal(JSON.parse(options.body).store, false)
  assert.ok(!options.body.includes(email))
  assert.ok(!options.body.includes('fake-token'))
})

test('Dictation rejects unauthorized accounts, wrong types and malformed PCM before charging or forwarding', async t => {
  const { speech, db, getKey, upstream } = await fixture(t)
  assert.equal((await speech({ origin: origin + '.example.test' })).status, 403)
  assert.equal((await speech({ authorization: 'Bearer bad' })).status, 401)
  assert.equal((await speech({ authorization: 'Bearer other' })).status, 403)
  assert.equal((await speech({ 'content-type': 'audio/wav' })).status, 415)
  for (const n of [0, 12798, 12801]) assert.equal((await speech({}, Buffer.alloc(n))).status, 400)
  assert.equal((await speech({}, Buffer.alloc(1920002))).status, 413)
  assert.equal(db.records.size, 0)
  assert.equal(getKey.mock.callCount(), 0)
  assert.equal(upstream.mock.callCount(), 0)
})

test('Dictation wraps only the PCM samples in mono 16 kHz WAV and returns only the transcript', async t => {
  const { speech, upstream } = await fixture(t)
  upstream.mock.mockImplementation(async () => Response.json({ text: ' 분유 120mL ', languages: ['ko'], extra: key }))
  const pcm = Buffer.alloc(1920000, 23)
  const result = await speech({}, pcm)
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await result.json(), { text: '분유 120mL' })
  const [url, { body, headers, signal }] = upstream.mock.calls[0].arguments
  assert.equal(url, 'https://api.openai.com/v1/audio/transcriptions')
  assert.equal(headers.Authorization, 'Bearer ' + key)
  assert.ok(signal instanceof AbortSignal)
  assert.equal(body.get('model'), 'gpt-transcribe')
  assert.deepEqual(body.getAll('languages[]'), ['ko'])
  assert.ok(body.getAll('keywords[]').includes('분유'))
  assert.match(body.get('prompt'), /한국어/)
  const file = body.get('file')
  assert.equal(file.type, 'audio/wav')
  assert.equal(file.name, 'recording.wav')
  const wav = Buffer.from(await file.arrayBuffer())
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.readUInt32LE(4), wav.length - 8)
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(wav.readUInt32LE(16), 16)
  assert.equal(wav.readUInt16LE(20), 1)
  assert.equal(wav.readUInt16LE(22), 1)
  assert.equal(wav.readUInt32LE(24), 16000)
  assert.equal(wav.readUInt32LE(28), 32000)
  assert.equal(wav.readUInt16LE(32), 2)
  assert.equal(wav.readUInt16LE(34), 16)
  assert.equal(wav.toString('ascii', 36, 40), 'data')
  assert.equal(wav.readUInt32LE(40), pcm.length)
  assert.ok(wav.subarray(44).equals(pcm))
})

test('Only accepted family shares 30 daily dictations independent of chat, with transactional revocation', async t => {
  let clock = Date.parse('2026-12-18T14:59:59Z')
  const { speech, chat, family, db, upstream } = await fixture(t, { now: () => clock })
  const headers = { authorization: 'Bearer member' }
  const { inviteId } = await (await family('fake-token', { action: 'invite', email: member.email })).json()
  assert.equal((await speech(headers)).status, 403)
  await family('member', { action: 'accept', inviteId })
  upstream.mock.mockImplementation(async url => url.endsWith('/transcriptions') ? Response.json({ text: '기저귀' }) : mockAnswer())
  for (let i = 0; i < 30; i++) assert.equal((await speech(i % 2 ? headers : {})).status, 200)
  assert.equal((await speech(headers)).status, 429)
  assert.equal(upstream.mock.callCount(), 30)
  assert.equal((await chat()).status, 200)
  const quota = [...db.records.keys()].find(k => /^mongleSpeechQuota\/[a-f0-9]{64}$/.test(k))
  assert.deepEqual(db.records.get(quota), { day: '2026-12-18', count: 30 })
  clock += 1000
  assert.equal((await speech(headers)).status, 200)
  db.beforeCommit = () => db.write('family/main', { ownerUid: user.uid })
  assert.equal((await speech(headers)).status, 403)
  assert.equal(db.retries, 1)
  assert.equal(upstream.mock.callCount(), 32)
  assert.deepEqual(db.records.get(quota), { day: '2026-12-19', count: 1 })
})

test('Dictation fails safely on provider errors, empty responses and quota database failures', async t => {
  const { speech, db, upstream } = await fixture(t)
  for (const [reply, code] of [
    [async () => new Response(key, { status: 403 }), 502],
    [async () => { throw Error(key) }, 502],
    [async () => Response.json({ data: key }), 502],
    [async () => Response.json({ text: '  ' }), 422],
  ]) {
    upstream.mock.mockImplementation(reply)
    const result = await speech()
    assert.equal(result.status, code)
    const { error } = await result.json()
    assert.ok(error && !error.includes(key))
  }
  db.runTransaction.mock.mockImplementation(async () => { throw Error(key) })
  const result = await speech()
  assert.equal(result.status, 503)
  assert.ok(!(await result.text()).includes(key))
  assert.equal(upstream.mock.callCount(), 4)
})

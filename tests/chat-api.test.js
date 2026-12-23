import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { chatAPI, createChatAPI } from '../chat-server.js'
import { localAnswer, safeSleep } from '../src/journal.js'

const marker = 'FAKE-KEY-FOR-LOCAL-TESTS'
const question = '오늘 얼마나 잤어?'

async function fixture(t, configured = true, handler = chatAPI) {
  // Replace the entire environment for the test, without inspecting the host credentials.
  t.mock.property(process, 'env', configured ? { OPENAI_API_KEY: marker, OPENAI_MODEL: 'test-model' } : {})
  const loopback = globalThis.fetch
  const upstream = t.mock.method(globalThis, 'fetch', async () => { throw Error('Unexpected upstream request') })
  const server = createServer((req, res) => handler(req, res, () => res.end('{"next":true}')))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => {
    server.close(resolve)
    server.closeAllConnections()
  }))
  const origin = 'http://127.0.0.1:' + server.address().port
  function request(path, body, headers = {}) {
    return loopback(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { origin, 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
  }
  async function api(path, body, headers) {
    const response = await request(path, body, headers)
    const raw = await response.text()
    assert.ok(!raw.includes(marker))
    assert.ok(!JSON.stringify([...response.headers]).includes(marker))
    const data = JSON.parse(raw)
    if (!data.next) assert.equal(response.headers.get('cache-control'), 'no-store')
    if (!response.ok) assert.deepEqual(Object.keys(data), ['error'])
    return { status: response.status, ...data }
  }
  return { api, request, upstream }
}

test('No key exposes only unavailable status and never contacts a provider', async t => {
  const { api, upstream } = await fixture(t, false)
  assert.deepEqual(await api('/api/status'), { status: 200, available: false,model:'gpt-6.2-sol' })
  assert.equal((await api('/api/chat', { question })).status, 503)
  assert.equal((await api('/other')).next, true)
  assert.equal(upstream.mock.callCount(), 0)
})

test('Chat rejects cross-origin, invalid or oversized requests before any outbound call', async t => {
  const { api, upstream } = await fixture(t)
  assert.deepEqual(await api('/api/status'), { status: 200, available: true,model:'test-model' })
  assert.equal((await api('/api/status', undefined, { origin: 'https://example.test' })).status, 403)
  assert.equal((await api('/api/chat', { question }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal((await api('/api/chat')).status, 405)
  assert.equal((await api('/api/status', {})).status, 405)
  assert.equal((await api('/api/chat', { question }, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await api('/api/chat', { question: 'x'.repeat(65537) })).status, 413)
  for (const bad of ['{', { question: '  ' }, { question: 'x'.repeat(1201) },
    { question, context: 'x'.repeat(4001) }, { question, history: [{ role: 'developer', content: 'bad' }] }]) {
    assert.equal((await api('/api/chat', bad)).status, 400)
  }
  assert.equal(upstream.mock.callCount(), 0)
})

test('Only completed assistant text is returned and the server sends a bounded summary', async t => {
  const { api, upstream } = await fixture(t)
  upstream.mock.mockImplementation(async () => Response.json({
    status: 'completed',
    output: [
      { type: 'reasoning', text: marker },
      { type: 'message', content: [{ type: 'output_text', text: '13시간 잤어요.' }] },
    ],
  }))
  const history = Array.from({ length: 8 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i) }))
  const context = '수면 기록 합계 780분'
  const result = await api('/api/chat', { question, context, history, profile: { name: 'private-name' } })
  assert.deepEqual(result, { status: 200, answer: '13시간 잤어요.' })
  assert.equal(upstream.mock.callCount(), 1)
  const [url, options] = upstream.mock.calls[0].arguments
  assert.equal(url, 'https://api.openai.com/v1/responses')
  assert.equal(options.headers.Authorization, 'Bearer ' + marker)
  assert.equal(options.redirect, 'error')
  assert.doesNotMatch(options.body, /private-name|FAKE-KEY/)
  const payload = JSON.parse(options.body)
  assert.equal(payload.store, false)
  assert.equal(payload.model, 'test-model')
  assert.equal(payload.input[0].role, 'developer')
  assert.deepEqual(payload.input.slice(1, -1), history.slice(-6))
  assert.ok(payload.input.at(-1).content.includes(context))
  assert.ok(payload.input.at(-1).content.includes(question))
})

test('Provider errors, malformed data and incomplete replies never expose upstream details', async t => {
  const { api, upstream } = await fixture(t)
  for (const respond of [
    () => Response.json({ error: marker }, { status: 401 }),
    () => new Response(marker),
    () => { throw Error(marker) },
    () => Response.json({ status: 'completed', output: [] }),
    () => Response.json({ status: 'incomplete', output: [{ type: 'message', content: [{ type: 'output_text', text: marker }] }] }),
  ]) {
    upstream.mock.mockImplementation(respond)
    const result = await api('/api/chat', { question })
    assert.equal(result.status, 502)
    assert.ok(result.error)
  }
})

test('Local fallback distinguishes missing sleep details and prioritizes concerns in notes', () => {
  const infant = localAnswer(question, [], 1, [])
  assert.ok(infant.includes(safeSleep))
  assert.match(infant, /14~17시간/)
  assert.doesNotMatch(infant, /부족|0시간 잤/)
  const partial = localAnswer(question, [{ type: 'sleep', text: '낮잠', time: '13:00', minutes: 30 }], 6, [])
  assert.match(partial, /30분/)
  assert.match(partial, /빠진/)
  const urgent = localAnswer('어떤 놀이가 좋아?', [{ type: 'note', text: '깨워도 반응이 없어요' }], 3, [])
  assert.match(urgent, /119/)
  assert.doesNotMatch(urgent, /놀이/)
})

const streaming = { Accept: 'application/x-ndjson' }
const event = (type, extra = {}) => 'event: ' + type + '\ndata: ' + JSON.stringify({ type, ...extra }) + '\n\n'
const textEvent = delta => event('response.output_text.delta', { delta })
const complete = event('response.completed', { response: { status: 'completed' } })

test('Korean text arrives immediately, even when SSE frames and UTF-8 characters span reads', async t => {
  const { upstream, request } = await fixture(t)
  let feed
  upstream.mock.mockImplementation(async () => new Response(new ReadableStream({
    start(controller) {
      feed = controller
      const frames = ': keepalive\n\n' + event('response.created') +
        event('response.reasoning.delta', { delta: marker }) + textEvent('잘 잤어요.')
      for (const byte of Buffer.from(frames.replaceAll('\n', '\r\n'))) {
        controller.enqueue(Uint8Array.of(byte))
      }
    },
  })))
  const response = await request('/api/chat', { question }, streaming)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /^application\/x-ndjson/)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let first = ''
  while (!first.includes('\n')) {
    const { done, value } = await reader.read()
    assert.equal(done, false)
    first += value
  }
  assert.deepEqual(JSON.parse(first), { delta: '잘 잤어요.' })
  // The browser has already received this delta before the source has finished.
  feed.enqueue(Buffer.from(textEvent('\n낮잠도 기록해 보세요.') + event('response.output_text.done') + complete))
  feed.close()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    rest += value
  }
  assert.deepEqual(rest.trim().split('\n').map(JSON.parse), [{ delta: '\n낮잠도 기록해 보세요.' }, { done: true }])
  const payload = JSON.parse(upstream.mock.calls[0].arguments[1].body)
  assert.equal(payload.stream, true)
  assert.equal(payload.store, false)
})

test('Streaming requests still return JSON errors before the first text delta', async t => {
  const { upstream, api } = await fixture(t)
  assert.equal((await api('/api/chat', { question: 'example@example.test' }, streaming)).status, 400)
  assert.equal(upstream.mock.callCount(), 0)
  for (const reply of [
    Response.json({ error: marker }, { status: 429 }),
    new Response(event('error', { message: marker })),
    new Response(complete),
  ]) {
    upstream.mock.mockImplementation(async () => reply)
    assert.equal((await api('/api/chat', { question }, streaming)).status, 502)
  }
})

test('Partial answers receive one safe error on provider failure, malformed data or abrupt EOF', async t => {
  const { upstream, request } = await fixture(t)
  for (const ending of [
    event('error', { message: marker }),
    event('response.failed', { response: { error: marker } }),
    event('response.incomplete'),
    event('response.output_text.done'),
    'data: ' + marker + '\n\n',
  ]) {
    upstream.mock.mockImplementation(async () => new Response(textEvent('하나') + ending))
    const response = await request('/api/chat', { question }, streaming)
    const raw = await response.text()
    assert.ok(!raw.includes(marker))
    const rows = raw.trim().split('\n').map(JSON.parse)
    assert.equal(rows.length, 2)
    assert.deepEqual(rows[0], { delta: '하나' })
    assert.deepEqual(Object.keys(rows[1]), ['error'])
    assert.ok(rows[1].error)
  }
})

test('Disconnecting the browser cancels the upstream fetch', async t => {
  const { upstream, request } = await fixture(t)
  upstream.mock.mockImplementation(async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(Buffer.from(textEvent('시작'))) },
  })))
  const response = await request('/api/chat', { question }, streaming)
  const { signal } = upstream.mock.calls[0].arguments[1]
  assert.equal(signal.aborted, false)
  const cancelled = once(signal, 'abort', { signal: AbortSignal.timeout(2500) })
  await response.body.cancel()
  await cancelled
  assert.equal(signal.aborted, true)
})

test('Custom access checks and server keys work with pre-read Firebase request bytes', async t => {
  const getKey = t.mock.fn(async () => marker)
  const handler = createChatAPI({
    getKey, allowRequest: async req => req.headers['x-test-access'] === 'yes',
  })
  const { api, upstream } = await fixture(t, false, async (req, res, next) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    req.rawBody = Buffer.concat(chunks)
    return handler(req, res, next)
  })
  assert.equal((await api('/api/chat', { question })).status, 403)
  assert.equal(getKey.mock.callCount(), 0)
  const headers = { 'x-test-access': 'yes' }
  assert.equal((await api('/api/chat', { question: 'x'.repeat(65537) }, headers)).status, 413)
  upstream.mock.mockImplementation(async () => Response.json({
    status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '확인했어요.' }] }],
  }))
  assert.equal((await api('/api/chat', { question }, headers)).answer, '확인했어요.')
  assert.equal(upstream.mock.calls[0].arguments[1].headers.Authorization, 'Bearer ' + marker)
})

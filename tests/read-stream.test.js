import test from 'node:test'
import assert from 'node:assert/strict'
import { ChatResponseError, readChatResponse } from '../src/read-stream.js'

const headers = { 'Content-Type': 'application/x-ndjson; charset=utf-8' }
const encode = text => new TextEncoder().encode(text)
const stream = text => new Response(text, { headers })

test('shows a complete preview before the next chunk, but resolves only on done', async () => {
  let writer
  const body = new ReadableStream({ start(controller) { writer = controller } })
  const { promise: preview, resolve: mark } = Promise.withResolvers()
  const updates = []
  const result = readChatResponse(new Response(body, { headers }), {
    onText(text) { updates.push(text); mark() },
  })
  writer.enqueue(encode('{"delta":"오늘은 "}\n{"delta":"'))
  await preview
  assert.deepEqual(updates, ['오늘은 '])
  writer.enqueue(encode('어땠나요?"}\n{"done":true}\n'))
  assert.equal(await result, '오늘은 어땠나요?')
  assert.deepEqual(updates, ['오늘은 ', '오늘은 어땠나요?'])
  assert.equal(body.locked, false)
})

test('handles split UTF-8, Korean and emoji, escaped newlines, CRLF and a final line without LF', async () => {
  const body = new ReadableStream({
    start(controller) {
      for (const byte of encode('{"delta":"첫째 🌙\\n"}\r\n\r\n{"delta":"둘째"}\n{"done":true}')) {
        controller.enqueue(Uint8Array.of(byte))
      }
      controller.close()
    },
  })
  assert.equal(await readChatResponse(new Response(body, { headers })), '첫째 🌙\n둘째')
})

test('supports a complete JSON reply and surfaces an early public JSON error', async () => {
  assert.equal(await readChatResponse(Response.json({ answer: ' 확인했어요. ' })), '확인했어요.')
  await assert.rejects(readChatResponse(Response.json({ error: '잠시 후 다시 시도해 주세요.' }, { status: 503 })),
    { message: '잠시 후 다시 시도해 주세요.' })
  await assert.rejects(readChatResponse(new Response('private gateway text', { status: 502 })), ChatResponseError)
  await assert.rejects(readChatResponse(Response.json({ answer: ' ' })), ChatResponseError)
})

test('partial, empty, malformed and failed responses never resolve to an answer', async () => {
  for (const text of [
    '{"delta":"미완성"}\n',
    '{"done":true}\n',
    '{"delta":"미완성"}\n{"error":"중단됐어요."}\n{"done":true}\n',
    '{"delta":"미완성"}\n{"unexpected":true}\n{"done":true}\n',
    '{"delta":"미완성"}\nnot json\n{"done":true}\n',
  ]) await assert.rejects(readChatResponse(stream(text)))
  await assert.rejects(readChatResponse(stream('{"error":"연결을 확인하세요."}\n')), { message: '연결을 확인하세요.' })
})

test('aborting while waiting for another chunk cancels the body and discards the preview', async () => {
  const controller = new AbortController()
  const { promise: preview, resolve: mark } = Promise.withResolvers()
  let cancelled = false
  const body = new ReadableStream({
    start(writer) { writer.enqueue(encode('{"delta":"일부"}\n')) },
    cancel() { cancelled = true },
  })
  const result = readChatResponse(new Response(body, { headers }), { signal: controller.signal, onText: mark })
  assert.equal(await preview, '일부')
  controller.abort()
  await assert.rejects(result, { name: 'AbortError' })
  assert.equal(cancelled, true)
  assert.equal(body.locked, false)
})

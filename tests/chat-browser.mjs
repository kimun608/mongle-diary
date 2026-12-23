// Use the standalone build on a private origin. No app server, accounts or keys.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { chromium } from 'playwright'

const html = readFileSync(process.argv.includes('--stdin') ? 0 : 'dist/index.html')
const calls = []
let restricted = false
const jsonLine = data => JSON.stringify(data) + '\n'
const server = createServer(async (req, res) => {
  const json = data => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(data))
  }
  if (req.url === '/api/session') return json({ clientId: '', user: null, version: 0 })
  if (req.url === '/api/status') return json({ available: !restricted, restricted, model: 'test-model' })
  if (req.url === '/api/chat' && req.method === 'POST') {
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) body += chunk
    calls.push({ res, accept: req.headers.accept, body: JSON.parse(body) })
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' })
    // The test releases subsequent chunks only after the first is visible.
    res.write(jsonLine({ delta: '응답 ' + calls.length + '번' }))
    return
  }
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    return res.end(html)
  }
  res.writeHead(404).end()
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
const errors = []
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--disable-background-networking'] })
  const ctx = await browser.newContext({
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, serviceWorkers: 'block',
  })
  await ctx.route(url => url.origin !== origin, route => route.abort())
  const page = await ctx.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror', error => errors.push(error))
  const tap = name => page.getByRole('button', { name, exact: true }).first().click()
  const preview = page.locator('.bubble.assistant.streaming')
  const complete = page.locator('.bubble.assistant:not(.streaming)')
  const field = page.getByRole('textbox', { name: '몽글이에게 질문' })
  const log = page.getByRole('log')
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  // Emulate an on-screen keyboard shrinking and panning the visual viewport
  // without changing window.innerHeight, as on phones.
  const keyboard = async (height, offsetTop) => {
    await page.evaluate(({ height, offsetTop }) => {
      const viewport = window.visualViewport
      Object.defineProperties(viewport, {
        height: { value: height, configurable: true },
        offsetTop: { value: offsetTop, configurable: true },
      })
      viewport.dispatchEvent(new Event('resize'))
      viewport.dispatchEvent(new Event('scroll'))
    }, { height, offsetTop })
    await frame()
  }
  const checkPosition = async () => {
    const result = await page.locator('dialog.chat').evaluate(dialog => {
      const rect = selector => dialog.querySelector(selector).getBoundingClientRect()
      const { offsetTop, height } = window.visualViewport
      return {
        top: Math.round(rect('.modal-top').top - offsetTop),
        bottom: Math.round(offsetTop + height - rect('.ask').bottom),
        logHeight: rect('.chat-scroll').height,
        overflow: dialog.scrollWidth - dialog.clientWidth,
        scroll: [window.scrollY, dialog.scrollTop, dialog.querySelector('.modal-body').scrollTop],
      }
    })
    assert.equal(result.top, 0)
    assert.ok(result.bottom >= 0, 'composer must stay above the keyboard')
    assert.ok(result.logHeight > 30, 'messages must remain visible')
    assert.equal(result.overflow, 0)
    assert.deepEqual(result.scroll, [0, 0, 0])
    return result.bottom
  }
  const cancel = async (call, button) => {
    const disconnected = once(call.res, 'close', { signal: AbortSignal.timeout(6000) })
    await tap(button)
    await disconnected
    assert.equal(call.res.writableEnded, false)
    await preview.waitFor({ state: 'detached' })
  }
  await page.goto(origin)
  await tap('몽글이 톡')
  await page.locator('.chat-status').filter({ hasText: 'test-model' }).waitFor()
  await checkPosition()
  const suggestions = page.getByRole('group', { name: '추천 질문' })
  assert.ok(await suggestions.evaluate(el => el.scrollWidth > el.clientWidth && el.scrollHeight === el.clientHeight))
  await tap('잠은 충분했어?')
  await preview.filter({ hasText: '응답 1번' }).waitFor()
  const [first] = calls
  assert.equal(first.accept, 'application/x-ndjson')
  assert.deepEqual(first.body.history, [])
  first.res.write(jsonLine({ delta: ' 작성 중' }))
  await preview.filter({ hasText: '응답 1번 작성 중' }).waitFor()
  await cancel(first, '답변 중지')
  assert.equal(await complete.count(), 0)
  assert.equal(await page.getByText('응답 1번 작성 중').count(), 0)

  await tap('다시 시도')
  await preview.filter({ hasText: '응답 2번' }).waitFor()
  const retry = calls[1]
  assert.deepEqual(retry.body, first.body)
  retry.res.write(jsonLine({ delta: ' 완료' }))
  await preview.filter({ hasText: '응답 2번 완료' }).waitFor()
  retry.res.end(jsonLine({ done: true }))
  await complete.filter({ hasText: '응답 2번 완료' }).waitFor()
  assert.equal(await page.locator('.bubble.user').count(), 1)

  await tap('최근 7일 수면 비교')
  await preview.filter({ hasText: '응답 3번' }).waitFor()
  assert.deepEqual(calls[2].body.history, [
    { role: 'user', content: '잠은 충분했어?' },
    { role: 'assistant', content: '응답 2번 완료' },
  ])
  await cancel(calls[2], '닫기')
  await tap('몽글이 톡')
  await complete.filter({ hasText: '응답 2번 완료' }).waitFor()
  assert.equal(await page.locator('.bubble.user').count(), 1)
  assert.equal(calls.length, 3)

  await page.locator('.chat-status').filter({ hasText: 'test-model' }).waitFor()
  await field.tap()
  await keyboard(414, 118)
  const anchor = await checkPosition()
  await field.fill('잘 자고 있는지 궁금해요')
  await page.getByRole('button', { name: '질문 보내기' }).tap()
  await preview.filter({ hasText: '응답 4번' }).waitFor()
  assert.ok(await field.evaluate(el => el === document.activeElement))
  const long = calls[3].res
  long.write(jsonLine({ delta: '\n하루의 수면 기록을 확인해 보세요.'.repeat(25) }))
  await preview.filter({ hasText: '하루의 수면' }).waitFor()
  await frame()
  assert.equal(await checkPosition(), anchor)
  assert.ok(await log.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollHeight - el.scrollTop - el.clientHeight < 2))
  // A parent reading an earlier message should not get pulled to the end.
  await log.evaluate(el => { el.scrollTop = 0 })
  await frame()
  long.write(jsonLine({ delta: '추가 문장' }))
  await preview.filter({ hasText: '추가 문장' }).waitFor()
  assert.equal(await log.evaluate(el => el.scrollTop), 0)
  long.end(jsonLine({ done: true }))
  await complete.filter({ hasText: '추가 문장' }).waitFor()
  assert.equal(await log.evaluate(el => el.scrollTop), 0)
  assert.equal(await checkPosition(), anchor)
  for (const [height, top] of [[320, 78], [230, 42], [464, 0], [844, 0]]) {
    await keyboard(height, top)
    await checkPosition()
  }
  // Stub both browser names before touching the mic. No real audio or network
  // recognition is used by this test.
  await page.evaluate(() => {
    class Speech {
      start() { window.speech = this }
      say(...parts) { this.onresult({ results: parts.map(transcript => [{ transcript }]) }) }
      stop() { this.onend() }
      abort() { this.aborted = true; this.onend() }
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Speech, configurable: true })
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined, configurable: true })
  })
  const mic = page.getByRole('button', { name: '말로 질문하기', exact: true })
  const stopMic = page.getByRole('button', { name: '음성 입력 중지', exact: true })
  const send = page.getByRole('button', { name: '질문 보내기', exact: true })
  await keyboard(414, 100)
  await field.fill('오늘')
  await mic.tap()
  assert.equal(await stopMic.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await page.evaluate(() => [speech.lang, speech.continuous, speech.interimResults]), ['ko-KR', true, true])
  await page.evaluate(() => speech.say('낮'))
  await frame()
  assert.equal(await field.inputValue(), '오늘 낮')
  await page.evaluate(() => speech.say('낮잠은', '충분했어'))
  await frame()
  assert.equal(await field.inputValue(), '오늘 낮잠은 충분했어')
  assert.ok(await send.isDisabled())
  await checkPosition()
  await stopMic.tap()
  assert.ok(await field.isEditable())
  assert.equal(calls.length, 4)
  await field.fill('오늘 낮잠은 충분했나요?')
  await send.tap()
  await preview.filter({ hasText: '응답 5번' }).waitFor()
  assert.equal(calls[4].body.question, '오늘 낮잠은 충분했나요?')
  calls[4].res.end(jsonLine({ done: true }))
  await complete.filter({ hasText: '응답 5번' }).waitFor()

  await mic.tap()
  await page.evaluate(() => speech.say('가'.repeat(1201)))
  await frame()
  assert.equal((await field.inputValue()).length, 1200)
  assert.ok(await field.isEditable())
  await field.fill('이 문장은 유지해 줘')
  await mic.tap()
  await page.evaluate(() => speech.onerror({ error: 'not-allowed' }))
  await page.locator('.mic-notice').filter({ hasText: '마이크 권한' }).waitFor()
  assert.equal(await field.inputValue(), '이 문장은 유지해 줘')
  assert.ok(await field.isEditable())
  await mic.tap()
  await stopMic.waitFor()
  await tap('닫기')
  assert.ok(await page.evaluate(() => speech.aborted))
  await page.evaluate(() => {
    speech.say('종료된 세션의 늦은 응답')
    Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true })
  })
  restricted = true
  await tap('몽글이 톡')
  assert.equal(await field.inputValue(), '')
  await mic.tap()
  await page.locator('.mic-notice').filter({ hasText: '지원하지 않아요' }).waitFor()
  await field.fill('직접 입력')
  assert.equal(await field.inputValue(), '직접 입력')
  assert.equal(calls.length, 5)
  await page.getByRole('button', { name: /가족 연결 안내/ }).click()
  assert.match(await page.locator('.connect-panel').innerText(), /홈 오른쪽 위의 가족 메뉴에서 초대를 수락.*합쳐서 하루 30회.*한국 시간\(KST\) 자정/)
  await keyboard(320, 30)
  await checkPosition()
  assert.deepEqual(errors, [])
  console.log('Passed streaming, Stop, retry, history, mobile layout, Korean dictation, permission fallback and cleanup')
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}

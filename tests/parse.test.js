import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDiary } from '../src/parse.js'

test('a spoken range and a milestone become separate editable suggestions', () => {
  assert.deepEqual(parseDiary('오후 두 시부터 네 시까지 낮잠 잤고, 오늘 처음 뒤집었어', '19:12'), [
    { type: 'sleep', text: '오후 두 시부터 네 시까지 낮잠 잤고', time: '14:00', minutes: 120, ml: 0, nap: true, dateOffset: 0 },
    { type: 'play', text: '오늘 처음 뒤집었어', time: '19:12', minutes: 0, ml: 0, nap: false, dateOffset: 0 },
  ])
})

test('the suggested diary examples also work without punctuation', () => {
  const [nap, action] = parseDiary('오후 2시부터 4시까지 낮잠을 잤고 처음으로 혼자 뒤집었어')
  assert.equal(nap.time, '14:00')
  assert.equal(nap.minutes, 120)
  assert.equal(nap.nap, true)
  assert.equal(action.type, 'play')
  assert.equal(action.text, '처음으로 혼자 뒤집었어')
  const records = parseDiary('오전에 낮잠을 40분 자고 분유 160ml 먹었어')
  assert.deepEqual(records.map(r => [r.type, r.minutes, r.ml]), [['sleep', 40, 0], ['feed', 0, 160]])
})

test('waking and restless sleep preserve the observation without guessing time asleep', () => {
  for (const text of ['새벽에 두 번 깼어', '낮잠을 자주 깨고 뒤척였어', '두 시간마다 잠을 깼어요', '새벽 2시부터 4시까지 깨어 있었어', '밤 9시에 잠들어서 새벽 2시에 한 번 깨고 아침 7시에 일어났어']) {
    const records = parseDiary(text)
    assert.equal(records.length, 1, text)
    assert.equal(records[0].text, text)
    assert.equal(records[0].type, 'sleep')
    assert.equal(records[0].minutes, 0)
  }
  const records = parseDiary('밤에 10시간 잤는데 세 번 깼어')
  assert.equal(records.length, 1)
  assert.equal(records[0].minutes, 600)
})

test('a second event keeps its own time and amount', () => {
  const records = parseDiary('9시부터 10시까지 자고 11시에 분유 160 먹었어요')
  assert.deepEqual(records.map(r => [r.type, r.time, r.minutes, r.ml]), [
    ['sleep', '09:00', 60, 0], ['feed', '11:00', 0, 160],
  ])
})

test('spoken transitions separate events while leftovers stay with their feed', () => {
  const items = parseDiary('기저귀를 갈아 주고 분유 120 먹은 뒤 한 시간 낮잠을 잤어')
  assert.deepEqual(items.map(r => [r.type, r.minutes, r.ml]), [
    ['diaper', 0, 0], ['feed', 0, 120], ['sleep', 60, 0],
  ])
  const feed = parseDiary('분유 180ml 먹었는데 20ml 남겼어')
  assert.equal(feed.length, 1)
  assert.equal(feed[0].ml, 0)
})

test('a delay, a wish to sleep or a short walk does not imply a nap', () => {
  assert.equal(parseDiary('잠깐 산책 나갔다 왔어요')[0].type, 'play')
  assert.equal(parseDiary('오 분 동안 잤어요')[0].minutes, 5)
  for (const input of ['오분도 못 잤어요', '자고 싶어 했지만 한 시간 넘게 못 잤어요', '두 시간 있다가 잤어', '이 시간에 잠들었어', '30분 넘게 잠투정하다가 잠들었어']) {
    const items = parseDiary(input)
    assert.equal(items.length, 1, input)
    assert.equal(items[0].minutes, 0, input)
  }
})

test('an overnight sleep belongs to the wake-up day', () => {
  const records = parseDiary('어젯밤 9시부터 아침 7시까지 잤고 분유 180ml를 먹었어요. 낮잠 한 시간 반 자고 기저귀도 갈았어')
  assert.deepEqual(records.map(r => r.type), ['sleep', 'feed', 'sleep', 'diaper'])
  assert.equal(records[0].time, '21:00')
  assert.equal(records[0].dateOffset, 0)
  assert.equal(records[0].minutes, 600)
  assert.equal(records[1].ml, 180)
  assert.equal(records[2].minutes, 90)
  assert.equal(records[2].nap, true)
  assert.equal(parseDiary('어제 오전 10시부터 11시까지 낮잠을 잤어요')[0].dateOffset, -1)
})

test('common spoken and numeric durations, including spacing variants', () => {
  const records = parseDiary('오늘 2시간 30분 낮잠 자고 옹알이를 했어')
  assert.deepEqual(records.map(r => [r.type, r.minutes]), [['sleep', 150], ['play', 0]])
  for (const text of ['낮잠 한시간 반', '한 시간 삼십 분 잤어요', '낮잠 90 분', '1.5시간 잤어', '낮잠 1시간 30분', '90분 동안 잤어요']) {
    assert.equal(parseDiary(text)[0].minutes, 90, text)
  }
})

test('Korean clock periods, minute offsets, midnight, noon and 24-hour inputs', () => {
  const cases = [
    ['밤 열한 시 반부터 새벽 한 시 반까지 잤어', '23:30', 120],
    ['오전 11시부터 오후 1시까지 낮잠 잤어', '11:00', 120],
    ['저녁 아홉 시 반부터 오전 여섯 시 십 분까지 잤어', '21:30', 520],
    ['밤 열한시부터 새벽 두시까지 자고 일어났어', '23:00', 180],
    ['밤 9시에 자고 아침 7시에 깼어', '21:00', 600],
    ['밤 9시에 자서 아침 7시에 일어났어', '21:00', 600],
    ['밤에 9시부터 10시까지 잤어', '21:00', 60],
    ['오후에 2시부터 4시까지 잤어', '14:00', 120],
    ['낮잠 13:20~14:05', '13:20', 45],
    ['오전 11시 45분부터 1시까지 잤어요', '11:45', 75],
    ['밤 12시부터 아침 7시까지 잤어요', '00:00', 420],
    ['낮 12시부터 오후 1시 5분까지 낮잠을 잤어', '12:00', 65],
    ['오후 2시 30분에 잠들었어요', '14:30', 0],
    ['오후 3시에, 한 시간 낮잠 잤어', '15:00', 60],
  ]
  for (const [input, time, minutes] of cases) {
    const [record] = parseDiary(input)
    assert.equal(record.time, time, input)
    assert.equal(record.minutes, minutes, input)
  }
})

test('failed attempts and preparation time are not positive amounts', () => {
  for (const text of ['두 시간 동안 잠을 못 잤어요', '낮잠 한 시간도 안 잤어', '분유 120ml를 안 먹었어', '분유 100ml를 안 마셨어', '대변을 못 봤어요', '기저귀를 안 갈았어', '잠드는 데 30분 걸렸어']) {
    const [result] = parseDiary(text)
    assert.equal(result.type, 'note', text)
    assert.equal(result.minutes, 0, text)
    assert.equal(result.ml, 0, text)
  }
  assert.equal(parseDiary('한 시간 뒤에 잠들었어요')[0].minutes, 0)
  assert.equal(parseDiary('한 시간 놀다가 잠들었어')[0].minutes, 0)
  assert.equal(parseDiary('분유 160ml 중 조금 남겼어요')[0].ml, 0)
})

test('volume units and spoken quantities', () => {
  for (const amount of ['180 ML', '180미리', '백팔십 밀리리터', '180cc', '180㎖']) {
    const [record] = parseDiary('아침 8시에 분유 ' + amount + ' 먹었어')
    assert.equal(record.type, 'feed', amount)
    assert.equal(record.ml, 180, amount)
    assert.equal(record.time, '08:00')
  }
  const [feed, sleep, activity] = parseDiary('분유 150 마시고 30분 낮잠 잤어요 그리고 딸랑이를 흔들었어요')
  assert.equal(feed.ml, 150)
  assert.equal(sleep.minutes, 30)
  assert.equal(activity.type, 'play')
})

test('unknown input is retained without guessed measurements', () => {
  assert.deepEqual(parseDiary('   '), [])
  assert.deepEqual(parseDiary('오늘은 할머니 댁에 갔어.'), [
    { type: 'note', time: '12:00', text: '오늘은 할머니 댁에 갔어', minutes: 0, ml: 0, nap: false, dateOffset: 0 },
  ])
})

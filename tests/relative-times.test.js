import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDiary } from '../src/parse.js'

test('Korean relative times use the supplied recording clock and preserve the original text', () => {
  for (const [text, type, time, ml] of [
    ['10분 전에 분유 120밀리 먹었어', 'feed', '13:54', 120],
    ['한 시간 반 전 기저귀 갈았어', 'diaper', '12:34', 0],
    ['두시간십오분전에소변봤어요', 'diaper', '11:49', 0],
    ['십 분 전 분유 먹었어', 'feed', '13:54', 0],
    ['방금 분유 90 먹었어', 'feed', '14:04', 90],
    ['방금 전 산책 다녀왔어요', 'play', '14:04', 0],
  ]) {
    const [item] = parseDiary(text, '14:04')
    assert.deepEqual([item.type,item.time,item.ml,item.dateOffset,item.text], [type,time,ml,0,text])
  }
})

test('midnight offsets apply to each event independently, with sleep assigned to the wake day', () => {
  const items = parseDiary('10분 전에 분유 120 밀리 먹고 방금 기저귀 갈았어', '00:05')
  assert.deepEqual(items.map(e=>[e.type,e.time,e.dateOffset]), [['feed','23:55',-1],['diaper','00:05',0]])
  const [nap] = parseDiary('한 시간 전부터 40분 낮잠 잤어', '00:30')
  assert.deepEqual([nap.time,nap.minutes,nap.dateOffset],['23:30',40,0])
  const [diaper] = parseDiary('10분 전 기저귀', '00:10')
  assert.deepEqual([diaper.time,diaper.dateOffset],['00:00',0])
})

test('relative sleep onset is not a duration, and explicit clocks take precedence', () => {
  const [sleep] = parseDiary('30분 전에 잠들었어', '00:15')
  assert.deepEqual([sleep.time,sleep.minutes,sleep.dateOffset],['23:45',0,-1])
  const [explicit] = parseDiary('10분 전에 오후 세 시에 분유 120밀리 먹었어','00:02')
  assert.deepEqual([explicit.time,explicit.ml,explicit.dateOffset],['15:00',120,0])
  const [, next] = parseDiary('분유 먹고 10분 전에, 기저귀 갈았어','16:12')
  assert.equal(next.time,'16:02')
})

test('uncertain intervals, delays and measurements do not become guessed times or amounts', () => {
  for (const text of ['10~20분 전 기저귀 갈았어','10분에서 20분 전에 분유 먹었어','한두 시간 전 기저귀',
    '30분 후에 잠들었어','30분마다 깼어','분유 120분 간격','25시간 전 분유 먹었어']) {
    const [e] = parseDiary(text,'14:05')
    assert.deepEqual([e.time,e.ml,e.minutes,e.dateOffset],['14:05',0,0,0],text)
  }
})

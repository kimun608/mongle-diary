import test from 'node:test'
import assert from 'node:assert/strict'
import {inferFeedKind,parseDiary,parseFragment} from '../src/parse.js'

test('spaced, full-width and phonetic dictation retains its original text', () => {
  for (const input of [
    '오 후 세 시 삼 십 분 에 분 유 백 이 십 씨 씨 먹 였 어 요',
    '오후 세 씨 반에 분유 백 20 엠 엘 먹였어요',
    '오후 세 시 반에 분유 １２０ｍℓ 먹었어',
    '오후 ３：３０ 분유 120 씨 시 먹었다',
  ]) {
    const records = parseDiary(input)
    assert.equal(records.length, 1, input)
    const [e] = records
    assert.deepEqual([e.text,e.type,e.time,e.ml], [input,'feed','15:30',120], input)
  }
})

test('formula shortcuts recognise common Korean amounts only in context', () => {
  for (const input of ['분유 백 이십 먹였어요','분유 백이십','분유를 120 정도 먹었어','분유 120']) {
    assert.equal(parseDiary(input)[0].ml, 120, input)
  }
  for (const input of ['이유식 120','분유 120그램','분유 120일','분유 120분 간격','분유 한 번','분유 120.5mL','분유 120 밀리그램']) {
    assert.equal(parseDiary(input)[0].ml, 0, input)
  }
})

test('no guessed quantity for ranges, leftovers, preparation and negation', () => {
  for (const input of [
    '분유 120에서 150미리 먹었어','분유 120~150ml','분유 120미리 타서 80 먹였어',
    '분유 120ml 중 20mL 남음','분유 120 밀리 아니고 90 밀리','분유 180ml 중 150ml 먹었어',
  ]) assert.equal(parseDiary(input)[0].ml, 0, input)
  for (const input of ['분유 120미리 안 줬어요','분유 백 이십 밀리 먹이지 않았어요','분유 120 미리 타놨어','분유 120ml 준비해 뒀어','분유 120ml 먹일까']) {
    const [e] = parseDiary(input)
    assert.deepEqual([e.type,e.ml], ['note',0], input)
  }
})

test('runs of events with no punctuation, including missing spaces', () => {
  const rows = input => parseDiary(input).map(e=>[e.type,e.time,e.ml,e.minutes])
  assert.deepEqual(rows('오전 9시분유120미리먹고10시기저귀갈고11시낮잠30분'), [
    ['feed','09:00',120,0],['diaper','10:00',0,0],['sleep','11:00',0,30],
  ])
  assert.deepEqual(rows('오전 9시 분유 120미리 오후 1시 분유 160미리'), [
    ['feed','09:00',120,0],['feed','13:00',160,0],
  ])
  assert.deepEqual(rows('9시 분유 120 10시 기저귀'), [
    ['feed','09:00',120,0],['diaper','10:00',0,0],
  ])
  assert.deepEqual(rows('8시 분유 120 미리 먹고 9시 15분 기저귀 바꿈'), [
    ['feed','08:00',120,0],['diaper','09:15',0,0],
  ])
  assert.deepEqual(rows('분유 120미리 먹이고기저귀 갈아줬어'), [
    ['feed','12:00',120,0],['diaper','12:00',0,0],
  ])
  assert.deepEqual(rows('오후 두시 낮잠 한 시간 반 기저귀 갈았어'), [
    ['sleep','14:00',0,90],['diaper','12:00',0,0],
  ])
})

test('spoken feeds carry the named type, never an invented milk type or serving', () => {
  for (const [text,kind,ml=0] of [
    ['방금 분유를 먹였어','분유'],
    ['분 유 백 이십 다 먹음','분유',120],
    ['엄마가 15분 직수했어요','모유'],
    ['유축한 모유 70미리 먹였어','모유',70],
    ['젖 물렸어','모유'],
    ['이유식 80그램 먹었어','이유식'],
    ['저녁밥 다 먹음','식사'],
    ['떡뻥 한 개 먹었어요','간식'],
    ['맘마 다 먹음',undefined],
    ['젖병으로 80밀리 마셨어',undefined,80],
    ['수유 끝',undefined],
  ]) {
    const [e] = parseDiary(text)
    assert.equal(inferFeedKind(text),kind,text)
    assert.deepEqual([e.type,e.feedKind,e.ml,e.text],['feed',kind,ml,text],text)
  }
})

test('casual speech about falling asleep works without naming a nap or guessing its length', () => {
  for (const text of ['지금 아기 잔다', '아이가 자요', '한숨 잤어', '잠듦', '쿨쿨', '지금 자는 중', '다시 잠에 들었네요']) {
    const [e] = parseDiary(text,'15:10')
    assert.deepEqual([e.type,e.time,e.minutes],['sleep','15:10',0],text)
  }
  const [rest] = parseDiary('한 시간 반 동안 눈 붙였어')
  assert.deepEqual([rest.type,rest.minutes],['sleep',90])
  assert.equal(parseDiary('혼자서 걷기 시작했어요')[0].type,'play')
})

test('several activities in conversational order become separate typed records', () => {
  const rows = text=>parseDiary(text,'16:14').map(e=>[e.type,e.feedKind,e.time,e.ml,e.minutes])
  assert.deepEqual(rows('오후 1시 분유 120미리 먹였다 오후 2시부터 3시까지 쿨쿨 잤고 응아하고 기저귀를 갈아줬어 그리고 그림책을 읽었어'),[
    ['feed','분유','13:00',120,0],
    ['sleep',undefined,'14:00',0,60],
    ['diaper',undefined,'16:14',0,0],
    ['play',undefined,'16:14',0,0],
  ])
  assert.deepEqual(rows('모유 수유 후 20분 자고 일어났어'),[
    ['feed','모유','16:14',0,0],['sleep',undefined,'16:14',0,20],
  ])
  assert.deepEqual(rows('분유120먹고한시간잤어'),[
    ['feed','분유','16:14',120,0],['sleep',undefined,'16:14',0,60],
  ])
  assert.deepEqual(rows('분유, 120밀리 먹었어'),[['feed','분유','16:14',120,0]])
  assert.deepEqual(rows('낮잠, 30분 잤어'),[['sleep',undefined,'16:14',0,30]])
})

test('a model category cannot override failed attempts, intentions or preparations', () => {
  for (const [type,text] of [
    ['feed','120밀리를 먹이지 못했어.'],['feed','분유 120미리 타놨어'],['feed','저녁에 분유를 먹일 예정이야'],
    ['feed','분유 줄까?'],['feed','유축했어요'],['feed','해열제를 5mL 먹였어'],
    ['sleep','한 시간 동안 잠들지 못했어'],['sleep','아직 안 잔다'],['sleep','낮잠 재우려고 해'],
    ['diaper','기저귀를 갈아야 해'],['play','오늘은 산책할 예정이야'],
  ]) {
    for (const e of [parseDiary(text)[0],parseFragment(text,'17:12',type)]) {
      assert.deepEqual([e.type,e.feedKind,e.ml,e.minutes],['note',undefined,0,0],text)
    }
  }
})

test('model fragments keep exact source text and use locally grounded amounts and clocks', () => {
  for (const text of ['분유 120.', '분유 120,', '분유 백 이십。']) {
    const e = parseFragment(text,'10:12','feed')
    assert.deepEqual([e.text,e.type,e.feedKind,e.ml],[text,'feed','분유',120])
  }
  const rest = parseFragment('오후 3시부터 4시 반까지 드르렁.','08:00','sleep')
  assert.deepEqual([rest.type,rest.time,rest.minutes],['sleep','15:00',90])
  const awake = parseFragment('새벽 한 시부터 세 시까지 깨어 있었어요','08:00','sleep')
  assert.equal(awake.minutes,0)
  assert.equal(parseFragment('분유 180밀리 타서 90밀리 마셨어.','08:00','feed').ml,0)
  assert.equal(parseFragment('분유 180밀리','08:00','note').type,'note')
})

test('context around a new action does not inflate sleep or feeding totals', () => {
  const logs = parseDiary('한 시간 반 동안 눈 붙였어. 일어나서 기저귀도 갈았어.')
  assert.deepEqual(logs.map(e=>[e.type,e.minutes]),[['sleep',90],['diaper',0]])
  for (const text of ['분유를 타 놨는데 안 먹었어.', '엄마 밥 먹었어', '아빠는 저녁 식사했어']) {
    assert.deepEqual(parseDiary(text).map(e=>e.type),['note'])
    assert.equal(parseFragment(text,'09:00','feed').type,'note')
  }
  assert.equal(parseDiary('엄마가 밥을 먹였어')[0].feedKind,'식사')
  for (const text of ['한두 시간 잤어','10~20분 정도 잤어요','30분에서 40분 잤어']) {
    assert.equal(parseDiary(text)[0].minutes,0,text)
  }
})

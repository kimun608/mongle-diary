import test from 'node:test'
import assert from 'node:assert/strict'
import {classificationText,classifiedRecords,convertNote,toDrafts} from '../src/classification.js'
import {parseDiary} from '../src/parse.js'
import {totals} from '../src/journal.js'
import {runningSleep} from '../src/quick.js'

test('classification keeps source text, local amounts, times, and daily totals',()=>{
  const words='하윤이 오후 두 시에 분유 백이십 밀리 먹고, 한 시간 반 동안 눈 붙였어. 일어나서 기저귀도 갈았어.'
  const safe=classificationText(words,'하윤')
  assert.equal(safe.includes('하윤'),false)
  const records=classifiedRecords(words,safe,[
    {kind:'분유',text:'아기이 오후 두 시에 분유 백이십밀리 먹고'},
    {kind:'낮잠',text:'한 시간 반 동안 눈 붙였어'},
    {kind:'기저귀',text:'일어나서 기저귀도 갈았어'}
  ],'16:30')
  const entries=toDrafts(records,'2026-07-11')
  assert.deepEqual(entries.map(({type})=>type),['feed','sleep','diaper'])
  assert.equal(entries[0].feedKind,'분유')
  assert.equal(entries[0].time,'14:00')
  assert.equal(entries[0].ml,120)
  assert.ok(entries[0].text.startsWith('하윤이'))
  assert.equal(entries[1].minutes,90)
  const stats=totals(entries)
  assert.equal(stats.minutes,90)
  assert.equal(stats.feed,1)
  assert.equal(stats.diaper,1)
  assert.equal(new Set(entries.map(r=>r.id)).size,3)
})

test('a kind label never authorizes an invented measurement, missing text, or a count for a refused feed',()=>{
  const words='분유 120ml 안 먹었어'
  const [row]=classifiedRecords(words,words,[{kind:'분유',text:words}],'10:00')
  assert.equal(row.type,'note')
  assert.equal(row.ml,0)
  for(const proposal of ['분유 150ml 안 먹었어','분유 120ml','분유 120ml 먹었어']){
    assert.throws(()=>classifiedRecords(words,words,[{kind:'분유',text:proposal}],'10:00'))
  }
  assert.equal(classificationText('연락처 010-1234-5678','하윤'),null)
  const [milk]=classifiedRecords('냠냠 완료','냠냠 완료',[{kind:'식사',text:'냠냠 완료',ml:120}],'11:00')
  assert.equal(milk.type,'feed')
  assert.equal(milk.feedKind,'식사')
  assert.equal(milk.ml,0)
})

test('spoken sleep onset offers a wake button, a completed nap does not',()=>{
  const day='2026-12-01'
  for(const words of ['방금 잠들었어','지금 자고 있어','지금 막 잠이 들었어']){
    const rows=toDrafts(parseDiary(words,'13:30'),day)
    assert.equal(runningSleep(rows,day,day,'14:00')?.time,'13:30',words)
  }
  for(const words of ['한 시간 잤어','낮잠 자고 일어났어','잠 못 잤어요']){
    assert.equal(runningSleep(toDrafts(parseDiary(words,'13:30'),day),day,day,'14:00'),null,words)
  }
})

test('converting a saved note keeps its stored day, ID and relative clock, while new events receive independent IDs',()=>{
  const note={id:'memo',day:'2026-07-10',time:'23:53',text:'10분 전에 분유 백 밀리 먹었어. 오후 세 시에 낮잠 잤어.'}
  const rows=convertNote(note,parseDiary(note.text,note.time))
  assert.equal(rows[0].id,note.id)
  assert.notEqual(rows[0].id,rows[1].id)
  assert.equal(rows[0].day,note.day)
  assert.equal(rows[0].time,note.time)
  assert.equal(rows[1].time,'15:00')
})

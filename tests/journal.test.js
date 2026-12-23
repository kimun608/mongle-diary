import test from 'node:test'
import assert from 'node:assert/strict'
import {age,rangeOf,totals,feedback,starter,recordsFor,localAnswer,clearExamples,getStage,shift} from '../src/journal.js'
import {parseDiary} from '../src/parse.js'
test('month boundaries, leap day and end of month',()=>{
  assert.deepEqual(age('2024-02-29','2025-02-28'),{months:12,days:0})
  assert.deepEqual(age('2025-01-31','2025-03-01'),{months:1,days:1})
  assert.deepEqual(age('2026-01-14','2026-02-13'),{months:0,days:30})
  assert.equal(shift('2025-03-01',-1),'2025-02-28')
  assert.deepEqual([0,3,4,11,12,35,36].map(rangeOf),[[14,17],[14,17],[12,16],[12,16],[11,14],[11,14],[10,13]])
  assert.equal(getStage(23).months,18)
})
test('adjacent dates are checked together for overlapping sleep without double-counting',()=>{
  const entries=[
    {type:'sleep',day:'2026-03-01',time:'21:00',minutes:120,text:'잠'},
    {type:'sleep',day:'2026-03-02',time:'22:00',minutes:480,text:'밤잠'}
  ]
  for (const day of ['2026-03-01','2026-03-02']) {
    const list=recordsFor(entries,day)
    assert.equal(list.length,1)
    assert.equal(totals(list).overlap,true)
    assert.match(feedback(list,9)[0][1],/겹쳐/)
  }
  entries[0].minutes=60
  for (const day of ['2026-03-01','2026-03-02'])assert.equal(totals(recordsFor(entries,day)).overlap,false)
})
test('midnight, birthdays and late-month age match actual calendar intervals',()=>{
  assert.deepEqual(age('2024-01-31','2024-02-29'),{months:1,days:0})
  assert.deepEqual(age('2026-06-06','2026-06-06'),{months:0,days:0})
  const past=parseDiary('어젯밤 10시부터 자정까지 잤어요')[0]
  assert.equal(past.minutes,120)
  assert.equal(past.dateOffset,0)
  assert.equal(totals(recordsFor([{...past,day:'2026-11-10'}],'2026-11-09')).minutes,0)
})
test('waking without a measured length does not look like a complete day',()=>{
  const list=parseDiary('새벽에 두 번 깼어')
  assert.equal(totals(list).incomplete,true)
  assert.match(feedback(list,1)[0][1],/깬 시각/)
})
test('sleep across midnight, overlapping times and feedback',()=>{
  const entries=parseDiary('밤 9시부터 아침 7시까지 잤어. 오후 1시부터 4시까지 낮잠을 잤어.')
  assert.equal(totals(entries).minutes,780)
  assert.equal(totals(entries).overlap,false)
  assert.match(feedback(entries,6)[0][0],/권장 범위에/)
  const duplicate=[...entries,...entries]
  assert.ok(totals(duplicate).overlap)
  assert.match(feedback(duplicate,6)[0][1],/겹쳐/)
  assert.match(feedback(entries.slice(1),6)[0][1],/빠진/)
})
test('example state does not contribute to personal observations',()=>{
  const demo=starter('2026-12-10')
  assert.equal(totals(recordsFor(demo.entries,'2026-12-10')).minutes,800)
  assert.equal(clearExamples(demo).entries.length,0)
  assert.equal(Object.keys(clearExamples(demo).checks).length,0)
})
test('health concerns and emergency cues precede routine feedback',()=>{
  assert.match(localAnswer('아이가 숨을 못 쉬어',[],2,[]),/119/)
  assert.match(feedback(parseDiary('아이가 39도 열이 나요'),2)[0][1],/소아청소년과/)
})

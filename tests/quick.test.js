import {test} from 'node:test'
import assert from 'node:assert/strict'
import {quickOptions,quickDraft,lastFormula,feedLabel,completeQuick,wakeNow,onlyClockChanged} from '../src/quick.js'
import {readRecognition} from '../src/recognition.js'

const day='2026-07-01',birth='2026-05-01',yesterday='2026-06-30'
const draft=key=>quickDraft(quickOptions.find(x=>x.key===key),day,'08:14')
test('a shortcut has its own ID and type, preserves a note, and sets no formula quantity',()=>{
  const a=draft('formula')
  assert.equal(a.ml,0)
  assert.notEqual(a.id,draft('formula').id)
  assert.equal(feedLabel({...a,text:'모유와 함께'}),'분유')
  assert.equal(feedLabel({text:'이유식을 먹었어요'}),'이유식')
  assert.equal(completeQuick({...draft('diaper'),quickChoice:'소변',text:'외출 중'}).text,'소변 · 외출 중')
  assert.equal(completeQuick(draft('play')).text,'함께 놀았어요.')
})
test('only the latest eligible real formula amount is offered',()=>{
  const a={...draft('formula'),ml:120}
  assert.equal(lastFormula([{...a,example:true},{...a,ml:90,day:yesterday},{...a,time:'19:00',ml:135},a,
    {...a,day:'2026-07-02',ml:210},{...a,time:'20:00',feedKind:'모유',ml:30} ],day).ml,135)
  assert.equal(lastFormula([a],yesterday),undefined)
})
test('end an existing sleep today or after midnight and reject invalid or stale intervals',()=>{
  const s=draft('sleep')
  assert.deepEqual(wakeNow(s,birth,day,'09:14'),{day,minutes:60})
  assert.deepEqual(wakeNow({...s,time:'23:58',day:yesterday},birth,day,'00:14'),{day,minutes:16})
  assert.equal(wakeNow(s,birth,day,'08:10'),null)
  assert.equal(wakeNow({...s,day:birth},birth,day,'08:10'),null)
  assert.equal(wakeNow({...s,day:yesterday},day,day,'08:10'),null)
})
test('only time changes use the time-only save action',()=>{
  const f=draft('formula')
  assert.equal(onlyClockChanged(f,{...f,time:'08:15'}),true)
  assert.equal(onlyClockChanged(f,{...f,time:'08:15',ml:130}),false)
  assert.equal(onlyClockChanged(f,{...f,day:yesterday,feedKind:'모유'}),false)
})
test('dictation offers choices without silently replacing numbers or duplicating previous interim results',()=>{
  const words=(...phrases)=>phrases.map(transcript=>({transcript}))
  assert.deepEqual(readRecognition([words('오후 세 시'),words('분유 100','분유 120','분유 120')]),{
    words:'오후 세 시 분유 100',alternatives:['오후 세 시 분유 120']
  })
})

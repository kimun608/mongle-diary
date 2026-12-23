import test from 'node:test'
import assert from 'node:assert/strict'
import {mergeDiary} from '../src/diary-merge.js'
const entry=(id,text='기록')=>({id,day:'2026-03-01',type:'note',time:'11:30',text})
const state={demo:false,profile:{name:'아이',birth:'2026-01-02'},entries:[entry('1')],checks:{1:[1]}}
const edit=(...entries)=>({...state,entries})
test('two parents can add independently and retain their own changes',()=>{
  const left=edit(entry('2'),entry('1'))
  const right={...edit(entry('3'),entry('1')),checks:{1:[1,3]}}
  const merged=mergeDiary(state,{...left,checks:{1:[1,4]}},right)
  assert.deepEqual(merged.entries.map(e=>e.id).sort(),['1','2','3'])
  assert.deepEqual(merged.checks[1].sort(),[1,3,4])
  assert.deepEqual(mergeDiary(left,edit(entry('1')),merged).entries.map(e=>e.id).sort(),['1','3'])
})
test('a deletion survives a concurrent insertion but conflicts with changes to the same entry',()=>{
  assert.deepEqual(mergeDiary(state,edit(),edit(entry('2'),entry('1'))).entries,[entry('2')])
  assert.deepEqual(mergeDiary(state,edit(entry('2'),entry('1')),edit()).entries,[entry('2')])
  assert.throws(()=>mergeDiary(state,edit(entry('1','바꿈')),edit()),/conflict/)
  assert.throws(()=>mergeDiary(state,edit(),edit(entry('1','바꿈'))),/conflict/)
  assert.throws(()=>mergeDiary(state,edit(entry('1','a')),edit(entry('1','b'))),/conflict/)
})
test('starting a real diary cannot overwrite a different family profile or import examples',()=>{
  const demo={...state,demo:true}
  assert.deepEqual(mergeDiary(demo,edit(entry('a')),null).entries,[entry('a')])
  assert.throws(()=>mergeDiary(demo,edit(entry('a')),{...state,profile:{...state.profile,name:'다른 아이'}}),/conflict/)
  assert.throws(()=>mergeDiary(demo,{...demo,checks:{}},state),/conflict/)
  assert.throws(()=>mergeDiary(state,{...state,profile:{...state.profile,birth:'2026-04-01'}},edit(entry('2'))),/conflict/)
})

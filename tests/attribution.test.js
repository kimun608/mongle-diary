import test from 'node:test'
import assert from 'node:assert/strict'
import {attributeEntries} from '../src/attribution.js'
import {makeContext} from '../src/conversation.js'

const account={cloud:true,uid:'writer-account-id',name:'Test display',email:'person@example.test'}
const entries=[
  {id:'1',day:'2026-06-01',type:'feed',time:'10:00',text:'분유',ml:120},
  {id:'2',day:'2026-06-01',type:'play',time:'11:00',text:'웃음'},
]

test('all records in one dictation get the signed-in author, without personal profile details',()=>{
  const saved=attributeEntries(entries,account)
  assert.deepEqual(saved,entries.map(entry=>({...entry,authorUid:account.uid})))
  assert.deepEqual(attributeEntries([{...entries[0],authorUid:'untrusted',editedByUid:'other'}],account),[saved[0]])
  assert.equal(attributeEntries(entries,null),entries)
  assert.equal(attributeEntries(entries,{uid:'local'}),entries)
})

test('cross-parent edits retain authors, edits of legacy records do not infer an author',()=>{
  const source={...entries[0],authorUid:'original-account-id'}
  const [edited]=attributeEntries([{...source,authorUid:'spoofed',ml:150}],account,source)
  assert.deepEqual(edited,{...source,ml:150,editedByUid:account.uid})
  const [legacy]=attributeEntries([{...entries[0],ml:90}],account,entries[0])
  assert.equal(legacy.authorUid,undefined)
  assert.equal(legacy.editedByUid,account.uid)
  const [real]=attributeEntries([entries[0]],account,{...entries[0],example:true})
  assert.equal(real.authorUid,account.uid)
  assert.equal(real.editedByUid,undefined)
})

test('author and editor IDs do not change the summary sent to GPT',()=>{
  const summary=rows=>makeContext({entries:rows,all:rows,m:6,checks:[],day:rows[0].day,demo:false})
  const saved=attributeEntries(entries,account)
  assert.equal(summary(saved.map(e=>({...e,editedByUid:'partner-account-id'}))),summary(entries))
})

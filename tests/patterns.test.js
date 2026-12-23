import test from 'node:test'
import assert from 'node:assert/strict'
import {shift} from '../src/journal.js'
import {patternStats,trackingTip} from '../src/patterns.js'

const day='2026-01-03'
const row=(offset,type,time='09:30',values={})=>({day:shift(day,offset),type,time,text:'',ml:0,minutes:0,...values})
const stats=(type,entries,period=7,birth='2025-01-01')=>patternStats({type,entries,period,birth,day})

test('adjacent windows end on the selected day, averaging only days with that category',()=>{
  for(const n of [7,14,30]){
    const {current,previous}=stats('diaper',[
      row(-2*n,'diaper'),row(-2*n+1,'diaper'),row(-n,'diaper'),row(-n,'diaper'),
      row(1-n,'diaper'),row(-2,'play'),row(0,'diaper'),row(1,'diaper'),
    ],n)
    assert.equal(current.rows.length,n)
    assert.equal(current.rows.at(-1).day,day)
    assert.equal(previous.rows.at(-1).day,shift(day,-n))
    assert.deepEqual(current.value,{days:2,average:1})
    assert.deepEqual(previous.value,{days:2,average:1.5})
    assert.equal(current.rows.at(-3).value,null)
  }
})

test('pre-birth and empty dates never count as zero observations',()=>{
  const {current,previous}=stats('feed',[row(-2,'feed')],7,shift(day,-1))
  assert.equal(current.rows.length,2)
  assert.equal(previous.rows.length,0)
  for(const part of [current,previous]){
    assert.equal(part.value.average,null)
    assert.equal(part.amount.average,null)
    assert.equal(part.peak,0)
  }
})

test('feed volume includes only known amounts, distinguishing days and partial inputs',()=>{
  const {current}=stats('feed',[
    row(-2,'feed','08:00',{ml:90}),row(-2,'feed','09:00',{ml:120}),row(-2,'feed'),
    row(-1,'feed'),row(0,'feed','09:00',{ml:150}),
  ])
  assert.deepEqual(current.value,{days:3,average:5/3})
  assert.deepEqual(current.amount,{days:2,average:180})
  assert.equal(current.measured,3)
  assert.equal(current.logs,5)
  assert.equal(current.rows.at(-3).partial,true)
  assert.equal(current.rows.at(-2).amount,null)
  assert.match(trackingTip('feed',current),/실제로 먹은 양/)
})

test('excluded sleep days do not enter averages or repeated hour counts',()=>{
  const nap=(offset,time,minutes)=>row(offset,'sleep',time,{minutes})
  const {current}=stats('sleep',[
    nap(-4,'09:00',45),nap(-4,'09:30',60),
    nap(-3,'10:00',60),nap(-3,'15:00',0),
    nap(-2,'21:00',600),nap(-2,'10:00',60),
    nap(-1,'23:00',45),nap(0,'22:00',540),
  ])
  assert.equal(current.skipped,4)
  assert.equal(current.incomplete,1)
  assert.equal(current.overlap,3)
  assert.deepEqual(current.value,{days:1,average:660})
  assert.equal(current.hours[9],0)
  assert.equal(current.hours[21],1)
  assert.deepEqual(current.peakHours,[])
  assert.match(trackingTip('sleep',current),/겹친/)
})

test('one busy hour does not establish a repeated pattern, ties stay visible',()=>{
  const play=(offset,time)=>row(offset,'play',time)
  const events=[play(-1,'08:00'),play(-1,'08:30'),play(-1,'17:40')]
  assert.deepEqual(stats('play',events).current.peakHours,[])
  const {current}=stats('play',[...events,play(0,'08:10'),play(0,'17:20')])
  assert.deepEqual(current.peakHours,[8,17])
  assert.equal(current.peak,2)
})

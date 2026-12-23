import test from 'node:test'
import assert from 'node:assert/strict'
import {growthChange,growthHistory,growthPlot,growthTitle,validGrowth} from '../src/growth.js'

const record=(day,growth={},text='',time='12:00')=>({day,growth,text,time,type:'note'})
const birth='2026-01-01',day='2026-02-01'

test('growth accepts partial measurements or a memo without accepting invalid data',()=>{
  assert.ok(validGrowth(record(day,{height:57.3})))
  assert.ok(validGrowth(record(day,{weight:4.325})))
  assert.ok(validGrowth(record(day,{head:35})))
  assert.ok(validGrowth(record(day,{},'오늘 처음 웃었어요')))
  assert.equal(validGrowth(record(day,{},'  ')),false)
  for(const weight of [0,-1,NaN,undefined,Infinity,null,'4']){
    assert.equal(validGrowth(record(day,{height:57,weight},'메모')),false)
  }
  assert.equal(validGrowth(record(day,{unknown:4})),false)
  assert.equal(validGrowth({type:'play',text:'놀이'}),false)
})

test('record title uses stable measurement order and units',()=>{
  assert.equal(growthTitle(record(day,{weight:4.5,head:33,height:55})),'키 55cm · 몸무게 4.5kg · 머리둘레 33cm')
  assert.equal(growthTitle(record(day,{weight:4.5})),'몸무게 4.5kg')
  assert.equal(growthTitle(record(day,{},'처음 웃었어요')),'성장 메모')
})

test('growth history respects selected date and birth, includes play and skips unrelated notes',()=>{
  const first=record(birth,{weight:3.6,height:55})
  const morning=record(day,{weight:4.14},'','09:00')
  const later=record(day,{weight:4.24},'검진','15:00')
  const memo=record(day,{},'미소')
  const play={type:'play',day,time:'08:03',text:'놀이'}
  const entries=[first,morning,memo,record('2026-02-02',{weight:4.8}),record('2025-12-31',{weight:3}),
    later,{type:'note',day,time:'10:00',text:'별도 메모'},play]
  const original=structuredClone(entries)
  const {series,timeline,measurements,memories}=growthHistory(entries,birth,day)
  assert.deepEqual(entries,original)
  assert.deepEqual(timeline,[later,memo,morning,play,first])
  assert.deepEqual(measurements,[later,morning,first])
  assert.deepEqual(memories,[later,memo,play])
  assert.deepEqual(series,{weight:[later,morning,first],height:[first],head:[]})
  assert.equal(growthChange(series.weight,'weight'),.1)
  assert.equal(growthChange([morning,later],'weight'),-.1)
  assert.equal(growthChange(series.height,'height'),null)
  assert.equal(growthChange(series.head,'head'),null)
})

test('plot dates are spaced according to elapsed time and no values are invented',()=>{
  const rows=[record('2026-01-11',{height:55}),record('2026-01-03',{height:53}),record(birth,{height:52})]
  const {points,ticks}=growthPlot(rows,'height')
  assert.deepEqual(points.map(p=>p.x),[100,20,0])
  assert.ok(ticks[0]>55&&ticks[2]<52)
  assert.ok(points[0].y<points[1].y&&points[1].y<points[2].y)
  assert.equal(growthPlot([],'weight'),null)
})

test('single measurement and repeated timestamps plot without division by zero',()=>{
  const row=record(day,{weight:4.01})
  for(const items of [[row],[row,row]]){
    const {points}=growthPlot(items,'weight')
    assert.equal(points[0].x,50)
    assert.ok(points.every(p=>Number.isFinite(p.y)&&p.y>=0&&p.y<=100))
  }
  assert.equal(growthChange([row,row],'weight'),0)
})

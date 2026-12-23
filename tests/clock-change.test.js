import test from 'node:test'
import assert from 'node:assert/strict'
import {clockNow,clockWindow,shiftClock} from '../src/clock-change.js'
import {startDay} from '../src/journal.js'

const birth='2024-02-28',today='2025-01-01'
const adjust=(item,delta)=>shiftClock(item,delta,birth,today)
const sleep=(day,time,minutes)=>({type:'sleep',day,time,minutes})

test('ordinary entries move in both directions across midnight, leap days and year boundaries',()=>{
  const feed={type:'feed',day:'2024-03-01',time:'00:02'}
  assert.deepEqual(adjust(feed,-5),{day:'2024-02-29',time:'23:57'})
  assert.deepEqual(adjust(feed,30),{day:'2024-03-01',time:'00:32'})
  assert.deepEqual(adjust({type:'play',day:'2024-12-31',time:'23:55'},5),{day:today,time:'00:00'})
  assert.deepEqual(adjust(sleep(today,'00:10',0),-30),{day:'2024-12-31',time:'23:40'})
})

test('bounds apply to the calendar day and incomplete controls can be reset',()=>{
  assert.equal(adjust({day:birth,time:'00:04'},-5),null)
  assert.equal(adjust({day:today,time:'23:30'},30),null)
  assert.deepEqual(adjust({day:today,time:'23:54'},5),{day:today,time:'23:59'})
  for(const item of [{day:'',time:'12:00'},{day:today,time:''},{day:today,time:'24:00'},{day:'2024-02-31',time:'12:00'}]){
    assert.equal(adjust(item,5),null)
    assert.deepEqual(clockNow(item,birth,new Date(2025,0,1,8,3,58)),{day:today,time:'08:03'})
  }
})

test('only the wake date rolls when a shifted sleep ends exactly at midnight',()=>{
  const item=Object.freeze(sleep('2024-12-31','22:55',60))
  const patch=adjust(item,5)
  assert.deepEqual(patch,{day:today,time:'23:00'})
  const moved={...item,...patch}
  assert.equal(startDay(moved),item.day)
  assert.deepEqual({...moved,...adjust(moved,-5)},item)
})

test('onset can cross midnight without changing the wake date or duration',()=>{
  const item=sleep(today,'23:45',120)
  const moved={...item,...adjust(item,30)}
  assert.deepEqual(moved,sleep(today,'00:15',120))
  assert.equal(startDay(moved),today)
  assert.deepEqual({...moved,...adjust(moved,-30)},item)
})

test('sleep must begin on or after birth and wake no later than today',()=>{
  assert.equal(adjust(sleep(birth,'00:02',60),-5),null)
  assert.equal(adjust(sleep(today,'22:55',60),5),null)
  assert.deepEqual(adjust(sleep(today,'23:30',1440),-30),{day:today,time:'23:00'})
  assert.equal(adjust(sleep(today,'23:30',1440),30),null)
})

test('now always takes the local day and clock, and never silently starts a sleep yesterday',()=>{
  const clock=new Date(2025,0,1,22,50,45)
  assert.deepEqual(clockNow({day:birth,time:'09:14'},birth,clock),{day:today,time:'22:50'})
  assert.deepEqual(clockNow(sleep(birth,'09:14',69),birth,clock),{day:today,time:'22:50'})
  assert.equal(clockNow(sleep(birth,'09:14',70),birth,clock),null)
  assert.equal(clockNow({},'2025-01-02',clock),null)
})

test('clock slider permits midnight crossings within the diary and clips only at its boundaries',()=>{
  const range=(day,time,radius)=>clockWindow({day,time},birth,today,radius)
  assert.deepEqual(range('2024-03-01','00:02'),{min:-120,max:120})
  assert.deepEqual(range(birth,'00:02'),{min:-2,max:120})
  assert.deepEqual(range(today,'23:58'),{min:-120,max:1})
  assert.deepEqual(range(today,'23:59',30),{min:-30,max:0})
  assert.deepEqual(range('2024-02-29','00:05',1600),{min:-1445,max:1600})
  assert.deepEqual(range(today,'14:30',0),{min:0,max:0})
  assert.equal(range('2024-02-31','12:30'),null)
  assert.equal(range(today,''),null)
  assert.equal(range('2025-01-02','00:00'),null)
})

test('sleep slider limits use onset for birth and wake for the last permitted minute',()=>{
  assert.deepEqual(clockWindow(sleep(today,'22:55',60),birth,today),{min:-120,max:4})
  assert.deepEqual(clockWindow(sleep(today,'23:45',120),birth,today),{min:-120,max:120})
  assert.deepEqual(clockWindow(sleep(today,'23:30',1440),birth,today),{min:-120,max:29})
  assert.deepEqual(clockWindow(sleep('2024-02-29','00:02',1440),birth,today),{min:-2,max:120})
  assert.equal(clockWindow(sleep(birth,'23:45',120),birth,today),null)
  assert.deepEqual(clockWindow(sleep(today,'00:00',1439),today,today),{min:0,max:0})
})

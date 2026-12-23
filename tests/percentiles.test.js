import assert from 'node:assert/strict'
import test from 'node:test'
import {WHO_LAST_DAY,WHO_STANDING_DAY,whoLms} from '../src/who-lms.js'
import {ageDays,averageRank,centilePlot,curves,measureRanks,percentile,rankLabel,valueAtZ} from '../src/percentiles.js'

test('official WHO 0–13 week percentile tables, rounded to one decimal',()=>{
  const fixtures=[
    ['weight','girls',0,[2.4,2.8,3.2,3.7,4.2]],
    ['weight','girls',7,[2.5,2.9,3.3,3.9,4.4]],
    ['height','boys',0,[46.3,47.9,49.9,51.8,53.4]],
    ['height','boys',7,[47.5,49.1,51.1,53.1,54.7]],
    ['head','boys',0,[32.1,33.1,34.5,35.8,36.9]],
    ['head','boys',7,[32.9,33.9,35.2,36.4,37.5]]
  ]
  for(const [key,sex,days,expected] of fixtures){
    const lms=whoLms(key,sex,days)
    assert.deepEqual(curves.map(([,z])=>Number(valueAtZ(lms,z).toFixed(1))),expected)
  }
})

test('all published daily rows reproduce each of the five percentile ranks and P50 equals M',()=>{
  assert.equal(WHO_LAST_DAY,1856)
  for(const key of ['weight','height','head']){
    for(const sex of ['boys','girls']){
      for(let day=0;day<=WHO_LAST_DAY;day++){
        const ref=whoLms(key,sex,day)
        assert.ok(ref.m>0&&ref.s>0)
        let last=0
        for(const [p,z] of curves){
          const value=valueAtZ(ref,z)
          assert.ok(value>last)
          const {rank,tail}=percentile(key,sex,day,value)
          assert.ok(Math.abs(rank-p)<.00001)
          assert.equal(tail,0)
          if(p===50)assert.equal(value,ref.m)
          last=value
        }
      }
    }
  }
})

test('age is elapsed days, accounts for leap days, and uses the measurement date',()=>{
  assert.equal(ageDays('2024-02-28','2024-03-01'),2)
  assert.equal(ageDays('2025-02-28','2025-03-01'),1)
  const [row]=measureRanks([{growth:{weight:3.3388},day:'2026-01-08',time:'23:59'}],'weight','2026-01-01')
  assert.equal(row.days,7)
  assert.equal(row.girls.rank,50)
  assert.notEqual(row.boys.rank,row.girls.rank)
  assert.notEqual(percentile('weight','girls',0,3.3388).rank,row.girls.rank)
})

test('unsupported ages, invalid input and extreme tails never produce fabricated numerical ranks',()=>{
  for(const n of [-1,1.1,1857,NaN])assert.equal(percentile('weight','boys',n,4),null)
  for(const n of [-1,0,NaN,Infinity,'3.2'])assert.equal(percentile('weight','boys',1,n),null)
  assert.equal(percentile('weight','',1,3.2),null)
  const low=percentile('head','girls',0,2)
  const high=percentile('head','girls',0,55)
  assert.equal(rankLabel(low),'1백분위 미만')
  assert.equal(rankLabel(high),'99백분위 초과')
  const rows=[{girls:null},{girls:low},{girls:high}]
  assert.equal(averageRank(rows,'girls'),null)
  assert.deepEqual(averageRank([...rows,{girls:{rank:30.64}},{girls:{rank:55.44}}],'girls'),{count:2,rank:43.04})
})

test('standing height has a gap, not an interpolated fall in WHO percentiles',()=>{
  assert.equal(WHO_STANDING_DAY,731)
  assert.equal(whoLms('height','boys',730).m,87.8018)
  assert.equal(whoLms('height','boys',731).m,87.1303)
  const plot=centilePlot([{stamp:731,value:87.1},{stamp:730,value:87.8}],'height','boys')
  assert.equal(plot.paths.length,10)
  assert.equal(plot.labels.length,5)
  assert.ok(plot.transition>0&&plot.transition<100)
  for(const path of plot.paths){
    assert.ok(path.points.every(p=>path.phase===0?p.x<plot.transition:p.x>=plot.transition))
  }
  const weight=centilePlot([{stamp:731,value:12}],'weight','girls')
  assert.equal(weight.transition,null)
  assert.equal(weight.paths.length,5)
})

test('birth, short windows and final WHO month keep all labels and points on the plot',()=>{
  for(const [start,end] of [[0,0],[0,81],[80,93],[0,1826.9],[0,1856.99],[1856,1856.5]]){
    const stamps=[end,start].map(stamp=>({stamp,value:6.1}))
    const plot=centilePlot(stamps,'weight','girls')
    assert.equal(plot.labels.length,5)
    for(const [i,label] of plot.labels.entries()){
      assert.ok(label.top>=0&&label.top<=100)
      if(i)assert.ok(label.top-plot.labels[i-1].top>=8)
    }
    for(const p of [...plot.rows,...plot.paths.flatMap(path=>path.points)]){
      assert.ok(p.x>=0&&p.x<=100.0001&&p.y>=0&&p.y<=100)
    }
    assert.equal(centilePlot(stamps,'weight','').labels.length,2)
  }
})

test('when all ages exceed the standard only measurements are plotted',()=>{
  const plot=centilePlot([{stamp:1857,value:110}],'height','boys')
  assert.equal(plot.paths.length,0)
  assert.equal(plot.labels.length,0)
  assert.equal(plot.avg,null)
  assert.equal(plot.rows.length,1)
})

test('a measurement with no exact rank creates a gap in the trend and is omitted from the average',()=>{
  const points=[{stamp:130,girls:{rank:80}},{stamp:114,girls:{rank:null,tail:1}},{stamp:60,girls:{rank:10}}]
  const plot=centilePlot(points,'weight','girls',true)
  assert.deepEqual(plot.avg,{count:2,rank:45})
  assert.deepEqual(plot.rows.map(r=>r.y),[20,null,90])
  assert.equal(plot.paths.length,0)
})

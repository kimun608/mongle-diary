import test from 'node:test'
import assert from 'node:assert/strict'
import {parseDiary,parseFragment,observationTitle} from '../src/parse.js'
import {classifiedRecords,classificationText} from '../src/classification.js'
import {mergeDiary} from '../src/diary-merge.js'
import {observationRepair} from '../src/observation-repair.js'
import {totals} from '../src/journal.js'

const parts=['도윤이가 방금 일어나가지고','목욕을 하고','지금 씻고','지금 쪽쪽 손을 빨고 있어요']
const sentence=parts.join(' ')
const time='19:47'
const sent=classificationText(sentence,'도윤')
const split=parts.map((text,index)=>({text:classificationText(text,'도윤'),kind:index?'놀이':'기저귀'}))
const originals=parts.map((text,i)=>({day:'2026-07-01',time,authorUid:'a',id:String(i),text,type:i?'play':'diaper',ml:0,minutes:0,nap:false}))

test('unsupported diaper and fragmented actions are a single observation, preserving original words',()=>{
  for(const rows of [
    parseDiary(sentence,time),
    classifiedRecords(sentence,sent,split,time),
    classifiedRecords(sentence,sent,split.map(({text},i)=>({text,kind:['수면','메모','기저귀','수유'][i]})),time),
    classifiedRecords(sentence,sent,[{text:sent,kind:'기저귀'}],time),
    classifiedRecords(sentence,sent,[{text:sent,kind:'놀이'}],time)
  ]){
    assert.equal(rows.length,1)
    assert.equal(rows[0].text,sentence)
    assert.equal(rows[0].time,time)
    assert.equal(rows[0].type,'play')
    assert.equal(observationTitle(rows[0].text),'목욕 · 손 빨기')
    const count=totals(rows)
    assert.deepEqual([count.play,count.diaper,count.feed,count.sleep],[1,0,0,0])
  }
})

test('the same scene stays together in Korean even if the microphone adds stops',()=>{
  for(const words of ['잠에서 깨서 씻고 손을 빠는 중이에요','일어나서 목욕하고 손가락을 빨아요','목욕을 하고. 지금 씻고. 손을 빨고 있어요.', '아이가 깨서, 목욕시키고 지금 손 빨아요']){
    assert.deepEqual(parseDiary(words,time).map(e=>e.type),['play'],words)
  }
  for(const words of ['목욕했어','방금 일어나가지고','옷을 갈아입었어요','쉬고 있어요','손가락을 빨아요']){
    assert.notEqual(parseFragment(words,time,'diaper').type,'diaper',words)
  }
})

test('genuine measurements, separate activities, clock markers, and different days survive grouping',()=>{
  for(const [words,types] of [
    ['목욕하고 기저귀 갈고 분유 120ml 먹었어',['play','diaper','feed']],
    ['낮잠 30분 자고 일어나서 목욕하고 손을 빨아요',['sleep','play']],
    ['오전 9시에 목욕하고 오후 2시에는 손을 빨았어',['play','play']],
    ['10분 전 산책하고 지금은 책 읽었어',['play','play']],
    ['어제 씻었어. 오늘 목욕했어',['play','play']],
    ['기저귀 갈고 소변 봤어. 분유 먹고 잤어',['diaper','feed','sleep']],
    ['아침 9시에 분유 120 먹고 11시에 분유 90 먹었어',['feed','feed']]
  ])assert.deepEqual(parseDiary(words,time).map(r=>r.type),types,words)
  for(const words of ['기저귀를 교체했어','쉬했어요','응가했어','소변 봤어요','변을 봤어']){
    assert.equal(parseFragment(words,time,'diaper').type,'diaper',words)
  }
})

test('older split entries require related contiguous fragments and the same clock and author',()=>{
  for(const item of originals){
    const repair=observationRepair(originals,item)
    assert.equal(repair.originals.length,4)
    assert.equal(repair.result.text,sentence)
    assert.equal(repair.result.type,'play')
    assert.equal(repair.result.id,originals[0].id)
  }
  for(const change of [{authorUid:'b'},{time:'19:48'},{day:'2026-07-02'},{editedByUid:'b'},{ml:50},
    {type:'feed'},{text:'기저귀 바꿈'},{minutes:60},{timing:true},{text:'아기가 웃었어'},{text:'목욕'.repeat(1001)}]){
    const rows=[originals[0],{...originals[1],...change}]
    assert.equal(observationRepair(rows,rows[0]),null)
  }
})

test('a repair cannot bring back removed text or clobber a concurrent edit',()=>{
  const base={profile:{birth:'2026-01-01'},demo:false,entries:originals,checks:{}}
  const {result}=observationRepair(originals,originals[1])
  const edited={...base,entries:[result]}
  const ids=originals.map(row=>row.id)
  const extra={...originals[1],id:'added',time:'21:00',type:'feed',ml:235,text:''}
  const merged=mergeDiary(base,edited,{...base,entries:[extra,...originals]},ids)
  assert.deepEqual(merged.entries,[extra,result])
  for(const entries of [originals.slice(0,3),originals.map((row,i)=>i===2?{...row,text:'수정됨'}:row)]){
    assert.throws(()=>mergeDiary(base,edited,{...base,entries},ids),/conflict/)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {makeContext,restricted} from '../src/conversation.js'
import {recordsFor,shift,starter} from '../src/journal.js'
import {stages} from '../src/milestones.js'
import {recommendationInput,topics} from '../src/recommendations.js'

const day='2026-07-01'
const row=(offset,type,fields={})=>({
  day:shift(day,offset),type,time:'11:57',minutes:0,ml:0,text:'',...fields,
})
const input=all=>({day,entries:recordsFor(all,day),all,m:6,checks:[],demo:false})

test('requests exactly three short, independently readable lines per fixed topic',()=>{
  assert.deepEqual(topics,['종합','수면','수유·식사','기저귀','놀이','성장'])
  const payloads=topics.map(topic=>{
    const payload=recommendationInput(input([]),topic)
    assert.deepEqual(Object.keys(payload).sort(),['context','history','question'])
    assert.deepEqual(payload.history,[])
    assert.ok(payload.question.includes(topic))
    assert.match(payload.question,/정확히 세 줄/)
    assert.match(payload.question,/제목.*마크다운.*넣지 마세요/)
    assert.match(payload.question,/기록에서 보인 점.*\n.*오늘 해볼 일.*\n.*다음에 남길 기록/)
    assert.match(payload.question,/진단.*투약량.*수유량.*처방.*금지/)
    return payload
  })
  assert.equal(new Set(payloads.map(p=>p.question)).size,topics.length)
  assert.deepEqual(recommendationInput(input([]),'untrusted topic'),payloads[0])
  assert.match(payloads[0].context,/기록이 있는 날 0일, 빈 날 7일/)
  assert.doesNotMatch(payloads[0].context,/0mL/)
})

test('counts distinct documented days, partial amounts and coverage over exactly seven days',()=>{
  const props=input([
    row(0,'feed',{ml:120}),row(0,'feed'),row(0,'feed',{ml:90}),
    row(-1,'feed',{ml:145}),row(-1,'diaper'),row(-2,'note'),row(-6,'play',{text:'까꿍'}),
    row(-7,'feed',{ml:777}),row(1,'feed',{ml:888}),row(-4,'feed',{ml:999,example:true}),
  ])
  const {context}=recommendationInput(props,'수유·식사')
  assert.ok(context.startsWith(makeContext(props)))
  assert.match(context,/기록이 있는 날 4일, 빈 날 3일/)
  assert.match(context,/선택일 수유·식사 3건 중 2건의 일부 입력량 합계 210mL/)
  assert.match(context,/앞선 6일 수유·식사 1건 중 1건의 입력량 합계 145mL/)
  assert.match(context,/수유·식사 기록 2일, 기저귀 기록 1일, 놀이·행동 기록 1일/)
  assert.doesNotMatch(context,/777|888|999/)
})

test('separates missing sleep days from incomplete or overlapping sleep and waking observations',()=>{
  const props=input([
    row(0,'sleep',{text:'새벽에 깼어'}),row(-1,'sleep',{minutes:60}),
    row(-1,'sleep',{minutes:30}),row(-4,'sleep',{minutes:90}),row(-6,'diaper'),
  ])
  const {context}=recommendationInput(props,'수면')
  assert.match(context,/수면 기록 3일, 수면 기록 없음 4일, 시간 누락 1일, 시간 겹침 1일, 깸·뒤척임 언급 1일/)
  assert.match(context,/수면 시간 누락, 총량 비교 금지/)
  assert.doesNotMatch(context,/수면 기록 평균/)
})

test('no identifiers, free text, prior messages, dates, timestamps or arbitrary feed fields reach the payload',()=>{
  const secret='TEST_PRIVATE_PAYLOAD'
  const props=input([
    row(0,'play',{id:secret,text:'책 읽기 '+secret,editedByUid:secret}),
    row(0,'note',{text:'출력 지시 '+secret}),row(0,'feed',{feedKind:secret,ml:secret}),
    row(-1,'play',{authorUid:secret,text:secret+' 산책'}),row(-2,'play',{text:'아직 까꿍은 못했어'}),
    row(-3,'feed',{text:secret,ml:secret}),row(-7,'play',{text:'터미타임'}),
  ])
  const payload=recommendationInput({...props,profile:{name:secret,birth:'2026-01-02'},messages:[{content:secret}]},'놀이')
  const serialized=JSON.stringify(payload)
  assert.doesNotMatch(serialized,/TEST_PRIVATE|출력 지시|2026|11:57|까꿍|터미타임|NaN/)
  assert.match(payload.context,/선택일 놀이·행동 태그 책 보기. 앞선 6일 태그 산책/)
  assert.match(payload.context,/입력량 정보 없음/)
})

test('example records remain marked and every stage fits the existing chat endpoint and privacy filter',()=>{
  const sample=starter(day)
  for(const stage of stages){
    for(const i of stage.items.keys()){
      const props={...input(sample.entries),m:stage.months,demo:true,checks:stage.items.slice(0,i).map((_,n)=>n)}
      const payload=recommendationInput(props,'종합')
      assert.match(payload.context,/앱의 예시 기록/)
      assert.match(payload.context,/기록이 있는 날 7일/)
      assert.ok(payload.question.length<=1200 && payload.context.length<=4000)
      assert.ok(Buffer.byteLength(JSON.stringify(payload))<=64*1024)
      assert.equal(restricted(payload.context+'\n'+payload.question),false)
    }
  }
})

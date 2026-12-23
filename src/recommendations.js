import {makeContext,restricted} from './conversation.js'
import {recordsFor,shift,totals} from './journal.js'

export const topics=['종합','수면','수유·식사','기저귀','놀이','성장']

const focus={
  '종합':'선택한 날 기록에서 보호자에게 가장 유용한 한 가지를 골라 주세요.',
  '수면':'잠들기 전이나 깬 뒤에 보호자가 해볼 수 있는 편안한 일상 행동을 골라 주세요.',
  '수유·식사':'먹기 전후 아이가 보이는 표정이나 몸짓을 관찰하는 방법을 골라 주세요.',
  '놀이':'기록에 나온 관심사와 월령을 참고해 깨어 있을 때 보호자가 곁에서 함께하는 간단한 놀이를 골라 주세요.',
  '기저귀':'교체 기록에서 다음에 함께 적으면 좋은 관찰 하나를 골라 주세요. 횟수로 건강을 해석하지 마세요.',
  '성장':'측정값이나 아이 발달을 평가하지 말고 성장 기록을 일관되게 남기는 방법 또는 놀이 중 관찰할 변화를 골라 주세요.',
}

// Match only fixed tags locally. Never interpolate a match, a custom category,
// an entry, account details or the text of a note into the model input.
const activities=[
  [/옹알/,'옹알이'],[/뒤집/,'뒤집기'],[/기어|배밀/,'기어가기'],[/걸음|걸었/,'걷기'],
  [/박수|손뼉/,'손뼉'],[/웃|미소/,'웃음'],[/장난감|딸랑이/,'장난감 탐색'],
  [/그림책|책\s*읽/,'책 보기'],[/터미\s*타임/,'터미타임'],[/까꿍/,'까꿍'],[/산책/,'산책'],
]
function activityTags(entries){
  const play=entries.filter(e=>e.type==='play'&&!/못|않|없|아직|안\s*해|예정|계획|안\s*했/.test(e.text))
  return activities.filter(([pattern])=>play.some(e=>pattern.test(e.text))).map(([,tag])=>tag).join(', ')||'정보 없음'
}

function feedSummary(entries){
  const feeds=entries.filter(e=>e.type==='feed')
  if(!feeds.length)return '수유·식사 기록 없음'
  const measured=feeds.filter(e=>Number.isInteger(e.ml)&&e.ml>0&&e.ml<=9999)
  const count='수유·식사 '+feeds.length+'건'
  if(!measured.length)return count+', 입력량 정보 없음'
  const total=measured.reduce((sum,e)=>sum+e.ml,0)
  const partial=measured.length<feeds.length?'일부 ':''
  return count+' 중 '+measured.length+'건의 '+partial+'입력량 합계 '+total+'mL'
}

function summary({all,day,entries}){
  const prior=Array.from({length:6},(_,i)=>recordsFor(all,shift(day,-1-i)))
  const previous=prior.flat()
  const days=[entries,...prior]
  const documented=days.filter(rows=>rows.length).length
  const stats=days.map(totals)
  const count=key=>stats.filter(s=>s[key]).length
  const sleep=count('sleep')
  const growth=days.flat().filter(entry=>entry.growth)
  return [
    '선택일과 앞선 6일 중 기록이 있는 날 '+documented+'일, 빈 날 '+(7-documented)+'일.',
    '선택일 '+feedSummary(entries)+'. 앞선 6일 '+feedSummary(previous)+'. 실제 섭취량은 알 수 없음.',
    '7일 중 수유·식사 기록 '+count('feed')+'일, 기저귀 기록 '+count('diaper')+'일, 놀이·행동 기록 '+count('play')+'일.',
    '7일 중 수면 기록 '+sleep+'일, 수면 기록 없음 '+(7-sleep)+'일, 시간 누락 '+count('incomplete')+'일, 시간 겹침 '+count('overlap')+'일, 깸·뒤척임 언급 '+count('waking')+'일. 항목 중복 가능.',
    '선택일 놀이·행동 태그 '+activityTags(entries)+'. 앞선 6일 태그 '+activityTags(previous)+'.',
    '7일 중 성장일지 '+growth.length+'건. 기록한 항목 '+(['height','weight','head'].map((key,i)=>growth.some(e=>e.growth[key])?['키','몸무게','머리둘레'][i]:null).filter(Boolean).join(', ')||'측정값 없음')+'. 측정 수치는 제공하지 않음.',
  ].join('\n')
}

export function recommendationInput(props,topic){
  const selected=topics.includes(topic)?topic:'종합'
  const include=e=>props.demo||!e.example
  const data={...props,entries:props.entries.filter(include),all:props.all.filter(include)}
  // Some static play examples ask for a name and trip the chat privacy filter.
  const base=makeContext(data).split('\n').filter(line=>!restricted(line)).join('\n')
  const question=[
    selected+' 주제로 보호자에게 맞춤 제안을 해 주세요. '+focus[selected],
    '답은 정확히 세 줄로 써 주세요. 각 줄은 단독으로 읽히는 짧은 한국어 존댓말 한 문장입니다. 제목, 번호, 라벨, 마크다운, 빈 줄을 넣지 마세요.',
    '첫 줄은 기록에서 보인 점입니다. 선택일의 구체적 관찰 하나를 짚고 자료가 부족하면 그대로 알려 주세요.',
    '둘째 줄은 오늘 해볼 일입니다. 언제 어떻게 할지 담아 안전하고 부담 없는 행동 한 가지만 제안해 주세요.',
    '셋째 줄은 다음에 남길 기록입니다. 그 행동과 연결해 관찰할 한 가지를 알려 주세요.',
    '빈 날을 0으로 보거나 적은 기록으로 비교, 추세 추정, 충분함의 판단을 하지 마세요. 건강·발달 평가, 진단, 의학적 주장, 투약량이나 수유량·횟수·간격 처방은 금지합니다.',
  ].join('\n')
  return {question,context:base+'\n'+summary(data),history:[]}
}

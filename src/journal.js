import { stages } from './milestones.js'

export const types = { sleep:'수면', feed:'수유', diaper:'기저귀', play:'행동·놀이', note:'메모' }
export const sleepURL = 'https://www.who.int/news-room/detail/24-04-2019-to-grow-up-healthy-children-need-to-sit-less-and-play-more'
export const safeURL = 'https://www.cdc.gov/sudden-infant-death/sleep-safely/index.html'
export const days = '일월화수목금토'
export const pad = n => String(n).padStart(2, '0')
export const keyOf = d => [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-')
export const today = () => keyOf(new Date())
export const localDate = key => new Date(key+'T12:00:00')
export const timeNow = () => new Date().toTimeString().slice(0,5)
export const shift = (key, n) => {
  const d = localDate(key)
  d.setDate(d.getDate()+n)
  return keyOf(d)
}
export function shiftMonths(key, n) {
  const d = localDate(key)
  const first = new Date(d.getFullYear(),d.getMonth()+n,1,12)
  const end = new Date(first.getFullYear(),first.getMonth()+1,0)
  first.setDate(Math.min(d.getDate(),end.getDate()))
  return keyOf(first)
}
export function age(birth, key) {
  if(key < birth) return {months:0, days:0}
  let months = (Number(key.slice(0,4))-Number(birth.slice(0,4)))*12 + Number(key.slice(5,7))-Number(birth.slice(5,7))
  if(shiftMonths(birth,months)>key) months--
  return {months, days:Math.round((localDate(key)-localDate(shiftMonths(birth,months)))/86400000)}
}
export function formatDate(key) {
  const d = localDate(key)
  return d.getFullYear()+'년 '+(d.getMonth()+1)+'월 '+d.getDate()+'일 ('+days[d.getDay()]+')'
}
export function childName(name) {
  const last = name.charCodeAt(name.length-1)
  return name + (last>=44032 && last<=55203 && (last-44032)%28 ? '이':'')
}
export const getStage = months => stages.filter(s => s.months<=months).at(-1) || stages[0]
export const stageLabel = m => m===0 ? '신생아' : m%12===0 ? '만 '+m/12+'세' : m+'개월'
export const duration = n => n ? [n>=60 ? Math.floor(n/60)+'시간':'', n%60 ? n%60+'분':''].filter(Boolean).join(' ') : '0분'
export const minutesAt = time => Number(time.split(':')[0])*60+Number(time.split(':')[1])
export const asTime = val => pad(Math.floor(val/60)%24)+':'+pad(val%60)
export const rollOver = e => e.type==='sleep' && minutesAt(e.time)+e.minutes>=1440
export const orderTime = e => minutesAt(e.time)-(rollOver(e)?1440:0)
export const startDay = e => rollOver(e) && e.day ? shift(e.day,-1) : e.day
export const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)
export function recordsFor(entries, day) {
  // A night is counted on its wake date, but it can still overlap a
  // previous evening's sleep. Compare intervals across both boundaries.
  const previous = shift(day,-1), next = shift(day,1)
  const periods = entries.filter(e=>e.type==='sleep' && e.minutes>0 &&
    (e.day===previous || e.day===next)).map(e=>{
    const start=orderTime(e)+(e.day===previous?-1440:1440)
    return [start,start+e.minutes]
  })
  return entries.filter(e=>e.day===day).map(e=>{
    if(e.type!=='sleep'||!e.minutes)return e
    const start=orderTime(e)
    return periods.some(([a,b])=>start<b && start+e.minutes>a) ? {...e,overlapsDay:true}:e
  }).sort((a,b)=>orderTime(b)-orderTime(a))
}
export const rangeOf = m => m<4 ? [14,17] : m<12 ? [12,16] : m<36 ? [11,14] : [10,13]
export function totals(entries) {
  const out = {minutes:0, ml:0, naps:0, sleep:0, feed:0, diaper:0, play:0, note:0, incomplete:false, overlap:false, waking:false}
  const periods=[]
  for (const e of entries) {
    out[e.type]++
    if(e.type==='sleep') {
      if(/깼|깨고|깨서|자주\s*깨|뒤척|잠투정/.test(e.text)) out.waking=true
      out.minutes+=e.minutes
      if(e.nap) out.naps++
      if(!e.minutes) out.incomplete=true
      const start = orderTime(e), end = start+e.minutes
      if(e.overlapsDay || (e.minutes && periods.some(([a,b])=>start<b && end>a))) out.overlap=true
      if(e.minutes) periods.push([start,end])
    }
    if(e.type==='feed') out.ml+=e.ml
  }
  return out
}

export function starter(day) {
  const entries=[]
  for(let n=0;n<7;n++){
    const date=shift(day,-n)
    const add=(time,type,text,minutes=0,ml=0,nap=false)=>entries.push({day:date, id:uid(), type, time, text, minutes, ml, nap, example:true})
    add('20:40','sleep','밤에 한 번도 깨지 않고 푹 잤어요.',610-n*5)
    add('07:00','diaper','아침에 일어나 기저귀를 갈았어요.')
    add('07:15','feed','아침 분유를 먹었어요.',0,180)
    add('08:10','play','장난감을 향해 손을 뻗었어요.')
    add('08:50','diaper','소변을 봤어요.')
    add('09:20','sleep','아침 낮잠을 잤어요.',70+n*5,0,true)
    add('10:45','feed','분유를 먹고 트림했어요.',0,180)
    add('11:10','diaper','기저귀를 갈았어요.')
    add('11:40','play','까꿍 놀이를 하니 소리 내서 웃었어요.')
    add('12:30','feed','분유를 먹었어요.',0,160)
    add('12:50','diaper','대변을 봤어요.')
    add('13:10','sleep','낮잠을 기분 좋게 잤어요.',120-n*7,0,true)
    add('15:20','diaper','소변을 보고 기저귀를 갈았어요.')
    add('15:40','feed','분유를 남김없이 잘 먹었어요.',0,180)
    add('16:30','play',n%2?'딸랑이를 잡고 흔들었어요.':'눈을 맞추고 옹알이를 주고받았어요.')
  }
  return {demo:true, profile:{name:'하윤',birth:shiftMonths(shift(day,-12),-6)}, entries, checks:{6:[0,1,2,3,5]}}
}
export function clearExamples(state) {
  return state.demo ? {...state, demo:false, entries:[],checks:{}} : state
}

export const safeSleep = '돌 전에는 단단하고 평평한 아기 침대에 등을 대고 눕히고, 주변의 베개와 인형은 치워 주세요.'
export const concern = '하던 행동을 더 이상 하지 않거나 발달이 걱정된다면, 기록을 가지고 소아청소년과에 상담해 보세요.'
export const health = '기록만으로 건강 상태를 판단할 수 없어요. 증상이 있거나 평소와 다르면 소아청소년과에 바로 문의해 주세요.'
export function caution(input) {
  const s = input.replace(/\s/g,'')
  if(/숨(을|이)?(안|못|멎|막|가쁘|가빠|쉬기힘|쉬기가힘|쉬기어려)|호흡(이)?(곤란|안|멎|없|힘|정지)|경련|의식이?없|깨워도(반응이?없|안|못)|입술(이)?(파|푸)|청색증/.test(s))
    return '숨쉬기 어렵거나 깨워도 반응이 없고 입술이 파래지는 등의 증상이 하나라도 있다면 즉시 119에 연락하세요.'
  if(/열이|고열|발열|체온|[3-4]\d(\.\d+)?도|아파|아프|구토|토했|설사|약을|발진|다쳤|병원|통증|떨어졌|피가|축처|기침|진단|감기|처방|응급/.test(s)) return health
  if(/퇴행|하던.{0,12}못|갑자기.{0,8}(안해|못)|발달(이)?(늦|걱정|지연)/.test(s)) return concern
  return ''
}
export function sleepTip(sum, m) {
  const [lo,hi]=rangeOf(m)
  const range=lo+'~'+hi+'시간'
  const slept=duration(sum.minutes)
  if(sum.overlap||sum.minutes>1440) return ['수면 기록을 확인해 주세요','같은 시간대에 잠을 잔 기록이 겹쳐 있어요. 전날 밤과 다음 날 아침 기록도 함께 확인해 주세요.']
  if(!sum.sleep) return ['잠든 시간과 깬 시간을 알려 주세요','이 시기에는 낮잠을 포함해 하루 '+range+'의 수면을 권장해요. 밤잠은 일어난 날에 기록해 주세요.']
  if(sum.incomplete && sum.waking) return ['잠에서 깬 모습을 기록했네요','깬 시각과 다시 잠든 시각을 남겨 보세요. 깨어 있던 시간을 빼고 잔 시간을 기록하면 하루 권장 수면 '+range+'과 비교할 수 있어요.']
  if(sum.incomplete) return ['수면 시간을 조금 더 알려 주세요','수면 시간이 빠진 기록이 있어요. 밤잠과 낮잠의 길이를 채우면 하루 권장 수면 '+range+'과 비교해 볼 수 있어요.']
  if(sum.minutes<lo*60) return ['지금까지 '+slept+' 잤어요','하루 권장 수면은 낮잠을 포함해 '+range+'이에요. 빠진 밤잠이나 낮잠이 있는지 살펴보고 하루가 끝나면 다시 비교해 보세요.']
  if(sum.minutes>hi*60) return ['기록한 수면은 총 '+slept+'이에요','하루 권장 수면 '+range+'보다 길어요. 중복된 기록을 확인하고 평소와 다른 상태가 이어지면 소아청소년과에 문의해 주세요.']
  return ['수면 시간이 권장 범위에 있어요','낮잠을 포함해 총 '+slept+' 잤어요. '+(m?m+'개월 아기':'이 시기 아기')+'의 하루 권장 수면은 '+range+'이에요.']
}
export function playTip(entries, m, checks=[]) {
  const stage=getStage(m)
  const event=entries.find(e=>e.type==='play')?.text || ''
  if(/못|안\s*해|않|없|아직/.test(event)) return ['아이의 반응을 천천히 살펴봐요',concern]
  if(/옹알|소리를 내/.test(event)) return ['옹알이로 대화를 이어가 보세요','아이가 내는 소리를 따라 하고 잠시 기다려 보세요. 눈을 맞추고 번갈아 소리를 내는 것도 멋진 대화예요.']
  if(/뒤집|뒤집었|뒤집기/.test(event)) return ['뒤집는 모습을 기록했네요','깨어 있을 때 안전하고 넓은 바닥에서 몸을 움직이게 해 주세요. 곁에서 지켜보며 어느 쪽으로 뒤집는지도 살펴보세요.']
  if(/웃|까꿍|미소/.test(event)) return ['표정을 주고받아 보세요','아이와 눈을 맞추고 웃는 표정을 따라 해 보세요. 어떤 소리와 표정을 좋아하는지도 기록해 두면 좋아요.']
  if(/장난감|딸랑이/.test(event)) return ['손을 뻗을 시간을 주세요','안전한 장난감을 손이 닿는 곳에 두고, 아이가 바라보거나 잡는 모습을 말로 들려주세요.']
  const tip=stage.items.find((x,i)=>!checks.includes(i))||stage.items[0]
  return [event?'함께 해 볼 놀이가 있어요':stage.title,tip.tip]
}
export function feedback(entries, m, checks=[], recent=[]) {
  const warning=caution(entries.map(e=>e.text).join(' '))
  if (warning) return [['몸 상태를 먼저 확인해 주세요',warning]]
  const sum=totals(entries)
  const sleep=sleepTip(sum,m)
  if(sum.waking&&!sum.incomplete)sleep[1]+=' 중간에 몇 번 깼는지, 다시 잠들기까지 얼마나 걸렸는지도 살펴보세요.'
  const play=playTip([...recent,...entries],m,checks)
  const other=[]
  if (recent.some(e=>e.type==='feed')) other.push(['먹은 모습을 함께 살펴봐요','이날 수유·식사는 '+sum.feed+'회예요. 먹기 전과 후의 표정, 고개를 돌리거나 입을 다무는 모습도 함께 남겨 보세요.'])
  if (recent.some(e=>e.type==='diaper')) other.push(['기저귀를 '+sum.diaper+'번 갈았어요','소변과 대변을 구분해 기록해 보세요. 평소와 달라진 점을 알아차리는 데 도움이 돼요.'])
  if (recent.some(e=>e.type==='note')) other.push(['작은 변화도 좋은 기록이에요','무슨 일이 있었는지, 아이가 어떻게 반응했는지 함께 남겨 보세요. 비슷한 날의 기록과 비교하기 쉬워져요.'])
  const relevant=[]
  if(sum.sleep) relevant.push(sleep)
  if(sum.play) relevant.push(play)
  return [...other, ...relevant, ...(!sum.play?[play]:[]),...(!sum.sleep?[sleep]:[])].slice(0, Math.max(2,other.length+relevant.length))
}
export function localAnswer(q,entries,m,checks) {
  const warn=caution(q) || caution(entries.map(e=>e.text).join(' '))
  if(warn) return warn
  const sum=totals(entries)
  if(/잠|수면|재우|자고|잤|깨|자는/.test(q)) return sleepTip(sum,m).join('. ')+(m<12?' '+safeSleep:'')
  if(/수유|분유|모유|먹|식사/.test(q)) return (sum.feed?'수유·식사를 '+sum.feed+'번 기록했어요. '+(sum.ml?'입력한 양의 합계는 '+sum.ml+'mL예요. ':''):'아직 수유·식사 기록이 없어요. ')+'횟수만으로 충분히 먹었는지 알 수 없어요. 배고플 때와 다 먹었을 때의 표정이나 몸짓도 남겨 보세요.'
  if(/기저귀|소변|대변/.test(q)) return '기저귀 교체 기록은 '+sum.diaper+'건이에요. 횟수와 함께 소변과 대변, 평소와 달랐던 점을 적어 보세요.'
  if(/성장|발달|개월|시기|해야/.test(q)) return getStage(m).intro+' '+playTip([],m,checks)[1]+' '+concern
  if(/행동|놀이|놀아|옹알|뒤집|장난감|웃어/.test(q)) return playTip(/옹알|뒤집|장난감|웃어/.test(q)?[{type:'play',text:q}]:entries,m,checks)[1]
  if(/고마|감사|힘들|피곤|지쳐/.test(q)) return '하루를 돌아보고 기록할 시간을 낸 것만으로도 애쓰셨어요. 잠시 쉴 수 있도록 가까운 사람에게 구체적으로 도움을 부탁해 보세요.'
  if(/어때|잘하|요약|피드백|오늘|잘\s*크/.test(q)) return feedback(entries,m,checks).map(r=>r[1]).join('\n\n')
  return '기본 모드에서는 기록을 바탕으로 수면, 수유, 기저귀, 발달과 놀이에 대해 안내할 수 있어요. “잠은 충분했어?” 또는 “지금 어떤 놀이가 좋아?”처럼 물어보세요.'
}

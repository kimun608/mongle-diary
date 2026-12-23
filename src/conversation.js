import {recordsFor,shift,totals,rangeOf,duration,localAnswer,getStage,stageLabel,caution,playTip} from './journal.js'

export const defaultModel='gpt-6.2-sol'
export const displayModel=id=>({'gpt-6.2-sol':'GPT-6.2 Sol','gpt-6.1-terra':'GPT-6.1 Terra','gpt-6-luna':'GPT-6 Luna','gpt-6.3-astra':'GPT-6.3 Astra'}[id]||id)
export const restricted=text=>/(?:sk-(?:proj-|svcacct-)?[\w-]{10,}|GOCSPX-|Bearer\s+\S+|@|https?:\/\/|생년월일|생일은|이름[은이]|전화번호|집주소|(?:아파트|번지|병원명|학교명)|\d{4}[년./-]\s*\d{1,2}[월./-]\s*\d{1,2}|(?:\d[-\s.]*){7})/i.test(text)
export function canSend(q,name) {
  const compact=q.replace(/\s+/g,'')
  return !restricted(q) && !(name && compact.includes(name.replace(/\s+/g,'')))
}
export function historyFor(messages,name) {
  const result=[]
  // Include only consecutive successful GPT turns, never earlier private/local messages.
  for(let i=messages.length-2;i>=0 && result.length<6;i-=2){
    const user=messages[i], assistant=messages[i+1]
    if(user?.role!=='user'||assistant?.role!=='assistant'||!assistant.sent||
        !canSend(user.content,name)||!canSend(assistant.content,name)) break
    result.unshift(...[user,assistant].map(({role,content})=>({role,content:content.slice(0,1200)})))
  }
  return result
}

export function weekStats(all,day){
  const summaries=Array.from({length:7},(_,i)=>totals(recordsFor(all,shift(day,-i))))
  const comparable=s=>s.sleep&&!s.incomplete&&!s.overlap&&s.minutes<=1440
  const prev=summaries.slice(1).filter(comparable)
  const measured=summaries.filter(comparable)
  const avg=rows=>rows.length?Math.round(rows.reduce((total,r)=>total+r.minutes,0)/rows.length):null
  return {priorDays:prev.length,priorAverage:avg(prev),days:measured.length,average:avg(measured),
    selected:comparable(summaries[0])?summaries[0].minutes:null}
}

export function makeContext({entries,m,checks,all,day,demo}){
  const stage=getStage(m)
  const [lo,hi]=rangeOf(m)
  const s=totals(entries),hist=weekStats(all,day)
  const bucket=m<2?'0~1개월':m<4?'2~3개월':m<6?'4~5개월':m<9?'6~8개월':m<12?'9~11개월':m<18?'12~17개월':m<24?'18~23개월':m<36?'24~35개월':'36개월 이상'
  const round=min=>Math.round(min/15)*15
  const observations=[]
  // Reduce notes to a few generic tags in this browser. Never send the text of any entry.
  for(const e of entries.filter(item=>item.type==='play')){
    if(/못|않|없|아직|안\s*해/.test(e.text))continue
    for(const [regex,tag] of [[/옹알/,'옹알이'],[/뒤집/,'뒤집기'],[/기어|배밀/,'기어가기'],[/걸음|걸었/,'걷기'],[/박수|손뼉/,'손뼉'],[/웃|미소/,'웃음'],[/장난감|딸랑이/,'장난감 탐색'],[/그림책/,'책 보기']]){
      if(regex.test(e.text))observations.push(tag)
    }
  }
  return [
    demo?'앱의 예시 기록. 실사용자 기록처럼 단정하지 말 것.':'사용자가 선택한 날의 범주별 요약.',
    '월령 구간 '+bucket+' / 하루 권장 수면 '+lo+'~'+hi+'시간. 일기 누락 가능, 24시간 전체인지 모름.',
    !s.sleep?'수면 기록 없음':s.overlap?'수면 겹침, 총량 비교 금지':s.incomplete?'수면 시간 누락, 총량 비교 금지':
      '수면 합계 약 '+round(s.minutes)+'분 (15분 단위 반올림), 낮잠 '+s.naps+'건.'+(s.waking?' 깸 또는 뒤척임 언급.':''),
    hist.priorDays>=2?'앞선 6일 중 '+hist.priorDays+'일의 수면 기록 평균 약 '+round(hist.priorAverage)+'분. 기록량 비교만 가능.':'며칠간의 추세를 해석할 자료 부족.',
    '수유·식사 '+s.feed+'건, 기저귀 '+s.diaper+'건, 놀이·행동 '+s.play+'건.',
    '관찰한 행동 유형 '+([...new Set(observations)].join(', ')||'정보 없음'),
    '참고 단계 '+stageLabel(stage.months)+' / '+stage.title+'. 놀이 예시 '+(stage.items.find((item,i)=>!checks.includes(i))||stage.items[0]).tip
  ].join('\n')
}

export function offlineReply(q,props) {
  const {entries,m,checks,all,day,messages}=props
  const safe=caution(q)||caution(entries.map(e=>e.text).join(' '))
  if(safe)return safe
  const topic=messages.filter(x=>x.role==='user').at(-1)?.content||''
  if(/일주일|일주|주간|최근|7일|비교|지난주|평균/.test(q)&&!/기저귀|식사|수유|분유/.test(q)) {
    const stats=weekStats(all,day)
    if(!stats.days)return '최근 7일 중 수면 시간을 합산할 수 있는 날이 없어요. 밤잠과 낮잠을 나눠 기록하면 변화를 같이 볼 수 있어요.'
    const baseline='선택한 날까지 7일 중 '+stats.days+'일에 수면 시간이 기록됐고, 평균은 '+duration(stats.average)+'이에요.'
    const change=stats.selected!==null&&stats.priorDays>0?stats.selected-stats.priorAverage:null
    return baseline+(change===null?'':change===0?' 선택한 날도 이전 평균과 같아요.':' 선택한 날은 앞선 '+stats.priorDays+'일의 기록 평균보다 '+duration(Math.abs(change))+(change>0?' 길어요.':' 짧아요.'))+' 기록이 빠진 날이나 시간이 있으면 실제 수면과 다를 수 있어요.'
  }
  if(/다른 놀이|또 뭐|또 다른|다른 방법/.test(q)&&/놀이|놀아|뒤집|옹알/.test(topic+q)){
    const stage=getStage(m)
    const past=messages.filter(x=>x.role==='assistant').slice(-4).map(x=>x.content).join(' ')
    return (stage.items.find(x=>!past.includes(x.tip))||stage.items[0]).tip
  }
  if(/그래서|그러면|그럼|구체적|어떻게|더 알려/.test(q)&&/수면|잠|잤/.test(topic)){
    const sum=totals(entries)
    return (sum.waking?'중간에 깬 시각과 다시 잠든 시각을 기록해 보세요. ':'잠들기 전 매일 같은 노래를 짧게 불러 보세요. ')+
      '내일 일어나면 밤잠을 먼저 적고 낮잠이 끝날 때마다 추가해 주세요. 기록장에서 일주일간 어떻게 달라지는지 볼 수 있어요.'
  }
  return localAnswer(q,entries,m,checks)
}

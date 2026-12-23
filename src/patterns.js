import {recordsFor,shift,totals} from './journal.js'

export const patternTypes={
  sleep:{label:'수면',topic:'수면'},
  feed:{label:'수유·식사',topic:'수유·식사'},
  diaper:{label:'기저귀',topic:'기저귀'},
  play:{label:'놀이',topic:'놀이'},
}

function daily(entries,day,type) {
  const rows=recordsFor(entries,day)
  const count=rows.length
  const measured=type==='feed'?rows.filter(r=>Number.isInteger(r.ml)&&r.ml>0&&r.ml<=9999):[]
  const amount=measured.length?measured.reduce((n,r)=>n+r.ml,0):null
  const sum=type==='sleep'?totals(rows):null
  const incomplete=!!sum&&(sum.incomplete||rows.some(r=>!Number.isInteger(r.minutes)||r.minutes<=0))
  const overlap=!!sum&&(sum.overlap||sum.minutes>1440)
  const valid=count&&!incomplete&&!overlap
  // Count the same clock hour at most once per day, so one busy day cannot
  // create a recurring pattern. Sleep belongs to the day of waking.
  const hours=valid?[...new Set(rows.map(e=>Number(e.time.slice(0,2))).filter(h=>Number.isInteger(h)&&h>=0&&h<24))]:[]
  return {day,count,value:valid?(sum?sum.minutes:count):null,incomplete,overlap,hours,
    measured:measured.length,amount,partial:type==='feed'&&count>measured.length}
}

function aggregate(rows,key) {
  const measured=rows.filter(r=>r[key]!==null)
  const sum=measured.reduce((n,r)=>n+r[key],0)
  return {days:measured.length,average:measured.length?sum/measured.length:null}
}

function periodStats(rows) {
  const hours=Array(24).fill(0)
  for(const row of rows)for(const hour of row.hours)hours[hour]++
  const peak=Math.max(...hours)
  const peakHours=peak<2?[]:hours.flatMap((n,h)=>n===peak?[h]:[])
  return {
    rows,hours,peak,peakHours,
    value:aggregate(rows,'value'),amount:aggregate(rows,'amount'),
    recorded:rows.filter(r=>r.count).length,
    skipped:rows.filter(r=>r.count&&r.value===null).length,
    incomplete:rows.filter(r=>r.incomplete).length,
    overlap:rows.filter(r=>r.overlap).length,
    logs:rows.reduce((n,r)=>n+r.count,0),
    measured:rows.reduce((n,r)=>n+r.measured,0),
  }
}

export function patternStats({entries,day,birth,type,period}) {
  const first=shift(day,1-2*period)
  // Adjacent nights must be present for overlap checks, but never enter the averages.
  const before=shift(first,-1),after=shift(day,1)
  const relevant=entries.filter(r=>r.type===type&&r.day>=birth&&r.day>=before&&r.day<=after)
  const rows=Array.from({length:2*period},(_,i)=>shift(first,i)).map(date=>date<birth?null:daily(relevant,date,type))
  return {current:periodStats(rows.slice(period).filter(Boolean)),previous:periodStats(rows.slice(0,period).filter(Boolean))}
}

export function trackingTip(type,stats) {
  if(type==='sleep'){
    if(stats.overlap)return '겹친 날의 기록을 열어 같은 잠을 두 번 저장했는지 먼저 확인해 보세요.'
    if(stats.incomplete)return '잠든 시각만 남겼다면 같은 기록을 열어 깬 뒤 수면 시간을 채워 주세요.'
    if(!stats.recorded)return '잠들 때 수면 기록을 만들고 깬 뒤 같은 기록에서 ‘지금 일어남’을 눌러 보세요.'
    return '낮잠과 밤잠을 구분하고 중간에 깬 날은 깨어 있던 시간을 메모해 보세요.'
  }
  if(type==='feed'){
    if(stats.logs>stats.measured)return '젖병으로 먹였다면 실제로 먹은 양만 적어 주세요. 모르는 양은 비워 두셔도 돼요.'
    return '먹기 시작한 시각을 남기고 다 먹은 뒤 보인 표정이나 몸짓도 짧게 적어 보세요.'
  }
  if(type==='diaper')return '기저귀를 갈 때 ‘소변’, ‘대변’, ‘둘 다’ 중 하나를 눌러 두면 나중에 구분하기 쉬워요.'
  return '좋아한 놀이와 그때 보인 반응을 함께 남겨 보세요. ‘까꿍을 하니 웃었어요’처럼 짧아도 좋아요.'
}

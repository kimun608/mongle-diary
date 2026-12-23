import React,{useMemo,useState} from 'react'
import {ArrowUpRight,ChartNoAxesColumn,ChevronLeft,ChevronRight,Clock3,Lightbulb,Sparkles} from 'lucide-react'
import {duration,formatDate,pad,rangeOf,sleepURL} from './journal.js'
import {patternStats,patternTypes,trackingTip} from './patterns.js'
import {Spot} from './ui.jsx'
import './patterns.css'

const short=day=>Number(day.slice(5,7))+'/'+Number(day.slice(8,10))
const span=rows=>!rows.length?'생일 전':rows.length===1?short(rows[0].day):short(rows[0].day)+' – '+short(rows.at(-1).day)
const display=(n,metric)=>n===null?'—':metric==='sleep'?duration(Math.round(n)):metric==='amount'?Math.round(n)+'mL':Number(n.toFixed(1))+'회'
const axisStep=(max,metric)=>{
  const scale=metric==='sleep'?60:metric==='amount'?50:1
  return Math.ceil(max/scale/2)*scale
}

function Average({title,stats,metric}){
  const {days,average}=metric==='amount'?stats.amount:stats.value
  return <div className="pt-average">
    <span>{title} <small>{span(stats.rows)}</small></span>
    <strong>{display(average,metric)}</strong>
    <small>{stats.rows.length?'집계 '+days+'일 / '+stats.rows.length+'일':'비교할 기간이 없어요'}</small>
  </div>
}

function ChangeSummary({current,previous,metric}){
  const key=metric==='amount'?'amount':'value'
  const a=current[key],b=previous[key]
  if(a.days<2||b.days<2)return null
  const scale=metric==='sleep'||metric==='amount'?1:10
  const delta=(Math.round(a.average*scale)-Math.round(b.average*scale))/scale
  const label=metric==='sleep'?'기록된 하루 평균 수면 시간이':metric==='amount'?'하루 평균 입력량이':'하루 평균 기록 횟수가'
  const description=metric==='sleep'?(delta>0?'길어요.':'짧아요.'):(delta>0?'많아요.':'적어요.')
  return <p className="pt-change">{label} 이전 기간과 {delta===0?'같아요.':<>비교해 <b>{display(Math.abs(delta),metric)}</b> {description}</>}</p>
}

function detail(row,type){
  if(!row.count)return '기록 없음'
  if(row.overlap)return '겹친 시간 확인 필요'
  if(row.incomplete)return '수면 시간 미입력'
  if(type==='feed')return row.count+'회 · '+(row.amount===null?'양 미입력':(row.partial?'일부 ':'')+row.amount+'mL')
  return display(row.value,type)
}

function DailyChart({rows,type,metric,change}){
  const [chosen,pick]=useState(rows.length-1)
  const index=Math.min(rows.length-1,chosen)
  const current=rows[index]
  if(!current)return null
  const field=metric==='amount'?'amount':'value'
  const max=Math.max(...rows.map(r=>r[field]??0))
  const step=axisStep(max,metric)
  const units=metric==='sleep'?'시간':metric==='amount'?'mL':'회'
  const tickValue=n=>metric==='sleep'?n/60:n
  const labelIndices=new Set(Array.from({length:Math.min(rows.length,rows.length<=7?7:5)},(_,i)=>
    Math.round(i*(rows.length-1)/(rows.length<=7?Math.max(1,rows.length-1):4))))
  return <>
    {max>0?<div className="pt-chart" role="group" aria-label={'날짜별 '+patternTypes[type].label+' 기록 ('+units+')'}>
      <div className="pt-axis" aria-hidden="true">{[2,1,0].map(n=><span key={n}>{tickValue(n*step)}</span>)}</div>
      <div className="pt-grid" style={{'--pt-days':rows.length}}>
        {rows.map((row,i)=>{
          const value=row[field]
          const issue=row.count&&value===null
          const label=formatDate(row.day)+' '+detail(row,type)
          return <button key={row.day} type="button" aria-label={label} aria-pressed={i===index} title={label} onClick={()=>pick(i)}>
            {value!==null?<i className={metric==='amount'&&row.partial?'pt-partial':''} style={{height:(value/(2*step)*100)+'%'}}/>:
              <i className={issue?'pt-issue':'pt-blank'}/>}
            {labelIndices.has(i)&&<span aria-hidden="true">{short(row.day)}</span>}
          </button>
        })}
      </div>
    </div>:<div className="pt-empty">
      <ChartNoAxesColumn size={29} aria-hidden="true"/>
      {!rows.some(r=>r.count)?'이 기간에 남긴 '+patternTypes[type].label+' 기록이 없어요.':
        metric==='amount'?'먹은 양을 입력하면 그래프에 표시돼요.':'잠든 시각과 수면 시간을 확인해 주세요.'}
    </div>}
    <div className="pt-inspect">
      <button type="button" aria-label="앞 날짜 살펴보기" disabled={!index} onClick={()=>pick(index-1)}><ChevronLeft size={17}/></button>
      <div aria-live="polite"><b>{short(current.day)}</b> {detail(current,type)}</div>
      <button type="button" aria-label="다음 날짜 살펴보기" disabled={index===rows.length-1} onClick={()=>pick(index+1)}><ChevronRight size={17}/></button>
      <button className="pt-open" type="button" onClick={()=>change(current.day)}>이날 기록 보기<ChevronRight size={15}/></button>
    </div>
  </>
}

function Coverage({stats,previous,type,metric}){
  const missing=stats.rows.length-stats.recorded
  const validDays=metric==='amount'?stats.amount.days:stats.value.days
  const excluded=stats.recorded-validDays
  const feedInfo=s=>s.logs?s.logs+'건 중 '+s.measured+'건에 양 입력':'기록 없음'
  return <div className="pt-coverage">
    <small>기록한 날만 평균에 반영해요.{missing>0?' 이번 기간에 기록이 없는 날은 '+missing+'일이에요.':''}</small>
    {validDays>0&&(missing>0||excluded>0)&&<small className="pt-legend">
      {missing>0&&<span><i className="pt-blank"/>기록 없음</span>}
      {excluded>0&&<span><i className="pt-issue"/>{metric==='amount'?'양 미입력':'수면 시간 확인 필요'}</span>}
    </small>}
    {type==='sleep'&&<small>밤잠은 일어난 날에 합산해요. 시간 누락이나 겹침이 있는 날은 제외해요.
      {(stats.skipped>0||previous.skipped>0)&&' 이번 '+stats.skipped+'일, 이전 '+previous.skipped+'일 제외.'}</small>}
    {type==='feed'&&<>
      <small>이번 기간 {feedInfo(stats)} · 이전 기간 {feedInfo(previous)}</small>
      <small>양을 적은 날의 입력량만 합산해 평균을 내요. 실제 섭취량과 다를 수 있어요.
        {metric==='amount'&&stats.rows.some(r=>r.partial&&r.measured)&&' 일부만 입력한 날은 빗금으로 표시해요.'}</small>
    </>}
  </div>
}

function Insights({type,stats,m,advise}){
  const {topic}=patternTypes[type]
  const {peak,peakHours,hours}=stats
  const clock=type==='sleep'?'잠든':'기록한'
  const hourName=h=>pad(h)+'시'
  const repeated=peakHours.slice(0,2).map(h=>hourName(h)+'대').join(', ')+(peakHours.length>2?' 외 '+(peakHours.length-2)+'개 시간대':'')
  return <aside className="card pt-insights">
    <h3><Clock3 size={19} aria-hidden="true"/>{clock} 시간대</h3>
    {peakHours.length?<p><b>{repeated}</b>에 {peakHours.length>1?'각각 ':''}{peak}일 동안 기록이 있어요.</p>:
      <p>{stats.value.days<2?'여러 날 기록하면 자주 '+clock+' 시간대를 볼 수 있어요.':'여러 날 겹쳐서 '+clock+' 시간대가 아직 없어요.'}</p>}
    {peak>0&&<div className="pt-hours">
      <div>{hours.map((n,h)=><i key={h} title={hourName(h)+'대 · '+n+'일'} style={n?{background:'var(--pt-bar)',opacity:.3+.7*n/peak}:undefined}/>)}</div>
      <div>{['0시','6시','12시','18시','24시'].map(t=><small key={t}>{t}</small>)}</div>
      <small>진할수록 해당 시간대에 기록한 날이 많아요.</small>
    </div>}
    <h3><Lightbulb size={19} aria-hidden="true"/>다음 기록 팁</h3>
    <p>{trackingTip(type,stats)}</p>
    {type==='sleep'&&m>=0&&m<=59&&<div className="pt-who">
      <a href={sleepURL} target="_blank" rel="noreferrer">WHO 수면 가이드 <ArrowUpRight size={14}/></a>
      <p>이 월령의 참고 범위는 낮잠을 포함해 하루 {rangeOf(m).join('~')}시간이에요. 하루 전체를 기록했을 때만 참고해 주세요.</p>
    </div>}
    {advise&&<div className="pt-ai">
      <button type="button" className="tint" onClick={()=>advise(topic)}><Sparkles size={17}/>AI에게 물어보기</button>
      <small>그래프 기간과 관계없이 {stats.rows.length?short(stats.rows.at(-1).day)+'까지 ':''}7일간의 기록 요약을 사용해요.</small>
    </div>}
  </aside>
}

export function Patterns({entries,day,birth,m,change,advise}){
  const [period,setPeriod]=useState(7)
  const [type,setType]=useState('sleep')
  const [amount,showAmount]=useState(false)
  const metric=type==='feed'&&amount?'amount':type
  const {current,previous}=useMemo(()=>patternStats({entries,day,birth,type,period}),[entries,day,birth,type,period])
  const heading=metric==='sleep'?'하루 평균 수면':metric==='amount'?'하루 평균 입력량':'하루 평균 횟수'
  return <section className={'patterns pt-'+type} aria-label="패턴과 통계">
    <div className="card pt-main">
      <header>
        <h2>기록 패턴{entries.some(r=>r.example)&&<span className="sample">예시</span>}</h2>
        <div role="group" aria-label="분석 기간" className="pt-switch">
          {[7,14,30].map(n=><button type="button" key={n} onClick={()=>setPeriod(n)} aria-pressed={period===n}>{n}일</button>)}
        </div>
      </header>
      <div role="group" aria-label="기록 유형" className="pt-categories">
        {Object.entries(patternTypes).map(([key,{label}])=><button key={key} type="button" aria-pressed={type===key}
          onClick={()=>{setType(key);showAmount(false)}}><Spot type={key}/>{label}</button>)}
      </div>
      <div className="pt-heading">
        <h3>{heading} <small>({metric==='sleep'?'시간':metric==='amount'?'mL':'회'})</small></h3>
        {type==='feed'&&<div role="group" aria-label="수유·식사 기준" className="pt-switch">
          <button type="button" aria-pressed={!amount} onClick={()=>showAmount(false)}>횟수</button>
          <button type="button" aria-pressed={amount} onClick={()=>showAmount(true)}>입력량</button>
        </div>}
      </div>
      <div className="pt-averages">
        <Average title="이번 기간" stats={current} metric={metric}/>
        <Average title="이전 기간" stats={previous} metric={metric}/>
      </div>
      <ChangeSummary {...{current,previous,metric}}/>
      <DailyChart key={day+period+type} rows={current.rows} {...{type,metric,change}}/>
      <Coverage stats={current} {...{previous,type,metric}}/>
    </div>
    <Insights {...{type,m,advise}} stats={current}/>
  </section>
}

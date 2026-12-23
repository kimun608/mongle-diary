import React,{useMemo,useState} from 'react'
import {ChevronLeft,ChevronRight,ExternalLink,Lightbulb} from 'lucide-react'
import {age} from './journal.js'
import {growthChange} from './growth.js'
import {ageDays,centilePlot,measureRanks,rankLabel} from './percentiles.js'
import {WHO_LAST_DAY,WHO_STANDING_DAY,whoLms} from './who-lms.js'
import './centiles.css'

const names={girls:'여아',boys:'남아'}
const sexes=Object.keys(names)
const base='https://www.who.int/tools/child-growth-standards/standards/'
const sources={weight:'weight-for-age',head:'head-circumference-for-age',height:'length-height-for-age'}
const dateLabel=day=>day.replaceAll('-','.')
function ageText(birth,day){
  const {months,days}=age(birth,day)
  if(!months&&!days)return '출생 시'
  return '생후 '+[months?months+'개월':'',days?days+'일':''].filter(Boolean).join(' ')
}

function readPreference(key){
  try{
    const stored=localStorage.getItem(key)
    return sexes.includes(stored)?stored:''
  }catch{return ''}
}

function trace(points){
  return points.map(({x,y})=>x.toFixed(3)+','+y.toFixed(3)).join(' ')
}

function Graph({chart,metric,sex,ranks,index,choose}){
  const {rows,paths,labels,transition,avg,xticks,yticks}=chart
  const current=rows[index]
  const single=!!sex
  const values=[]
  for(const row of rows){
    if(row.y===null){values.push([]);continue}
    if(!values.length)values.push([])
    values.at(-1).push(row)
  }
  function pick(event){
    if(event.target.closest('button'))return
    const rect=event.currentTarget.getBoundingClientRect()
    const dx=event.clientX-rect.left,dy=event.clientY-rect.top
    let best=Infinity,match=-1
    rows.forEach(({x,y},i)=>{
      if(y===null)return
      const d=Math.hypot(x/100*rect.width-dx,y/100*rect.height-dy)
      if(d<best){best=d;match=i}
    })
    if(match>=0)choose(match)
  }
  return <div className={'pct-canvas'+(ranks?' ranks':'')+(single?' single':'')}>
    <div className="growth-plot" role="group" aria-label={metric.label+(ranks?' 백분위 추이':' 측정값 추이')} onClick={pick}>
      {yticks.map(({value,top})=><div className="pct-tick" style={{top:top+'%'}} key={value} aria-hidden="true"><span>{value}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {single&&paths.filter(p=>p.p===85).map(high=>{
          const low=paths.find(p=>p.p===15&&p.phase===high.phase)
          return <polygon key={high.phase} points={trace([...high.points,...low.points.slice().reverse()])}/>
        })}
        {paths.map(line=><polyline key={line.sex+line.phase+'-'+line.p} vectorEffect="non-scaling-stroke"
          className={'ref-line '+line.sex+' p'+line.p} points={trace(line.points)}/>)}
        {!ranks&&transition!==null&&<line x1={transition} x2={transition} y1="0" y2="100" className="pct-break" vectorEffect="non-scaling-stroke"/>}
        {ranks&&avg&&<line className="rank-average" x1="0" x2="100" y1={100-avg.rank} y2={100-avg.rank} vectorEffect="non-scaling-stroke"/>}
        {values.map((line,i)=>line.length>1&&<polyline className="kid-line" key={i} vectorEffect="non-scaling-stroke" points={trace(line)}/>)}
        {current.y!==null&&<line x1={current.x} x2={current.x} y1={current.y} y2="100" className="pct-hair" vectorEffect="non-scaling-stroke"/>}
      </svg>
      {labels.length>0&&<svg className="label-guides" viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true">
        {labels.map(label=><line key={label.sex+label.p} x1="0" y1={label.y} x2="9" y2={label.top} vectorEffect="non-scaling-stroke"/>)}
      </svg>}
      {labels.map(label=><span className={'centile-label '+label.sex+' p'+label.p} key={label.sex+label.p}
        style={{top:label.top+'%'}}>{single?'P'+label.p:names[label.sex]}</span>)}
      {rows.map(({x,y,record,value},i)=>y!==null&&<button type="button" key={record.id} onClick={()=>choose(i)}
        className="pct-point" style={{left:x+'%',top:y+'%'}} aria-pressed={index===i}
        aria-label={dateLabel(record.day)+' '+record.time+' '+value+metric.unit+(sex?' '+rankLabel(rows[i][sex]):'')}/>)}
      <div className="pct-age" aria-hidden="true">{xticks.map(({x,label})=><span key={label} style={{left:x+'%'}}>{label}</span>)}</div>
    </div>
  </div>
}

function PercentileInfo({reading,sex,value,unit}){
  if(!reading)return <p>이 측정일은 WHO 기준표의 연령 범위를 벗어나 측정값만 표시해요.</p>
  if(reading.tail)return <p>정확한 백분위 표시 범위를 벗어나 평균에서 제외했어요. 입력한 수치와 단위를 확인해 주세요.</p>
  const position=Number(reading.rank.toFixed(1))
  return <p>같은 나이 {names[sex]}의 약 {position}%가 {value}{unit} 이하예요.</p>
}

function Guide({metric,day,birth}){
  const days=ageDays(birth,day)
  const eligible=days>=0&&days<=WHO_LAST_DAY
  return <aside className="growth-guide">
    <h3><Lightbulb size={17}/>{metric.label} 기록 팁</h3>
    <p>{metric.advice}</p>
    <div className="growth-reference">
      {eligible&&<>
        <small>{ageText(birth,day)} WHO 중앙값 · 50백분위</small>
        <div>{sexes.map(sex=><span key={sex}>{names[sex]} <b>{whoLms(metric.key,sex,days).m.toFixed(1)}{metric.unit}</b></span>)}</div>
      </>}
      <p>{eligible&&metric.key==='height'&&(days<WHO_STANDING_DAY?'누워서 잰 길이 기준이에요. ':'서서 잰 키 기준이에요. ')}
        WHO 기준선은 생후 {WHO_LAST_DAY.toLocaleString('ko-KR')}일까지 표시해요. P50은 50백분위로 또래의 중앙값이에요. 한 번의 수치보다 성장 흐름을 살펴보세요.</p>
      <a href={base+sources[metric.key]} target="_blank" rel="noopener noreferrer">WHO {metric.label} 성장도표 보기<ExternalLink size={14}/></a>
    </div>
  </aside>
}

export function useGrowthSex(account){
  const storage='mongle-growth-chart-v1:'+(account?.uid||account?.id||'local')+':'+(account?.partnerUid||'solo')
  const [sex,setSex]=useState(()=>readPreference(storage))
  function select(next){
    setSex(next)
    try{
      if(next)localStorage.setItem(storage,next)
      else localStorage.removeItem(storage)
    }catch{}
  }
  return [sex,select]
}

export function GrowthChart({metric,records,day,birth,sex,select,change}){
  const {key,label,unit}=metric
  const [view,setView]=useState('value')
  const [pinned,pin]=useState('')
  const points=useMemo(()=>measureRanks(records,key,birth),[records,key,birth])
  const rankable=!!sex&&points.some(point=>Number.isFinite(point[sex]?.rank))
  const ranks=rankable&&view==='rank'
  const chart=useMemo(()=>centilePlot(points,key,sex,ranks),[points,key,sex,ranks])
  const index=Math.max(0,points.findIndex(p=>p.record.id===pinned))
  const active=points[index]
  const delta=growthChange(records,key)
  function choose(i){pin(points[i].record.id)}
  if(!active)return <>
    <div className="growth-empty"><strong>아직 {label} 기록이 없어요</strong>
      <p>‘성장 기록’에 {label} 측정값을 넣으면<br/>또래 백분위와 변화를 볼 수 있어요.</p></div>
    <Guide {...{metric,day,birth}}/>
  </>
  const {record}=active
  const selected=active[sex]
  const supported=!!active.girls
  return <div className="growth-trend">
    <div className="growth-delta">
      <h3>{label} 변화 <small>({unit})</small></h3>
      <span>{delta===null?'첫 측정이에요':<>최근 두 측정 차이 <b>{delta===0?'변화 없음':(delta>0?'+':'')+delta+unit}</b></>}</span>
    </div>
    <div className="growth-sex" role="group" aria-label="WHO 성장도표 기준">
      {sexes.map(ref=><button key={ref} type="button" aria-pressed={sex===ref} aria-label={names[ref]+' 기준'}
        className={ref} onClick={()=>select(ref)}>
        <span>{names[ref]} 기준</span>
        <b>{supported?rankLabel(active[ref]):'—'}</b>
      </button>)}
    </div>
    {!sex?<p className="pct-invite">{supported?'여아 또는 남아를 누르면 백분위 곡선을 볼 수 있어요.':'이 측정일은 WHO 기준표의 연령 범위 밖이에요.'}</p>:
      <div className="pct-views">
        <div role="group" aria-label="성장 그래프 종류">
          <button type="button" aria-pressed={!ranks} onClick={()=>setView('value')}>측정값 추이</button>
          <button type="button" aria-pressed={ranks} disabled={!rankable} onClick={()=>setView('rank')}>백분위 추이</button>
        </div>
        <button type="button" onClick={()=>{setView('value');select('')}}>둘 다 보기</button>
      </div>}
    <div className="pct-legend">
      <span className="kid-key">{ranks?'아이 백분위':label+' ('+unit+')'}</span>
      {ranks?<span className="avg-key">{chart.avg.count}회 평균 <b>{rankLabel(chart.avg)}</b></span>:
        chart.paths.length>0&&(sex?<><span className="mid-key">WHO 중앙값</span><span className="band-key">15~85백분위</span></>:
          sexes.map(ref=><span className={ref+'-key'} key={ref}>{names[ref]} 중앙값</span>))}
    </div>
    <Graph {...{chart,metric,sex,ranks,index,choose}}/>
    {!ranks&&chart.transition!==null&&<p className="pct-posture">생후 731일부터 누운 길이에서 선 키로 기준이 바뀌어요.</p>}
    <div className="pct-readout" aria-live="polite" aria-atomic="true">
      <div className="pct-nav">
        <button type="button" aria-label="이전 측정" disabled={index>=points.length-1} onClick={()=>choose(index+1)}><ChevronLeft size={20}/></button>
        <div><time>{dateLabel(record.day)} · {record.time}</time>
          <strong>{active.value}{unit}{selected&&<> · <em>{rankLabel(selected)}</em></>}</strong>
        </div>
        <button type="button" aria-label="다음 측정" disabled={!index} onClick={()=>choose(index-1)}><ChevronRight size={20}/></button>
      </div>
      {sex?<PercentileInfo reading={selected} sex={sex} value={active.value} unit={unit}/>:<p>{supported?'측정일의 생후 일수로 두 기준을 비교했어요.':'이 시기에는 측정값만 표시해요.'}</p>}
    </div>
    <div className="growth-period">
      <span>측정 {records.length}회 · {ageText(birth,record.day)}</span>
      <button type="button" className="link purple" onClick={()=>change(record.day)}
        aria-label={dateLabel(record.day)+' 측정일로 이동'}>이날 기록 보기<ChevronRight size={14}/></button>
    </div>
    <Guide metric={metric} day={record.day} birth={birth}/>
  </div>
}

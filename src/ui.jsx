import React, {useRef, useEffect, useState} from 'react'
import {X, ChevronLeft, ChevronRight, CalendarDays, Check, NotebookPen, Sparkles, Info, MessageCircleMore, ArrowRight, Mic, PencilLine, Plus, Ellipsis, Sprout} from 'lucide-react'
import {formatDate,shift,days,shiftMonths,localDate,recordsFor,types, asTime,minutesAt,duration,rollOver,feedback,totals,getStage, stageLabel} from './journal.js'
import {feedLabel} from './quick.js'
import {observationTitle} from './parse.js'
import {growthTitle} from './growth.js'
import {EntryAuthor,entryAuthorText} from './EntryAuthor.jsx'
import bear from './mongle.webp'

export function Logo() {
  return <svg className="brandmark" aria-hidden="true" viewBox="0 0 48 42">
    <path fill="#8671f7" d="M5 17C-3 3 12 -1 17 6Q24 3 31 6C37 -1 51 4 43 17Q47 24 43 31C39 41 9 42 4 31Q1 24 5 17"/>
    <g fill="#382f60"><ellipse cx="15.7" cy="21" rx="1.85" ry="2.4"/><ellipse cx="32.3" cy="21" rx="1.85" ry="2.4"/></g>
    <ellipse fill="white" cx="24" cy="26.4" rx="7.4" ry="5.6"/>
    <path fill="#392c62" d="M21.5 24C21.5 22 26.5 22 26.5 24Q24 28 21.5 24"/>
    <path d="M24 25v2q-2 3 -4 0m4 0q2 3 4 0" stroke="#392c62" strokeLinecap="round" fill="none" strokeWidth="1.3"/>
    <g fill="#fdb7d6"><ellipse cx="11.8" cy="26" rx="3" ry="2"/><ellipse cx="36.2" cy="26" rx="3" ry="2"/></g>
  </svg>
}

export function Modal({title,children,close,cls='',heading}) {
  const ref=useRef(null)
  useEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog className={cls} ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="modal-body"><header className="modal-top">{heading||<h2>{title}</h2>}
    <button aria-label="닫기" className="icon-btn" onClick={close}><X/></button></header>
    {children}</div>
  </dialog>
}

export function DateBar({day, now, birth, change, open}) {
  return <div className="date-bar">
    <button aria-label="이전 날" className="icon-btn" disabled={day<=birth} onClick={()=>change(shift(day,-1))}><ChevronLeft/></button>
    <button className="day" onClick={open}><CalendarDays size={19}/>{formatDate(day)}</button>
    <button aria-label="다음 날" className="icon-btn" disabled={day>=now} onClick={()=>change(shift(day,1))}><ChevronRight/></button>
    <button className="today" onClick={()=>change(now)}>오늘</button>
  </div>
}
export function Calendar({day,birth,now,entries,change,close}) {
  const [month,set]=useState(day.slice(0,7)+'-01')
  const date=localDate(month)
  const count=localDate(shift(shiftMonths(month,1),-1)).getDate()
  const marked=new Set(entries.map(e=>e.day))
  return <Modal title="날짜 선택" close={close} cls="calendar">
    <div className="row between">
      <button className="icon-btn" aria-label="이전 달" disabled={month<=birth} onClick={()=>set(shiftMonths(month,-1))}><ChevronLeft/></button>
      <h3>{date.getFullYear()}년 {date.getMonth()+1}월</h3>
      <button className="icon-btn" aria-label="다음 달" disabled={shiftMonths(month,1)>now} onClick={()=>set(shiftMonths(month,1))}><ChevronRight/></button>
    </div>
    <div className="days">{days.split('').map(d=><small key={d}>{d}</small>)}
      {Array.from({length:date.getDay()},(_,i)=><span key={'p'+i}/>)}
      {Array.from({length:count},(_,i)=>{
        const k=shift(month,i)
        return <button key={k} aria-label={formatDate(k)+(marked.has(k)?' 기록 있음':'')} disabled={k<birth||k>now} className={(k===day?'selected ':'')+(marked.has(k)?'marked':'')} onClick={()=>change(k)}>{i+1}</button>
      })}</div>
    <button onClick={()=>change(now)} className="tint full">오늘로 이동</button>
  </Modal>
}

export function Hero({open,isToday,entries,demo}) {
  const latest=!demo&&entries.find(e=>e.type==='feed')
  return <section className="hero">
    <div className="hero-copy">
      <h2>{latest?'마지막 '+feedLabel(latest)+' '+latest.time:'한마디로 기록해요'}</h2>
      <p>{latest?(latest.ml?latest.ml+'mL · ':'')+(isToday?'오늘':'이날')+' 수유·식사 '+entries.filter(e=>e.type==='feed').length+'회':'“오후 두 시에 분유 120밀리 먹었어”'}</p>
      <div className="hero-actions">
        <button className="primary voice" aria-label="말로 기록하기" onClick={()=>open('voice')}><Mic size={22}/>말로 기록하기
          <span className="wave" aria-hidden="true">{[5,11,18,10,24,16,8,14,6].map((n,i)=><i key={i} style={{height:n}} />)}</span>
        </button>
        <button className="secondary" aria-label="직접 입력" title="직접 입력" onClick={()=>open('write')}><PencilLine size={19}/><span>직접 입력</span></button>
      </div>
    </div>
    <div className="sky" aria-hidden="true">
      <svg className="sky-line" viewBox="0 0 650 250" preserveAspectRatio="none">
        <path d="M4 195 Q132 190 142 110C146 63 81 79 119 122S290 123 345 117S534 268 659 84" stroke="white" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="2 8"/>
      </svg>
      {[1,2,3,4,5,6].map(n=><i key={n} className={'glint g'+n}/>)}
      <img className="bear" alt="" src={bear}/>
    </div>
  </section>
}
export function Spot({type}) {
  return type==='note' ? <NotebookPen className="note-icon"/> : <span aria-hidden="true" className={'spot '+type}/>
}
export function Summary({entries,select,m}) {
  const sum=totals(entries)
  return <section className="summary" aria-label="기록 요약">
    {['sleep','feed','diaper','play'].map(t=>
      <button key={t} className={'card stat '+t} onClick={()=>select(t)}>
        <span className="medallion"><Spot type={t}/></span>
        <div className="stat-text">
          <span>{t==='sleep'?'총 수면':t==='feed'&&m>=12?'수유·식사':types[t]}</span>
          <strong>{t==='sleep' ? (sum.overlap?<small>중복 확인</small>:sum.minutes ? <>{!!Math.floor(sum.minutes/60)&&<>{Math.floor(sum.minutes/60)}<small>시간</small></>}{!!(sum.minutes%60)&&<>{sum.minutes%60}<small>분</small></>}</>:sum.sleep?<small>시간 미입력</small>:<>0<small>분</small></>) :
            <>{sum[t]}<small>회</small></>}</strong>
        </div><ChevronRight className="stat-chevron" size={18}/>
      </button>)}
  </section>
}

export function eventTitle(e) {
  if(e.growth)return growthTitle(e)
  if(e.type==='sleep') return (e.nap?'낮잠':'밤잠')+(e.minutes?' · '+duration(e.minutes):e.timing?' 시작':'')
  if(e.type==='feed') return feedLabel(e)+(e.ml?' · '+e.ml+'mL':'')
  if(e.type==='diaper') return '기저귀 교체'
  if(e.type==='play'&&e.text) return observationTitle(e.text)||types.play
  return types[e.type]
}
export function Timeline({entries,edit,all,open,heading,subtitle,account}) {
  return <section className="card panel timeline">
    <header className="panel-title"><h2>{heading}</h2>
      {all?<button className="link" onClick={all}>전체 보기<ChevronRight size={16}/></button>:
      <button className="link purple" onClick={()=>open('write')}><Plus size={16}/>기록 추가</button>}
    </header>
    {subtitle && <p className="hint">{subtitle}</p>}
    {!entries.length && <div className="empty"><NotebookPen/><h3>아직 기록이 없어요</h3><p>위에서 항목을 누르면 바로 기록돼요.</p></div>}
    <div className="events">{entries.map(e=><button key={e.id} className={'event '+e.type} onClick={()=>edit(e)}
      aria-label={eventTitle(e)+' 기록 보기'} aria-description={entryAuthorText(e,account)}>
      <time>{rollOver(e)?'전날 ':''}{e.time}</time>
      <span className="thread"><i/></span>
      <span className="mini"><Spot type={e.type}/></span>
      <div className="event-copy">
        <span className="event-heading"><b>{eventTitle(e)}</b><EntryAuthor entry={e} account={account}/></span>
        <p>{e.type==='sleep' && !!e.minutes && <span>{e.time} ~ {asTime(minutesAt(e.time)+e.minutes)}{e.text?'  ·  ':''}</span>}{e.text}</p>
      </div>
      {e.type==='feed'&&feedLabel(e)==='분유'&&!e.ml?<span className="fill-ml">양 입력</span>:<ChevronRight size={18} className="more"/>}
    </button>)}</div>
  </section>
}

export function Feedback({entries,m,checks,open,advise,recent=[]}) {
  const tips=feedback(entries,m,checks,recent)
  return <section className={'card panel feedback'+(recent.length?' result':'')}>
    <header className="panel-title"><h2><Sparkles className="spark" size={23} fill="currentColor"/>몽글이의 피드백</h2>
      <button onClick={()=>open('info')} aria-label="피드백 기준" className="icon-btn"><Info size={18}/></button>
    </header>
    {tips.map(([title,body],i)=><div className="tip" key={title}>
      <h3><span className={i===0?'tip-mark':'tip-mark gold'}>{i===0?<Check size={13} strokeWidth={3.2}/>:<Sparkles size={13} />}</span>{title}</h3>
      <p>{body}</p></div>)}
    {advise&&!recent.length&&<button onClick={()=>advise('종합')} className="primary full advice-cta"><Sparkles size={17}/>AI 맞춤 추천</button>}
    <button onClick={()=>open('chat')} className="tint full"><MessageCircleMore size={18}/>몽글이에게 물어보기<ArrowRight size={17}/></button>
  </section>
}
export function GrowthCard({months, checks, go}) {
  const stage=getStage(months)
  return <section className="card panel small-guide">
    <header className="panel-title"><h2><Sprout size={22}/>{stageLabel(stage.months)} 성장 체크</h2>
      <button className="link" onClick={go}>가이드 보기 <ChevronRight size={16}/></button></header>
    <div className="row between"><p>{stage.title}</p><strong>{checks.length}<span> / {stage.items.length}</span></strong></div>
    <div className="progress"><i style={{width:checks.length/stage.items.length*100+'%'}}/></div>
  </section>
}

export function Week({entries,day,birth,change,filter}) {
  const data=Array.from({length:7},(_,i)=>{
    const k=shift(day,i-6)
    const sum=totals(recordsFor(entries,k))
    const naps=filter==='sleep'||filter==='all'
    const valid=naps?sum.sleep&&!sum.overlap&&!sum.incomplete&&sum.minutes<=1440:sum[filter]>0
    const value=valid ? naps?sum.minutes:sum[filter]:null
    const valLabel=valid ? naps?duration(value):value+'회':(sum.overlap||sum.incomplete)&&naps?'확인 필요':'기록 없음'
    return {k,value,valLabel,naps}
  })
  const max=Math.max(1,...data.map(x=>x.value||0))
  const selected=data.at(-1)
  return <section className="card panel week">
    <div className="panel-title"><h2>최근 7일 {selected.naps?'수면':types[filter]}</h2><small>{selected.valLabel}</small></div>
    <div className="bars">{data.map(({k,value,valLabel,naps})=>{
      const d=localDate(k)
      return <button key={k} title={formatDate(k)+' '+valLabel} aria-label={formatDate(k)+' '+valLabel} disabled={k<birth} onClick={()=>change(k)}>
        <strong>{value===null?'–':naps?(value===1440?'24:00':asTime(value)):value}</strong>
        <div><i style={{height:value?Math.max(4,value/max*100)+'%':'0'}}/></div>
        <small>{d.getMonth()+1}/{d.getDate()}</small>
      </button>
    })}</div>
    <p className="hint">{selected.naps?'수면은 시간과 분으로 표시해요. 시간이 누락되거나 중복된 날은 비교에서 제외해요.':'기록한 횟수를 표시해요.'} 날짜를 누르면 그날의 기록을 볼 수 있어요.</p>
  </section>
}

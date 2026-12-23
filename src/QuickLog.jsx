import React,{useState} from 'react'
import {Adjuster} from './Adjuster.jsx'
import {indexedDay} from './clock-change.js'
import {Blocks, Heart, Soup, MoonStar, History, Pencil, Zap,Sunrise} from 'lucide-react'
import {quickOptions,wakeNow} from './quick.js'
import {asTime,minutesAt,rollOver,duration,today,startDay} from './journal.js'
import './quick-log.css'

function Bottle(){
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    <g transform="rotate(28 12 12)">
      <path d="M8 6q0-1.7 2.1-2V3a1.9 1.9 0 1 1 3.8 0v1Q16 4.3 16 6"/>
      <rect x="6.3" y="6" width="11.4" height="3.4" rx="1.4"/>
      <path d="M8 9.5 6.7 12v7.5A2.5 2.5 0 0 0 9.2 22h5.6a2.5 2.5 0 0 0 2.5-2.5V12L16 9.5M7 14h4m-4 3.5h2.5"/>
    </g>
  </svg>
}
function Diaper(){
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 5h18l.7 4c.6 6.7-3.4 11-9.7 11S1.7 15.7 2.3 9zM2.4 9H7V7M21.6 9H17V7M2.6 12.5c4.8.1 7.4 3 7.8 7.2m11-7.2c-4.8.1-7.4 3-7.8 7.2"/>
  </svg>
}

const icons={formula:Bottle,breast:Heart,meal:Soup,diaper:Diaper,sleep:MoonStar,play:Blocks}
export function QuickLog({pick,busy,sleep}){
  return <section className="quick-log card" aria-label="빠른 기록">
    <h2><Zap size={17} fill="currentColor" aria-hidden="true"/>빠른 기록</h2>
    <div>{quickOptions.map(option=>{
      const wake=option.key==='sleep'&&sleep
      const Icon=wake?Sunrise:icons[option.key]
      return <button key={option.key} type="button" className={'quick-'+option.key} disabled={busy}
          onClick={()=>pick(option)}>
        <span aria-hidden="true"><Icon/></span>{wake?'기상':option.label}
      </button>
    })}</div>
  </section>
}

export function VolumeControl({item,change,last}){
  const ml=item.ml||0
  // Keep an expanded scale stable for the entire drag, even on the way down.
  const [limit,expand]=useState(()=>volumeLimit(ml))
  function volume(value){
    if(value>limit)expand(volumeLimit(value))
    change({ml:value})
  }
  const count=limit===300?5:3
  const marks=Array.from({length:count+1},(_,i)=>{
    const value=Math.round(limit*i/count)
    return {value,text:value,name:value?value+'mL':'양 비우기'}
  })
  return <div className="fast-amount measure">
    <div className="measure-head">
      <span>먹은 양</span>
      {last&&<button type="button" className="reuse" onClick={()=>volume(last.ml)}>
        <span><History size={14} aria-hidden="true"/>지난번 {last.ml}mL</span>
      </button>}
      <label className="readout">
        <input type="number" aria-label="먹은 양 (mL, 선택)" min="0" max="9999" inputMode="numeric"
          placeholder="입력" value={ml||''} onFocus={e=>e.target.select()} onChange={e=>volume(Number(e.target.value))}/>
        mL <Pencil size={14} aria-hidden="true"/>
      </label>
    </div>
    <Adjuster label="수유량 조절" value={ml} valueText={ml?ml+'밀리리터':'미입력'} max={limit}
      marks={marks} slide={volume} step={limit===9999?1:5}
      down={{label:'5mL 줄이기',run:ml>0?()=>volume(Math.max(0,ml-5)):undefined}}
      up={{label:'5mL 늘리기',run:ml<=9994?()=>volume(ml+5):undefined}}/>
  </div>
}

function volumeLimit(ml){
  return Math.min(9999,Math.max(1,Math.ceil(ml/300))*300)
}

export function Choices({values,selected,pick,label}){
  return <div className="quick-choices" role="group" aria-label={label}>
    {values.map(value=><button type="button" key={value} aria-pressed={value===selected} onClick={()=>pick(value)}>{value}</button>)}
  </div>
}

function WakeButton({item,birth,now,change}){
  return <button type="button" className="reuse" disabled={!wakeNow(item,birth,now)}
    onClick={()=>{const next=wakeNow(item,birth,today());if(next)change(next)}}><span>지금 일어남</span></button>
}

function SleepDuration({item,birth,now,change}){
  const {minutes,time,nap}=item
  const [limit,expand]=useState(()=>minutes>720?1440:!nap||minutes>240?720:240)
  const max=nap?limit:Math.max(limit,720)
  function length(value){
    if(value>limit)expand(value>720?1440:720)
    change({minutes:value,day:indexedDay({...item,minutes:value},startDay(item))})
  }
  const marks=Array.from({length:5},(_,i)=>{
    const value=max*i/4
    return {value,text:value?duration(value):'0',name:value?duration(value):'수면 길이 비우기'}
  })
  return <div className="fast-duration measure">
    <div className="measure-head">
      <span>수면 시간</span>
      <WakeButton {...{item,birth,now}} change={next=>length(next.minutes)}/>
      <div className="readout">
        <label><input type="number" aria-label="수면 시간" min="0" max="24" inputMode="numeric" value={Math.floor(minutes/60)||''} placeholder="0"
          onFocus={e=>e.target.select()} onChange={e=>length(Number(e.target.value)*60+minutes%60)}/>시간</label>
        <label><input type="number" aria-label="수면 분" min="0" max="59" inputMode="numeric" value={minutes%60||''} placeholder="0"
          onFocus={e=>e.target.select()} onChange={e=>length(Math.floor(minutes/60)*60+Number(e.target.value))}/>분</label>
      </div>
    </div>
    <Adjuster label="수면 길이 조절" value={minutes} valueText={duration(minutes)} slide={length} marks={marks} max={max}
      down={{label:'수면 5분 줄이기',run:minutes>0?()=>length(Math.max(0,minutes-5)):undefined}}
      up={{label:'수면 5분 늘리기',run:minutes<=1435?()=>length(minutes+5):undefined}}/>
    <small>{minutes&&time?time+' → '+(rollOver(item)?'다음 날 ':'')+asTime(minutesAt(time)+minutes)+' 기상 · '+duration(minutes):'잠든 시각만 저장하고 깬 뒤 수면 시간을 추가할 수 있어요.'}</small>
  </div>
}

export function QuickDetails({item,option,change,last,birth,now}){
  if(option.key==='formula')return <VolumeControl {...{item,change,last}}/>
  if(option.key==='meal')return <Choices label="식사 종류" values={['이유식','식사','간식']} selected={item.feedKind} pick={feedKind=>change({feedKind})}/>
  if(option.key==='sleep')return <>
    <Choices label="잠 종류" values={['낮잠','밤잠']} selected={item.nap?'낮잠':'밤잠'} pick={kind=>change({nap:kind==='낮잠'})}/>
    <SleepDuration {...{item,birth,now,change}}/>
  </>
  const choices={
    breast:['왼쪽','오른쪽','양쪽'],
    diaper:['소변','대변','둘 다'],
    play:['터미타임','책 읽기','까꿍','산책'],
  }
  return <Choices label={option.label+' 세부 기록'} values={choices[option.key]} selected={item.quickChoice}
    pick={value=>change({quickChoice:item.quickChoice===value?'':value})}/>
}

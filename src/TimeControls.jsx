import React,{useState} from 'react'
import {CalendarDays,ChevronDown,Clock3} from 'lucide-react'
import {formatDate,startDay,shift} from './journal.js'
import {clockNow,clockWindow,shiftClock,indexedDay} from './clock-change.js'
import {Adjuster} from './Adjuster.jsx'
import './time-controls.css'

function dayText(day,now){
  if(!day)return '날짜 선택'
  const prefix=day===now?'오늘 · ':day===shift(now,-1)?'어제 · ':''
  const full=formatDate(day)
  return prefix+(day.slice(0,4)===now.slice(0,4)?full.replace(/^\d+년 /,''):full)
}

function Picker({label,children,...props}){
  return <label className={'native-picker pick-'+props.type}>
    <span aria-hidden="true">{children}<ChevronDown size={16}/></span>
    <input {...props} aria-label={label} required/>
  </label>
}

export function TimeControls({item,birth,now,change}) {
  const {day,time,type,minutes}=item
  const sleep=type==='sleep'
  const date=startDay(item)
  const label=sleep?'잠든 시각':'기록 시각'
  const dateLabel=sleep?'잠든 날짜':'기록 날짜'
  const current=clockNow(item,birth)
  // Only changes made on this rail keep the original window. A day picker,
  // a duration change or "now" establishes a new reference point.
  const [move,setMove]=useState(null)
  const same=move&&move.day===day&&move.time===time&&move.base.type===type&&move.base.minutes===minutes
  const base=same?move.base:item
  const offset=same?move.offset:0
  const bounds=clockWindow(base,birth,now)
  const {min,max}=bounds||{min:0,max:0}
  function direct(patch){
    setMove(null)
    if(patch)change(patch)
  }
  function slide(delta){
    const patch=shiftClock(base,delta,birth,now)
    if(!patch)return
    if(delta<min||delta>max){direct(patch);return}
    setMove({base,...patch,offset:delta})
    change(patch)
  }
  const marks=bounds&&min<max?[min,Math.round((min+max)/2),max].filter((n,i,all)=>!i||n!==all[i-1]).map(n=>{
    const point=shiftClock(base,n,birth,now)
    return {value:n,text:point.time,name:label+' '+point.time+' 선택'}
  }):[]
  return <div className="time-controls measure">
    <div className="measure-head">
      <span>{label}</span>
      <button className="reuse" type="button" disabled={!current} onClick={()=>direct(clockNow(item,birth))}>
        <span><Clock3 size={14} aria-hidden="true"/>지금</span>
      </button>
      <div className="readout">
        <Picker type="time" label={label} value={time} onChange={e=>direct({time:e.target.value,day:indexedDay({...item,time:e.target.value},date)})}>{time||'--:--'}</Picker>
      </div>
    </div>
    <Adjuster label={sleep?'잠든 시각 조절':'기록 시각 조절'} value={offset}
      valueText={dayText(date,now)+' '+time} min={min} max={max} step={1} slide={slide} marks={marks}
      down={{label:'5분 앞당기기',run:shiftClock(item,-5,birth,now)?()=>slide(offset-5):undefined}}
      up={{label:'5분 늦추기',run:shiftClock(item,5,birth,now)?()=>slide(offset+5):undefined}}/>
    <div className="measure-date">
      <span><CalendarDays size={16} aria-hidden="true"/>{dateLabel}</span>
      <Picker type="date" min={birth} max={now} label={dateLabel} value={date}
        onChange={e=>direct({day:indexedDay(item,e.target.value)})}>{dayText(date,now)}</Picker>
    </div>
    {!current&&sleep&&birth<=now&&<small>지금으로 바꾸면 일어난 날짜가 내일이에요.</small>}
  </div>
}

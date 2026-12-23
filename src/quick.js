import {uid,timeNow,minutesAt,shift,startDay} from './journal.js'

export const quickOptions=[
  {key:'formula',label:'분유',type:'feed'},
  {key:'breast',label:'모유',type:'feed'},
  {key:'meal',label:'식사',type:'feed'},
  {key:'diaper',label:'기저귀',type:'diaper'},
  {key:'sleep',label:'수면',type:'sleep'},
  {key:'play',label:'놀이',type:'play'},
]

export function quickDraft(option,day,time=timeNow()){
  const item={id:uid(),day,time,type:option.type,minutes:0,ml:0,text:'',nap:option.key==='sleep'}
  if(option.type==='feed')item.feedKind=option.label
  if(option.key==='growth')item.growth={}
  return item
}

// A shortcut choice and the user's note remain independent until saving.
export function completeQuick({quickChoice,text,...item}){
  const note=[quickChoice,text.trim()].filter(Boolean).join(' · ')
  return {...item,text:note||(item.type==='play'?'함께 놀았어요.':'')}
}

export function wakeNow(item,birth,now,currentTime=timeNow()){
  if(!item.day||!item.time||item.type!=='sleep')return null
  const start=startDay(item)
  if(start<birth||start>now||start<shift(now,-1))return null
  const minutes=minutesAt(currentTime)-minutesAt(item.time)+(start<now?1440:0)
  return minutes>0&&minutes<=1440?{day:now,minutes}:null
}

export function runningSleep(entries,day,now,clock=timeNow()){
  if(day!==now)return null
  const yesterday=shift(day,-1)
  const recent=entries.filter(e=>e.type==='sleep'&&!e.example&&e.day>=yesterday&&e.day<=now)
    .sort((a,b)=>(startDay(b)+b.time).localeCompare(startDay(a)+a.time))[0]
  if(!recent?.timing||recent.minutes)return null
  return recent.day===now?recent.time<=clock?recent:null:recent.time>clock?recent:null
}

export function onlyClockChanged(original,draft){
  if(!original||original.example||!draft||(original.day===draft.day&&original.time===draft.time))return false
  return ['type','minutes','ml','text','nap','feedKind','growth'].every(field=>draft[field]===original[field])
}

export function lastFormula(entries,day){
  let latest
  for(const item of entries){
    if(item.example||item.day>day||item.type!=='feed'||!Number.isInteger(item.ml)||item.ml<=0||item.ml>9999)continue
    if(feedLabel(item)!=='분유')continue
    if(!latest || latest.day+latest.time<item.day+item.time)latest=item
  }
  return latest
}

export function feedLabel(item){
  const text=item.text
  if(['분유','모유','이유식','간식','식사'].includes(item.feedKind))return item.feedKind
  return /분유/.test(text)?'분유':/모유/.test(text)?'모유':/이유식/.test(text)?'이유식':/식사|밥|간식/.test(text)?'식사':'수유'
}

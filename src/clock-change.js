import {asTime,keyOf,minutesAt,rollOver,shift,startDay} from './journal.js'

// In the editor, day and time always describe the onset. Storage uses
// the wake date, including while a duration is being dragged across midnight.
export function indexedDay(item,start){
  return start&&item.time&&rollOver(item)?shift(start,1):start
}

// A sleep's stored date is its wake date. Move the onset first, then
// recover the wake date from the unchanged duration.
function fromStart(item,start,time,birth,now) {
  if(start<birth||start>now)return null
  const day=indexedDay({...item,time},start)
  return day>now?null:{day,time}
}

export function shiftClock(item,delta,birth,now) {
  if(!item.day||shift(item.day,0)!==item.day||!/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)||!Number.isInteger(delta))return null
  const minutes=minutesAt(item.time)+delta
  const offset=Math.floor(minutes/1440)
  const start=offset?shift(startDay(item),offset):startDay(item)
  const time=asTime((minutes%1440+1440)%1440)
  return fromStart(item,start,time,birth,now)
}

// Treat each local calendar day as 1,440 positions on the clock, including
// daylight-saving transitions. ISO date-only keys give a stable day index.
const midnight=day=>Date.parse(day)/60000
export function clockWindow(item,birth,now,radius=120) {
  if(!Number.isInteger(radius)||radius<0||!shiftClock(item,0,birth,now))return null
  const start=midnight(startDay(item))+minutesAt(item.time)
  const length=item.type==='sleep'?Math.min(1440,Math.max(0,Math.floor(item.minutes)||0)):0
  const min=birth?Math.max(-radius,midnight(birth)-start):-radius
  const max=Math.min(radius,midnight(now)+1439-start-length)
  return {min:min||0,max}
}

export function clockNow(item,birth,clock=new Date()) {
  const day=keyOf(clock)
  return fromStart(item,day,clock.toTimeString().slice(0,5),birth,day)
}

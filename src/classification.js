import {alignEvents} from '../cloud/segments.js'
import {parseFragment,groupObservations} from './parse.js'
import {restricted} from './conversation.js'
import {shift,uid} from './journal.js'

const category={분유:'feed',모유:'feed',수유:'feed',식사:'feed',간식:'feed',이유식:'feed',
  낮잠:'sleep',밤잠:'sleep',수면:'sleep',기저귀:'diaper',놀이:'play',메모:'note'}

// Replace the configured nickname locally without shifting segment boundaries.
// A typed prefix, profile data and prior diary entries are never in this request.
export function classificationText(text,name){
  const nickname=name?.trim()
  const safe=nickname&&nickname.length>=2?text.replaceAll(nickname,'아기'+'네'.repeat(nickname.length-2)):text
  return !safe.trim()||safe.length>2000||restricted(safe)?null:safe
}

export function classifiedRecords(original,sent,events,clock){
  const aligned=alignEvents(sent,events)
  if(!aligned||sent.length!==original.length)throw Error('invalid-segments')
  let cursor=0
  const rows=aligned.map(part=>{
    const index=sent.indexOf(part.text,cursor)
    if(index<cursor)throw Error('invalid-segments')
    cursor=index+part.text.length
    const text=original.slice(index,cursor)
    const row=parseFragment(text,clock,category[part.kind])
    if(row.type==='feed'&&part.kind!=='수유'&&!row.feedKind)row.feedKind=part.kind
    if(row.type==='sleep'&&part.kind!=='수면')row.nap=part.kind==='낮잠'
    return row
  })
  return groupObservations(rows,original)
}

export function toDrafts(records,day){
  return records.map(({dateOffset,...record})=>{
    const text=record.text.replace(/\s/g,'')
    const starting=record.type==='sleep'&&!record.minutes&&!/깼|일어났|깨서|깨고|뒤척|일어나/.test(text)&&
      /잠들었|잠이들었|잠듦|잠든상태|재웠|자고있|자는중|자는거같|수면시작|[낮밤]잠시작/.test(text)
    return {...record,id:uid(),day:shift(day,dateOffset),...(starting?{timing:true}:{})}
  })
}

// An older note may already have had '어제' or '10분 전' applied by the
// original editor. Never subtract it a second time during reclassification.
export function convertNote(note,records){
  return records.map(({dateOffset,...record},index)=>{
    const absolute=parseFragment(record.text,'',record.type).time
    return {...record,id:index?uid():note.id,time:absolute||note.time,day:note.day}
  })
}

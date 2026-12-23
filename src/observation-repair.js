import {groupObservations,observationTitle,parseFragment} from './parse.js'

// Older app releases did not store a voice session ID. Offer a preview
// only for a contiguous, same-author run with evidence of a common routine.
export function observationRepair(entries,target) {
  const pos=entries.findIndex(e=>e.id===target.id)
  function related(e){
    if(!e||e.example||e.growth||e.timing||e.ml||e.minutes||!e.text?.trim()||e.text.length>2000||
      e.day!==target.day||e.time!==target.time||e.authorUid!==target.authorUid||e.editedByUid!==target.editedByUid||
      !['play','note','diaper','sleep'].includes(e.type))return false
    const local=parseFragment(e.text,e.time)
    if(local.type==='play')return !!observationTitle(e.text)
    return (local.type==='note'||local.type==='sleep')&&!local.minutes&&
      /(?:일어나|깨|눈을?떠)(?:서|가지고|갖고|더니|자마자|고)[\s,.!?]*$/.test(e.text)
  }
  if(pos<0||!related(entries[pos]))return null
  let first=pos,last=pos
  while(first>0&&related(entries[first-1]))first--
  while(last+1<entries.length&&related(entries[last+1]))last++
  if(first===last||last-first>=20)return null
  const originals=entries.slice(first,last+1)
  const text=originals.map(e=>e.text.trim()).join(' ')
  if(text.length>2000)return null
  const rows=groupObservations(originals.map(e=>parseFragment(e.text.trim(),e.time)),text)
  if(rows.length!==1||rows[0].type!=='play'||rows[0].text!==text)return null
  const result={id:originals[0].id,day:target.day,time:target.time,type:'play',text,minutes:0,ml:0,nap:false}
  return {originals,result,title:observationTitle(text)}
}

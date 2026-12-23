// This module is shared by the function and the browser. A model may label
// and split the source, but it cannot write new dates, quantities or prose.
export const kinds=['분유','모유','수유','이유식','식사','간식','낮잠','밤잠','수면','기저귀','놀이','메모']
const letters=/[\p{L}\p{N}]/gu
const normalized=text=>(text.match(letters)||[]).join('').toLowerCase()

export function alignEvents(source,events){
  if(!Array.isArray(events)||!events.length||events.length>20)return null
  const points=[...source.matchAll(letters)]
  const whole=normalized(source)
  let cursor=0,from=0
  const result=[]
  for(const event of events){
    if(!kinds.includes(event?.kind)||typeof event.text!=='string'||event.text.length>2200)return null
    const part=normalized(event.text)
    if(!part||!whole.startsWith(part,cursor))return null
    cursor+=part.length
    // Reuse the original punctuation, spelling and word boundaries.
    const end=points[cursor]?.index??source.length
    result.push({kind:event.kind,text:source.slice(from,end).trim()})
    from=end
  }
  return cursor===whole.length?result:null
}

// The Web Speech API revises earlier interim text. Rebuild from the entire
// result list and let the parent choose any alternative, even for numbers.
export function readRecognition(results){
  const groups=Array.from(results,r=>Array.from(r,a=>a.transcript.trim()))
  const first=groups.map(group=>group[0]||'')
  const join=parts=>parts.filter(Boolean).join(' ')
  const words=join(first)
  const options=new Set()
  for(let i=groups.length-1;i>=0&&options.size<2;i--){
    for(const alternate of groups[i].slice(1,3)){
      if(!alternate)continue
      const parts=[...first]
      parts[i]=alternate
      const candidate=join(parts)
      if(candidate!==words)options.add(candidate)
    }
  }
  return {words,alternatives:[...options].slice(0,2)}
}

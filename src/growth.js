export const growthMetrics=[
  {key:'height',label:'키',unit:'cm',advice:'누워서 재거나 서서 잰 키인지 메모해 두세요. 같은 자세로 잰 기록끼리 비교하면 변화를 보기 쉬워요.'},
  {key:'weight',label:'몸무게',unit:'kg',advice:'같은 저울을 쓰고 비슷한 시간대에 재 보세요. 옷이나 기저귀를 입고 쟀다면 함께 적어 두세요.'},
  {key:'head',label:'머리둘레',unit:'cm',advice:'영유아 검진 때 측정한 날짜와 머리둘레를 옮겨 적어 보세요. 다음 검진에서 이전 값과 함께 볼 수 있어요.'},
]

const measured=value=>Number.isFinite(value)&&value>0
export function validGrowth(item){
  if(item?.type!=='note'||!item.growth||typeof item.growth!=='object'||Array.isArray(item.growth))return false
  const fields=Object.entries(item.growth)
  return (fields.length>0||!!item.text?.trim())&&fields.every(([key,value])=>
    growthMetrics.some(metric=>metric.key===key)&&measured(value))
}

export function growthTitle(item){
  return growthMetrics.filter(({key})=>measured(item.growth?.[key]))
    .map(({key,label,unit})=>label+' '+item.growth[key]+unit).join(' · ')||'성장 메모'
}

export function growthHistory(entries,birth,day){
  const timeline=entries.filter(e=>e.day>=birth&&e.day<=day&&
    (e.type==='play'||e.type==='note'&&e.growth))
    .sort((a,b)=>(b.day+b.time).localeCompare(a.day+a.time))
  const series={height:[],weight:[],head:[]}
  const measurements=[],memories=[]
  for(const item of timeline){
    let hasValue=false
    for(const {key} of growthMetrics){
      if(item.type!=='note'||!measured(item.growth?.[key]))continue
      series[key].push(item)
      hasValue=true
    }
    if(hasValue)measurements.push(item)
    if(item.type==='play'||item.text?.trim())memories.push(item)
  }
  return {timeline,series,measurements,memories}
}

export function growthChange(records,key){
  if(records.length<2)return null
  // Keep differences stable for values entered at gram precision.
  return Number((records[0].growth[key]-records[1].growth[key]).toFixed(3))||0
}

// Each record has an actual horizontal time coordinate. UTC preserves spacing
// between calendar days across daylight saving changes.
export function growthPlot(records,key){
  if(!records.length)return null
  const data=records.map(e=>({stamp:Date.parse(e.day+'T'+e.time+':00Z'),value:e.growth[key]}))
  const first=data.at(-1).stamp,span=data[0].stamp-first
  const values=data.map(d=>d.value)
  const low=Math.min(...values),high=Math.max(...values)
  const pad=Math.max((high-low)*.2,key==='weight'?.1:1)
  const bottom=Math.max(0,Math.floor((low-pad)*10)/10)
  const top=Math.ceil((high+pad)*10)/10
  const ticks=[top,Number(((top+bottom)/2).toFixed(2)),bottom]
  const points=data.map(d=>({
    x:span?100*(d.stamp-first)/span:50,
    y:100*(top-d.value)/(top-bottom)
  }))
  return {ticks,points}
}

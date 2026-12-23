import {WHO_LAST_DAY,WHO_STANDING_DAY,whoLms} from './who-lms.js'

// WHO Anthro chart conventions. The standard is indexed by calendar days,
// independent of time zone, measurement time and daylight-saving changes.
const month=365.25/12
export const curves=[
  [3,-1.88079360815125],[15,-1.03643338949379],[50,0],[85,1.03643338949379],[97,1.88079360815125]
]
export function ageDays(birth,day){
  return (Date.parse(day+'T00:00:00Z')-Date.parse(birth+'T00:00:00Z'))/86400000
}

// Abramowitz & Stegun 26.2.17. Maximum absolute CDF error < 7.5e-8.
function normal(z){
  if(!z)return .5
  const t=1/(1+.2316419*Math.abs(z))
  const area=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*
    (.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))))
  return z<0?area:1-area
}

export function valueAtZ({l,m,s},z){
  return m*Math.exp(l===0?s*z:Math.log1p(l*s*z)/l)
}

export function percentile(key,sex,days,value){
  const params=whoLms(key,sex,days)
  if(!params||!Number.isFinite(value)||value<=0)return null
  const {l,m,s}=params
  const log=Math.log(value/m)
  const z=l===0?log/s:Math.expm1(l*log)/(l*s)
  // Like WHO Anthro, do not extrapolate exact percentile ranks beyond ±3 SD.
  if(Math.abs(z)>3+1e-10)return {median:m,rank:null,tail:Math.sign(z)}
  return {median:m,rank:100*normal(z),tail:0}
}

export function rankLabel(reading){
  if(!reading)return '기준 범위 밖'
  if(reading.tail)return reading.tail<0?'1백분위 미만':'99백분위 초과'
  return Number(reading.rank.toFixed(1))+'백분위'
}

export function measureRanks(records,key,birth){
  return records.map(record=>{
    const days=ageDays(birth,record.day)
    const value=record.growth[key]
    const [h,m]=record.time.split(':').map(Number)
    return {record,value,days,stamp:days+(60*h+m)/1440,
      girls:percentile(key,'girls',days,value),boys:percentile(key,'boys',days,value)}
  })
}

export function averageRank(points,sex){
  const valid=points.filter(point=>Number.isFinite(point[sex]?.rank))
  if(!valid.length)return null
  return {rank:valid.reduce((sum,point)=>sum+point[sex].rank,0)/valid.length,count:valid.length}
}

function ageAxis(first,last){
  const weeks=last<84
  const scale=weeks?7:month
  const steps=weeks?[1,2,3,4]:[1,2,3,4,5,6,10,12,15,18,24,36,60,120]
  // The last published month continues until day 1856. Place its 60-month
  // tick at its true position and leave room to plot the remaining days.
  const bounded=last<WHO_LAST_DAY+1&&!weeks
  const fit=bounded?Math.min(last,60*month):last
  const step=steps.find(s=>Math.ceil(fit/(scale*s))-Math.floor(first/(scale*s))<=4)||
    Math.ceil(last/scale/4)
  const width=step*scale
  let start=Math.floor(first/width)
  const end=Math.ceil(fit/width)
  // A single measurement should still show the nearby reference curves.
  if(end-start<3)start=Math.max(0,Math.floor(((first+last)/width-3)/2))
  const n=Math.max(3,end-start)
  if(bounded&&((start+n)*step)>60)start=Math.max(0,Math.floor(60/step)-n)
  const min=start*width,max=Math.max(last,(start+n)*width)
  const ticks=Array.from({length:n+1},(_,i)=>({
    x:100*i*width/(max-min),label:(i+start)===0?'출생':(i+start)*step+(weeks?'주':'개월')
  }))
  return {min,max,ticks}
}

function yAxis(values){
  const lo=Math.min(...values),hi=Math.max(...values)
  const span=Math.max(hi-lo,.2)
  const rough=span/5
  const power=10**Math.floor(Math.log10(rough))
  const step=power*[1,1.5,2,2.5,3,4,5,7.5,10].find(n=>n*power>=rough)
  const min=Math.max(0,Math.floor((lo-span*.055)/step)*step)
  const max=Math.ceil((hi+span*.055)/step)*step
  const ticks=Array.from({length:Math.round((max-min)/step)+1},(_,i)=>Number((max-i*step).toFixed(3)))
  return {min,max,ticks}
}

// Sample exact daily values along the graph. Include the first weeks and
// both sides of the posture transition even when the visible span is years.
function series(key,sex,axis){
  const lines=[]
  const phases=key==='height'?[[0,WHO_STANDING_DAY-1],[WHO_STANDING_DAY,WHO_LAST_DAY]]:[[0,WHO_LAST_DAY]]
  const refs=sex?[sex]:['girls','boys']
  for(const ref of refs){
    for(const [from,to] of phases){
      const start=Math.max(axis.min,from),end=Math.min(axis.max,to===WHO_LAST_DAY?to+.99999:to)
      if(start>=end)continue
      const days=[start]
      for(let day=Math.floor(start)+1;day<end;day+=day<45?1:Math.max(1,Math.floor((end-start)/100)))days.push(day)
      days.push(end)
      const samples=days.map(t=>[t,whoLms(key,ref,Math.round(Math.min(t,to)))])
      for(const [p,z] of sex?curves:[curves[2]]){
        lines.push({sex:ref,p,phase:from,values:samples.map(([stamp,params])=>({stamp,value:valueAtZ(params,z)}))})
      }
    }
  }
  return lines
}

// Keep axis labels apart even when an unusual recorded value widens the plot.
function spread(labels){
  labels.sort((a,b)=>a.y-b.y)
  // Center crowded labels between the two possible layout directions.
  const gap=8.5
  let down=-gap,up=100+gap
  labels.forEach(label=>{label.top=down=Math.max(down+gap,label.y)})
  for(let i=labels.length-1;i>=0;i--){
    const label=labels[i]
    up=Math.min(up-gap,label.y)
    const limit=100-gap*(labels.length-1-i)
    label.top=Math.max(gap*i,Math.min(limit,(label.top+up)/2))
  }
  return labels
}

export function centilePlot(points,key,sex,ranks=false){
  if(!points.length)return null
  const axis=ageAxis(points.at(-1).stamp,points[0].stamp)
  const lines=ranks||points.at(-1).stamp>=WHO_LAST_DAY+1?[]:series(key,sex,axis)
  const scale=ranks?{min:0,max:100,ticks:[100,75,50,25,0]}:
    yAxis([...points.map(p=>p.value),...lines.flatMap(l=>l.values.map(v=>v.value))])
  const x=t=>100*(t-axis.min)/(axis.max-axis.min)
  const y=v=>100*(scale.max-v)/(scale.max-scale.min)
  const rows=points.map(point=>{
    const v=ranks?point[sex]?.rank:point.value
    return {...point,x:x(point.stamp),y:Number.isFinite(v)?y(v):null}
  })
  const paths=lines.map(({values,...line})=>({...line,points:values.map(({stamp,value})=>({x:x(stamp),y:y(value)}))}))
  const end=new Map()
  for(const path of paths)end.set(path.sex+path.p,{p:path.p,sex:path.sex,...path.points.at(-1)})
  const labels=spread(Array.from(end.values()).filter(label=>label.x>97))
  const avg=averageRank(points,sex)
  const transition=lines.length&&key==='height'&&axis.min<WHO_STANDING_DAY&&axis.max>WHO_STANDING_DAY?x(WHO_STANDING_DAY):null
  return {rows,paths,labels,transition,avg,xticks:axis.ticks,yticks:scale.ticks.map(value=>({value,top:y(value)}))}
}

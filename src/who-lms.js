// WHO Child Growth Standards (World Health Organization, 2006 and 2007).
// Daily expanded tables, age in days. See tools/import-who-lms.mjs
// for pinned source URLs, attribution, checksums and the reproducible import.
import data from './who-lms.data.js'

export const WHO_LAST_DAY=1856
export const WHO_STANDING_DAY=731

// Reconstruct integer columns exactly. No interpolation between ages and
// no smoothing across the change from recumbent length to standing height.
function unpack(deltas){
  let sum=0
  return Int32Array.from(deltas,delta=>(sum+=delta))
}
const tables=Object.fromEntries(Object.entries(data).map(([key,columns])=>[key,columns.map(unpack)]))

// m is in cm for height and head circumference, kg for weight.
export function whoLms(metric,sex,days){
  if(typeof metric!=='string'||!Object.hasOwn(tables,metric)||
    (sex!=='boys'&&sex!=='girls')||!Number.isInteger(days)||days<0||days>WHO_LAST_DAY)return null
  const index=days+(sex==='boys'?0:WHO_LAST_DAY+1)
  const [l,m,s]=tables[metric]
  return {l:l[index]/10000,m:m[index]/10000,s:s[index]/100000}
}

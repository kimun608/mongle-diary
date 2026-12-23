import {startDay} from './journal.js'

// Reconcile only the items changed by this device since its editor opened.
// An unrelated write by the other parent must survive transaction retries.
function same(a,b){
  if(a===b)return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length && keys.every(key=>Object.hasOwn(b,key)&&same(a[key],b[key]))
}

function choose(base,edited,fresh){
  if(same(base,edited))return fresh
  if(same(base,fresh)||same(edited,fresh))return edited
  throw Error('conflict')
}

function byId(entries){
  const map=new Map(entries.map(e=>[e.id,e]))
  if(map.size!==entries.length)throw Error('conflict')
  return map
}

export function mergeDiary(base,edited,fresh,originals){
  if(!fresh){
    if(!base.demo)throw Error('conflict')
    return edited
  }
  if(same(base,fresh))return edited
  if(base.demo && !edited.demo && fresh.demo)return edited
  if(edited.demo!==fresh.demo || (!base.demo && fresh.demo))throw Error('conflict')
  if(base.demo && !edited.demo){
    if(!same(edited.profile,fresh.profile))throw Error('conflict')
    base={...edited,entries:[],checks:{}}
  }
  if(base.demo && edited.demo && !same(base.entries,fresh.entries))throw Error('conflict')
  const profile=choose(base.profile,edited.profile,fresh.profile)
  const original=byId(base.entries), changes=byId(edited.entries), latest=byId(fresh.entries)
  // A multi-row repair also copies the text of the rows it removes. A
  // concurrent deletion must not resurrect a family member's removed text.
  if(originals?.some(id=>!original.has(id)||!same(original.get(id),latest.get(id))))throw Error('conflict')
  const entries=[]
  for(const id of new Set([...latest.keys(),...changes.keys()])){
    const entry=choose(original.get(id),changes.get(id),latest.get(id))
    if(entry){
      if(startDay(entry)<profile.birth)throw Error('conflict')
      entries.push(entry)
    }
  }
  const checks={}
  for(const month of new Set([base,edited,fresh].flatMap(s=>Object.keys(s.checks)))){
    const [a,b,c]=[base,edited,fresh].map(s=>new Set(s.checks[month]||[]))
    checks[month]=[...new Set([...b,...c])].filter(i=>choose(a.has(i),b.has(i),c.has(i)))
  }
  return {demo:edited.demo,profile,entries,checks}
}

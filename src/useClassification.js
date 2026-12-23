import {useRef,useState,useEffect} from 'react'
import {classificationText,classifiedRecords} from './classification.js'

export function useClassification(request,name){
  const active=useRef(null)
  const [busy,wait]=useState(false)
  const [status,setStatus]=useState('')
  useEffect(()=>()=>{active.current?.abort();active.current=null},[])

  function cancel(){
    active.current?.abort()
    active.current=null
    wait(false);setStatus('')
  }
  async function run(original,clock,apply){
    cancel()
    const text=classificationText(original,name)
    if(!request||!text){
      setStatus('기기에서 분류했어요. 기록 종류를 확인해 주세요.')
      return
    }
    const controller=new AbortController()
    const {signal}=controller
    active.current=controller
    const timer=setTimeout(()=>controller.abort(),12500)
    wait(true)
    try{
      const response=await request('/api/classify',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({text}),signal,cache:'no-store'})
      if(!response.ok)throw Error(response.status===429?'quota':'unavailable')
      const result=await response.json()
      if(signal.aborted||controller!==active.current)return
      const rows=classifiedRecords(original,text,result.events,clock)
      apply(rows)
      setStatus(rows.every(r=>r.type==='note')?'확실한 행동을 찾지 못했어요. 기록 종류를 직접 고를 수 있어요.':
        'AI가 기록 '+rows.length+'건으로 정리했어요.')
    }catch(error){
      if(active.current!==controller)return
      setStatus(error.message==='quota'?'오늘의 AI 분류 한도를 다 써서 기기에서 정리했어요.':'AI 분류에 연결하지 못해 기기에서 정리했어요.')
    }finally{
      clearTimeout(timer)
      if(active.current===controller){active.current=null;wait(false)}
    }
  }
  return {run,cancel,busy,status}
}

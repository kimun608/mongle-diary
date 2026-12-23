import React,{useState,useRef,useEffect} from 'react'
import {Sparkles,LoaderCircle,CircleCheck,Footprints,NotebookPen,ChevronRight,Info} from 'lucide-react'
import {Modal} from './ui.jsx'
import {caution,shift,formatDate,feedback,playTip} from './journal.js'
import {ChatResponseError,readChatResponse} from './read-stream.js'
import {recommendationInput,topics} from './recommendations.js'
import './advice.css'

const steps=[['기록에서 보인 점',CircleCheck],['오늘 해볼 일',Footprints],['다음에 남길 기록',NotebookPen]]
function Answer({text,done}){
  const lines=text.split(/\n+/).map(s=>s.trim()).filter(Boolean)
  if(lines.length>3||(done&&lines.length!==3))return <p className="advice-text">{text}</p>
  return <div className="advice-list">{lines.map((line,index)=>{
    const [title,Icon]=steps[index]
    return <div key={index}><h3><Icon size={17}/>{title}</h3><p>{line}</p></div>
  })}</div>
}

function useAdvice(props,focus){
  const {day,entries,all,demo,request}=props
  const [result,setResult]=useState('')
  const [error,report]=useState('')
  const [busy,wait]=useState(false)
  const active=useRef(null)
  const first=shift(day,-6)
  const recent=all.filter(e=>e.day>=first&&e.day<=day&&(demo||!e.example))
  const days=new Set(recent.map(e=>e.day)).size
  const warning=caution(entries.map(e=>e.text).join(' '))
  const body=JSON.stringify(recommendationInput(props,focus))
  function stop(){
    active.current?.abort()
    active.current=null
    wait(false);setResult('')
  }
  useEffect(()=>{
    setResult('');report('');wait(false)
    return ()=>{active.current?.abort();active.current=null}
  },[body,day,warning])
  async function ask(){
    if(!days||active.current||warning)return
    const controller=new AbortController()
    active.current=controller
    const {signal}=controller
    wait(true);report('');setResult('')
    try{
      const response=await request('/api/chat',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},body,signal})
      const text=await readChatResponse(response,{signal,onText:value=>{if(!signal.aborted)setResult(value)}})
      if(!signal.aborted)setResult(text)
    }catch(e){
      if(signal.aborted)return
      setResult('')
      report(e instanceof ChatResponseError?e.message:'인터넷 연결을 확인하고 다시 시도해 주세요.')
    }finally{
      if(active.current===controller){active.current=null;wait(false)}
    }
  }
  return {days,recent,warning,result,busy,error,ask,stop}
}

export function DailyAdvice(props){
  const {entries,m,checks,open}=props
  const latest=entries[0]
  const focus=latest?.growth?'성장':({sleep:'수면',feed:'수유·식사',diaper:'기저귀',play:'놀이'})[latest?.type]||'종합'
  const {days,warning,result,busy,error,ask,stop}=useAdvice(props,focus)
  const [title,body]=latest?.type==='play'?playTip(entries,m,checks):
    latest?.timing?['잠든 시각을 기록했어요','아이가 깨면 위에서 ‘기상’을 눌러 주세요. 수면 시간을 계산해 드려요.']:
    feedback(entries,m,checks,latest?[latest]:[])[0]
  return <section className="card panel feedback daily-advice">
    <header className="panel-title">
      <h2><Sparkles className="spark" size={22} fill="currentColor"/>몽글이의 피드백</h2>
      <button onClick={()=>open('info')} aria-label="피드백 기준" className="icon-btn"><Info size={18}/></button>
    </header>
    {warning?<p className="warn">{warning}</p>:<>
      {result?<Answer text={result} done={!busy}/>:busy?<p role="status" className="advice-progress row"><LoaderCircle className="spin" size={17}/>최근 기록을 살펴보고 있어요…</p>:
        <div className="tip"><h3>{title}</h3><p>{body}</p></div>}
      {error&&<p className="warn" role="alert">{error}</p>}
      {busy?<button className="tint full" onClick={stop}>추천 중지</button>:result?
        <button className="tint full" onClick={()=>open('chat')}>몽글이에게 물어보기<ChevronRight size={17}/></button>:
        !!days&&<>
          <button type="button" className="primary full advice-cta" onClick={ask}><Sparkles size={17}/>{focus==='종합'?'AI 맞춤 추천':focus+' AI 추천 받기'}</button>
          <small>최근 7일 기록 요약을 OpenAI로 전송 · GPT 1회</small>
        </>}
      {result&&<small>AI가 기록을 바탕으로 제안했어요. 건강이나 발달에 대한 진단은 할 수 없어요.</small>}
    </>}
  </section>
}

export function Recommendations(props){
  const {day,demo,topic,close,journal}=props
  const [focus,choose]=useState(topic)
  const {days,recent,warning,result,busy,error,ask,stop}=useAdvice(props,focus)
  return <Modal title="AI 맞춤 추천" cls="recommend-dialog" close={close}>
    <div className="advice-context">
      <strong>{demo?'예시 기록 · ':''}{formatDate(day)} 기준</strong>
      <p>최근 7일 중 {days}일 · 총 {recent.length}건의 기록</p>
    </div>
    <div className="advice-topics" role="group" aria-label="추천 주제">
      {topics.map(item=><button type="button" disabled={busy} aria-pressed={item===focus}
        key={item} onClick={()=>choose(item)}>{item}</button>)}
    </div>
    {warning?<p className="warn">{warning}</p>:!days?<p className="hint">최근 7일간 기록이 없어요. 수유나 놀이를 한 건만 남겨도 맞춤 추천을 받을 수 있어요.</p>:<>
      {result&&<Answer text={result} done={!busy}/>}
      {busy&&<div className="row advice-progress" role="status"><LoaderCircle size={17} className="spin"/>기록을 살펴보고 있어요…</div>}
      {error&&<p className="warn" role="alert">{error}</p>}
      <small>월령 구간과 7일간의 기록 요약을 OpenAI로 보내요. 메모 원문과 신체 측정값은 제외해요. 추천 한 번은 가족의 GPT 질문 1회로 계산해요.</small>
      {busy?<button className="tint full" onClick={stop}>생성 중지</button>:
        <button className="primary full" onClick={ask}><Sparkles size={18}/>{result?'다시 추천받기':'추천 받기'}</button>}
    </>}
    <button className="link purple advice-next" onClick={journal}>육아 기록 보기<ChevronRight size={16}/></button>
    <small>기록을 바탕으로 한 참고용 제안이에요. 건강이나 발달에 대한 의학적 판단은 할 수 없어요.</small>
  </Modal>
}

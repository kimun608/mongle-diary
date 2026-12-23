import React,{useState,useRef,useEffect,useLayoutEffect} from 'react'
import {ArrowUp,ChevronDown,LoaderCircle,ShieldCheck,RefreshCw,ExternalLink,Trash2,Square,Mic} from 'lucide-react'
import {Modal} from './ui.jsx'
import {formatDate,caution} from './journal.js'
import {makeContext,canSend,historyFor,displayModel,defaultModel,offlineReply} from './conversation.js'
import {ChatResponseError,readChatResponse} from './read-stream.js'
import bear from './mongle.webp'
import {useVoice,OtherReadings,VoiceNotice} from './Voice.jsx'
import './chat-mobile.css'

const hosted=location.protocol!=='file:'&&!document.querySelector('meta[name="mongle-preview"]')
const familyQuota='앱 소유자와 초대를 수락한 가족이 합쳐서 하루 30회까지 GPT에 질문할 수 있어요. 매일 한국 시간(KST) 자정에 한도가 초기화돼요.'
const linkFamily='홈 오른쪽 위의 가족 메뉴에서 초대를 수락하면 GPT를 사용할 수 있어요.'
const maxQuestion=1200
function useChatScroll(messages,draft) {
  const log=useRef(null)
  const follow=useRef(true)
  // Never scroll the page or its dialog to reveal a streamed reply.
  useLayoutEffect(()=>{
    const list=log.current
    if(follow.current)list.scrollTop=list.scrollHeight
  },[messages,draft])
  useLayoutEffect(()=>{
    const list=log.current
    const dialog=list.closest('dialog')
    const viewport=window.visualViewport
    const fit=()=>{
      // The phone keyboard can shrink AND pan the visible part of the page.
      // Leave intentional pinch zoom to the browser.
      const visible=viewport && viewport.scale===1
      dialog.style.setProperty('--chat-height',(visible?viewport.height:window.innerHeight)+'px')
      dialog.style.setProperty('--chat-offset',(visible?Math.max(0,viewport.offsetTop):0)+'px')
      dialog.toggleAttribute('data-keyboard',visible && window.innerHeight-viewport.height>100)
    }
    fit()
    viewport?.addEventListener('resize',fit)
    viewport?.addEventListener('scroll',fit)
    window.addEventListener('resize',fit)
    const observer=new ResizeObserver(()=>{
      if(follow.current)list.scrollTop=list.scrollHeight
    })
    observer.observe(list)
    return ()=>{
      observer.disconnect()
      viewport?.removeEventListener('resize',fit)
      viewport?.removeEventListener('scroll',fit)
      window.removeEventListener('resize',fit)
    }
  },[])
  return {log,follow}
}

export function Chat(props) {
  const {entries,day,messages,update,close,profile,demo,chatFetch=window.fetch}=props
  const online=hosted||!!props.chatFetch
  const [value,type]=useState('')
  const voice=useVoice(value,type,maxQuestion,props.aiFetch,props.voiceUid)
  const [status,setStatus]=useState({available:false,model:defaultModel})
  const [gpt,select]=useState(false)
  // Draft turns stay in this dialog, separate from the completed history.
  const [draft,setDraft]=useState(null)
  const busy=!!draft
  const [settings,show]=useState(false)
  const [loading,check]=useState(false)
  const [reason,explain]=useState('')
  const [retry,retryWith]=useState(null)
  const {log,follow}=useChatScroll(messages,draft)
  const req=useRef(null)
  const statusReq=useRef(null)
  async function refresh(manual=false) {
    if(!online)return
    statusReq.current?.abort()
    const controller=new AbortController()
    statusReq.current=controller
    check(true)
    try{
      const response=await chatFetch('/api/status',{cache:'no-store',signal:controller.signal})
      if(!response.ok)throw Error()
      const {available,model,restricted}=await response.json()
      if(controller.signal.aborted)return
      setStatus({available,restricted,model:model||defaultModel})
      select(available)
      if(manual)explain(restricted?'아직 가족으로 연결되지 않았어요.':available?'GPT 연결을 확인했어요.':'서버에 API 키가 아직 설정되지 않았어요.')
      if(available)show(false)
    }catch{
      if(controller.signal.aborted)return
      select(false);explain('연결 상태를 확인하지 못해 기본 모드를 사용해요.')
    }finally{if(!controller.signal.aborted)check(false)}
  }
  useEffect(()=>{refresh();return ()=>{statusReq.current?.abort();req.current?.abort()}},[])
  const model=displayModel(status.model)
  async function ask(q,repeating=false) {
    q=q.trim()
    if(!q||loading||busy||req.current||voice.listening)return
    voice.clear()
    type('');explain('');retryWith(null);show(false)
    follow.current=true
    const previous=repeating?messages.slice(0,-2):messages
    const thread=[...previous,{role:'user',content:q}]
    let mode='기본',answer=offlineReply(q,{...props,messages:previous}),sent=false
    if(gpt && status.available){
      if(caution(q)||caution(entries.map(e=>e.text).join(' '))) {
        explain('건강 관련 주의 신호가 있어 기기에서 안전 안내를 먼저 드려요.')
      } else if(!canSend(q,profile.name)){
        explain('이름이나 연락처, 보안 정보가 포함됐을 수 있어 전송하지 않았어요. 개인정보를 빼고 물어보세요.')
      } else {
        const controller=new AbortController()
        req.current=controller
        setDraft({q,repeating,text:''})
        try{
          const result=await chatFetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'},
            body:JSON.stringify({question:q,context:makeContext(props),history:historyFor(previous,profile.name)}),signal:controller.signal})
          answer=await readChatResponse(result,{
            signal:controller.signal,
            onText:text=>setDraft({q,repeating,text}),
          })
          if(controller.signal.aborted)return
          mode=model;sent=true
        }catch(e){
          if(controller.signal.aborted)return
          explain((e instanceof ChatResponseError?e.message:'서버와 연결이 끊겼어요.')+' 기본 모드로 답했어요.')
          retryWith({q,repeating:true})
        }finally{
          if(!controller.signal.aborted){req.current=null;setDraft(null)}
        }
      }
    }
    update([...thread,{role:'assistant',content:answer,mode,sent}])
  }
  function stop() {
    if(!draft)return
    req.current?.abort()
    req.current=null
    retryWith({q:draft.q,repeating:draft.repeating,stopped:true})
    setDraft(null)
    explain('답변 생성을 중지했어요.')
  }
  function finish() {
    voice.cancel()
    statusReq.current?.abort()
    req.current?.abort();close()
  }
  const current=draft||(retry?.stopped?retry:null)
  const visible=current?.repeating?messages.slice(0,-2):messages
  const chips=messages.length===0?['잠은 충분했어?','최근 수면 비교해 줘','어떤 놀이가 좋아?','오늘 기록 요약해 줘']:['최근 7일 수면 비교','어떤 놀이가 좋아?','오늘 기록 요약해 줘']
  const aiMode=gpt&&status.available
  const invited=props.chatFamily?.role==='invited'
  const familyAction=props.chatFamily && !status.available && (invited||status.restricted) &&
    <div className="chat-invite">
      <span>{invited?'가족 초대를 수락하면 GPT로 대화할 수 있어요.':'GPT를 사용하려면 가족 연결이 필요해요.'}</span>
      <button type="button" className="tint" disabled={voice.listening} onClick={props.chatFamily.open}>
        {invited?'초대 확인':'가족 설정'}
      </button>
    </div>
  const micLabel=voice.listening?'음성 입력 중지':'말로 질문하기'
  return <Modal title="몽글이 톡" close={finish} cls="chat">
    <div className="row between chat-status"><small>{formatDate(day)} · {demo?'예시 ':''}기록 {entries.length}건</small>
      <button type="button" className="badge" aria-expanded={settings} disabled={busy||voice.listening} aria-label="대화 모델 설정" onClick={()=>{show(!settings);if(!retry)explain('')}}>
        {loading?'확인 중':aiMode?model:'기본 모드'} <ChevronDown size={14}/>
      </button>
    </div>
    {settings?<div className="connect-panel">
      <div className="row between"><b>{model}</b><button onClick={()=>refresh(true)} disabled={busy||loading||!online} className="link purple"><RefreshCw size={14}/>연결 확인</button></div>
      {status.available?<><label className="row"><input type="checkbox" checked={gpt} disabled={busy} onChange={e=>select(e.target.checked)}/>OpenAI API 사용</label>
        {props.chatFetch&&<p>{familyQuota} 중지하거나 재시도한 요청도 횟수에 포함돼요.</p>}</>:familyAction?
        <>{familyAction}<p>{familyQuota}</p></>:status.restricted?
        <p>{linkFamily} {familyQuota}</p>:props.chatFetch?
        <p>이 서버에서 GPT 연결을 사용할 수 없어요. 기본 모드로 대화할 수 있어요.</p>:online?
        <><p>몽글 폴더의 <b>connect-openai.cmd</b>를 실행하고 별도 창에 OpenAI API 키를 입력하세요. 이 화면에서 연결 확인을 누르면 바로 적용돼요.</p>
          <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">OpenAI 키 관리 <ExternalLink size={13}/></a></>:
        <a href="http://localhost:5173/">서버에서 몽글 열기 <ExternalLink size={14}/></a>}
      <small>API 요금은 별도예요. 일기 원문, 생일, 애칭, 음성은 기록 요약에서 제외해요. 키나 개인정보를 대화에 입력하지 마세요.</small>
    </div>:familyAction || (loading?<small className="thinking" role="status">대화 모델을 확인하고 있어요.</small>:
      !aiMode?<button className="connect-inline" onClick={()=>show(true)}>기기에서 답하고 있어요. <b>{status.restricted?'가족 연결 안내':model+' 연결하기'}</b></button>:
      <small className="privacy-message"><ShieldCheck size={16}/>질문과 최근 GPT 대화 3쌍, 기록 요약이 OpenAI로 전송돼요. 개인정보는 빼고 질문해 주세요.</small>)}
    <span className="chat-live" role="status" aria-live="polite">{busy?(draft.text?'답변 작성 중이에요.':'기록을 살펴보고 있어요.'):''}</span>
    <div ref={log} className="chat-scroll" role="log" aria-label="몽글이와의 대화" aria-live="polite" aria-busy={busy}
      onScroll={e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<48}}>
      <div className="bubble"><img alt="" src={bear}/><p>안녕하세요, 몽글이예요! {entries.length?'선택한 날의 기록과 최근 일주일을 함께 볼 수 있어요. 무엇이 궁금하세요?':'아직 이 날의 기록이 없어요. 월령에 맞는 놀이부터 알아볼까요?'}</p></div>
      {visible.map((msg,i)=><div className={'bubble '+msg.role} key={i}>{msg.role==='assistant'&&<img alt="" src={bear}/>}<p>{msg.content}{msg.mode&&<small>{msg.mode} 답변</small>}</p></div>)}
      {current&&<div className="bubble user"><p>{current.q}</p></div>}
      {busy&&(draft.text?<div className="bubble assistant streaming" aria-live="off"><img alt="" src={bear}/><p>{draft.text}<small>{model} 답변 작성 중…</small></p></div>:
        <div className="row thinking"><LoaderCircle size={17} className="spin"/>{model}이 기록을 살펴보고 있어요.</div>)}
    </div>
    {reason&&!voice.listening&&!voice.notice&&<p className="hint" role="status">{reason} {retry&&aiMode&&<button className="link purple" disabled={loading} onClick={()=>ask(retry.q,retry.repeating)}>다시 시도</button>}</p>}
    <VoiceNotice voice={voice}/>
    {voice.listening||voice.notice?<p className="mic-notice" role="status">{voice.listening?voice.status:voice.notice}</p>:
      voice.choices.length?<OtherReadings voice={voice}/>:<div className="suggest" role="group" aria-label="추천 질문">{chips.map(q=><button key={q} disabled={busy||loading} onMouseDown={e=>e.preventDefault()} onClick={()=>ask(q)}>{q}</button>)}</div>}
    <form className="ask" onSubmit={e=>{e.preventDefault();ask(value)}}>
      <button type="button" className="icon-btn chat-mic" title={micLabel} aria-label={micLabel} aria-pressed={voice.listening}
        aria-describedby="chat-speech-info" disabled={busy} onClick={()=>{show(false);voice.toggle()}}>
        {voice.listening?<Square size={17} fill="currentColor"/>:<Mic size={21}/>}
      </button>
      <span className="chat-live" id="chat-speech-info">선택한 음성 서비스가 음성을 받아써요. 질문은 보내기를 누른 뒤에 전달돼요.</span>
      <input ref={voice.field} aria-label="몽글이에게 질문" enterKeyHint="send" value={value} readOnly={voice.listening}
        onChange={e=>{voice.clear();type(e.target.value)}} maxLength={maxQuestion} placeholder={voice.listening?'질문을 말해 주세요…':'궁금한 점을 물어보세요'}/>
      {busy?<button key="stop" type="button" className="primary icon-btn stop-generation" aria-label="답변 중지" title="답변 중지" onMouseDown={e=>e.preventDefault()} onClick={stop}><Square size={15} fill="currentColor"/></button>:
        <button key="send" type="submit" className="primary icon-btn" aria-label="질문 보내기" onMouseDown={e=>e.preventDefault()} disabled={voice.listening||loading||!value.trim()}><ArrowUp/></button>}
    </form>
    <div className="chat-bottom row between"><small>진단을 대신할 수 없어요. 응급상황에는 119에 연락하세요.</small>
    {(!!messages.length||!!current)&&<button disabled={busy} aria-label="대화 비우기" className="icon-btn" onClick={()=>{update([]);retryWith(null);explain('')}}><Trash2 size={16}/></button>}</div>
  </Modal>
}

import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {AudioLines} from 'lucide-react'
import {Modal} from './ui.jsx'
import {liveSpeech} from './live-speech.js'
import {readRecognition} from './recognition.js'
import './voice.css'

const speechErrors={
  'not-allowed':'마이크 권한을 허용하거나 직접 입력해 주세요.',
  'service-not-allowed':'음성 인식이 차단됐어요. 직접 입력해 주세요.',
  'audio-capture':'마이크를 확인하거나 직접 입력해 주세요.',
  'no-speech':'목소리가 들리지 않았어요. 다시 말하거나 직접 입력해 주세요.',
  'network':'음성 인식에 연결하지 못했어요. 직접 입력해 주세요.',
  'language-not-supported':'한국어 음성 인식을 지원하지 않아요. 직접 입력해 주세요.',
}

const pref=uid=>'mongle-live-v1:'+uid
function preference(uid){
  try{return localStorage.getItem(pref(uid))}catch{return null}
}
function remember(uid,choice){
  try{localStorage.setItem(pref(uid),choice)}catch{}
}
export function VoicePreference({uid}){
  const [enabled,setEnabled]=useState(()=>preference(uid)==='live')
  return <label className="speech-pref"><input type="checkbox" checked={enabled} onChange={e=>{
    setEnabled(e.target.checked);remember(uid,e.target.checked?'live':'basic')
  }}/>이 기기에서 GPT 실시간 음성 사용</label>
}

export function VoiceNotice({voice}){
  return voice.confirming&&createPortal(<Modal cls="live-permission" title="실시간으로 받아쓸까요?" close={voice.dismiss}>
    <p>‘듣고 있어요’가 뜨면 말해 주세요. 마이크가 켜져 있는 동안 OpenAI가 음성을 실시간으로 글로 바꿔요. 몽글은 녹음 파일을 보관하지 않아요. 육아 기록은 말이 끝나면 받아쓴 부분만 OpenAI로 보내 항목별로 나눠요.</p>
    <small>음성 분당 $0.017 · 한 번에 최대 1분<br/>AI 분류는 별도 사용료 · 음성과 분류 각각 가족 하루 30회<br/>이 기기에서 선택을 기억해요. 개인정보 안내에서 바꿀 수 있어요.</small>
    <button className="primary full" onClick={()=>voice.decide('live')}><AudioLines size={18}/>실시간으로 시작</button>
    <button className="link" onClick={()=>voice.decide('basic')}>브라우저 음성 인식 사용</button>
  </Modal>,document.body)
}

export function useVoice(value,change,maxLength,request,uid,onLiveTranscript) {
  const field=useRef(null)
  const session=useRef(null)
  const [listening,listen]=useState(false)
  const [choices,setChoices]=useState([])
  const [notice,report]=useState('')
  const [confirming,confirm]=useState(false)
  const [phase,setPhase]=useState('')
  const useBasic=useRef(false)
  const fallback='음성 인식을 시작하지 못했어요. 직접 입력해 주세요.'
  const limit=maxLength.toLocaleString('ko-KR')+'자까지만 입력돼요. 내용을 확인해 주세요.'
  function cancel() {
    const current=session.current
    if(!current)return
    session.current=null
    clearTimeout(current.timer)
    current.speech.abort()
    listen(false)
    setPhase('')
  }
  // Ignore late events
  // from a closed dialog or a previous dictation session.
  useEffect(()=>cancel,[])
  useLayoutEffect(()=>{
    if(listening&&field.current){field.current.scrollLeft=field.current.scrollWidth;field.current.scrollTop=field.current.scrollHeight}
  },[value,listening])
  function toggle(){
    if(session.current){session.current.stop();return}
    const choice=preference(uid)
    if(!request||useBasic.current||choice==='basic'||!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)return basic()
    if(choice==='live')return live()
    confirm(true)
  }
  function decide(choice){
    confirm(false);remember(uid,choice)
    if(choice==='live')live()
    else basic()
  }
  function live(){
    if(session.current)return
    const prefix=value&&!/\s$/.test(value)?value+' ':value
    if(prefix.length>=maxLength){report(limit);return}
    clear();listen(true);setPhase('connecting')
    const current={heard:false}
    session.current=current
    current.speech=liveSpeech({
      request,
      onState:next=>{if(session.current===current)setPhase(next)},
      onText:text=>{
        if(session.current!==current||!text)return
        current.heard=true
        const content=prefix+text
        current.transcript=text
        change(content.slice(0,maxLength).replace(/[\uD800-\uDBFF]$/,''))
        if(content.length>=maxLength){
          cancel();report(limit)
        }
      },
      onEnd:message=>{
        if(session.current!==current)return
        session.current=null;setPhase('');listen(false)
        if(!current.heard&&/연결|한도/.test(message)&&(window.SpeechRecognition||window.webkitSpeechRecognition)){
          useBasic.current=true
          report(message+' 다시 누르면 브라우저로 받아써요.')
        }else report(message)
        if(!message&&current.transcript)onLiveTranscript?.(current.transcript)
      }
    })
    current.stop=current.speech.stop
  }
  function basic() {
    setChoices([])
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
    if(!Speech){
      report('이 브라우저는 음성 인식을 지원하지 않아요. 직접 입력하거나 키보드로 받아써 주세요.')
      field.current.focus({preventScroll:true})
      return
    }
    const prefix=value && !/\s$/.test(value)?value+' ':value
    if(prefix.length>=maxLength){report(limit);return}
    let speech
    try{speech=new Speech()}catch{report(fallback);return}
    const current={speech,heard:false}
    session.current=current
    function finish(message='',abort=false) {
      if(session.current!==current)return
      session.current=null
      clearTimeout(current.timer)
      listen(false)
      report(message||(!current.heard?speechErrors['no-speech']:''))
      if(abort)speech.abort()
    }
    current.stop=()=>{
      if(current.timer)return
      // Allow the recognizer to return its final correction after stop().
      current.timer=setTimeout(()=>finish('',true),2000)
      try{speech.stop()}catch{finish('',true)}
    }
    speech.lang='ko-KR'
    speech.continuous=true
    speech.interimResults=true
    speech.maxAlternatives=3
    speech.onresult=e=>{
      if(session.current!==current)return
      const {words,alternatives}=readRecognition(e.results)
      if(!words)return
      current.heard=true
      const text=prefix+words
      setChoices(alternatives.map(a=>prefix+a).filter(a=>a.length<=maxLength))
      change(text.slice(0,maxLength).replace(/[\uD800-\uDBFF]$/,''))
      if(text.length>=maxLength)finish(limit,true)
    }
    speech.onerror=e=>finish(speechErrors[e.error]||'음성을 인식하지 못했어요. 직접 입력해 주세요.')
    speech.onend=()=>finish()
    report('');listen(true)
    try{speech.start()}catch{finish(fallback,true)}
  }
  function clear(){report('');setChoices([])}
  const status=phase==='connecting'?'마이크 연결 중…':phase==='finishing'?'마무리하고 있어요…':'듣고 있어요…'
  return {field,listening,notice,clear,toggle,cancel,choices,pick:text=>{clear();change(text)},status,phase,confirming,decide,dismiss:()=>confirm(false)}
}


export function OtherReadings({voice}){
  if(voice.listening||!voice.choices.length)return null
  return <div className="voice-choices" role="group" aria-label="다른 인식 결과">
    <small>혹시 이 말인가요?</small>
    {voice.choices.map(text=><button type="button" key={text} onClick={()=>voice.pick(text)}>{text}</button>)}
  </div>
}

import React,{useState} from 'react'
import {Check,ChevronDown,ChevronRight,ChevronLeft,ExternalLink,Sprout,ArrowRight,ShieldCheck,Lightbulb} from 'lucide-react'
import {Modal} from './ui.jsx'
import {rangeOf,stageLabel,getStage,safeURL,safeSleep,sleepURL,concern,startDay} from './journal.js'
import {stages} from './milestones.js'

import {VoicePreference} from './Voice.jsx'
export function Profile({state,saveProfile,now,close,account,saveError,action,busy}) {
  const [name,rename]=useState(state.demo?'':state.profile.name)
  const [birth,setBirth]=useState(state.profile.birth)
  const last=state.demo?now:state.entries.reduce((d,e)=>startDay(e)<d?startDay(e):d,now)
  return <Modal title="아이 프로필" close={close} cls="profile">
    <form onSubmit={e=>{e.preventDefault();saveProfile({name:name.trim(),birth})}}>
      <p>{action?'처음 한 번만 아이 정보를 확인해 주세요. 다음부터는 누르는 즉시 기록돼요.':'생일에 맞춰 수면 피드백과 성장 가이드를 보여 드려요.'}</p>
      <label>애칭<input required value={name} placeholder="예) 하윤" maxLength={10} onChange={e=>rename(e.target.value)}/></label>
      <label>생년월일<input required type="date" min="2000-01-01" max={last} value={birth} onChange={e=>setBirth(e.target.value)}/></label>
      {last!==now&&<small>가장 이른 기록일인 {last} 이후로는 변경할 수 없어요.</small>}
      <div className="note-box"><ShieldCheck size={20}/><div>{account?.shared?'연결된 가족과 함께 쓰는 프로필이에요. 변경하면 두 분 모두에게 반영돼요.':account?.cloud?'가족 공유 메뉴에서 초대를 수락하면 각자 로그인해 한 아이의 기록을 함께 관리할 수 있어요.':account?'이 컴퓨터에 계정별로 저장돼요.':'기록은 이 브라우저에 저장돼요.'} 공용 기기에서는 사용에 주의해 주세요.{state.demo&&' 시작하면 예시 기록과 체크 표시가 사라져요.'}</div></div>
      {saveError&&<p className="warn" role="alert">{saveError}</p>}
      <button className="primary full" disabled={busy||!name.trim()||!birth}>{action?action+' 기록하고 시작하기':state.demo?'우리 아이로 시작하기':'프로필 저장'}</button>
    </form>
  </Modal>
}

function Source({url,children}) {
  return <a href={url} target="_blank" rel="noopener noreferrer">{children}<ExternalLink size={14}/></a>
}
export function InfoPanel({m,close,account,live}) {
  return <Modal title="피드백 기준과 개인정보" close={close} cls="info">
    <h3>수면과 발달</h3>
    <p>밤잠은 깬 날에 합산해요. 낮잠을 포함한 24시간 수면을 기준으로 비교하고, 적게 기록된 날은 빠진 잠이 있는지 먼저 확인해 주세요. 만 3세까지의 가이드를 제공해요.</p>
    <p>기록과 발달 항목은 관찰을 돕는 참고 자료예요. 진단이나 발달 선별 검사를 대신할 수 없어요. {concern}</p>
    <div className="sources">
      <Source url={sleepURL}>WHO 연령별 수면 권장 시간</Source>
      <Source url={safeURL}>CDC 안전한 아기 수면 환경</Source>
      <Source url={getStage(m).url}>{m<2?'UNICEF 신생아 돌봄':'CDC 월령별 발달 지표'}</Source>
      <Source url="https://www.nhs.uk/baby/health/when-to-get-urgent-medical-help-for-babies-and-children-under-5/">NHS 응급 증상 안내</Source>
    </div>
    <h3>기록과 음성</h3>
    <p>{account?.cloud?'아이 프로필과 기록, 체크 표시는 Firebase의 Cloud Firestore에 저장해요. 가족이 초대를 수락하면 두 분 모두 초대한 계정의 기존 기록을 보고 수정하거나 삭제할 수 있어요. 공유를 해제하면 기록은 초대한 계정에 남아요. 각자의 개인 기록은 자동으로 합쳐지지 않아요.':account?'프로필과 기록, 체크 표시는 이 컴퓨터의 앱 서버에 계정별로 저장돼요. 다른 컴퓨터와 동기화되지 않아요.':'프로필과 기록, 체크 표시는 현재 브라우저 안에만 저장돼요. 브라우저 데이터를 지우거나 다른 기기나 주소에서 열면 이전 기록이 보이지 않아요.'} 몽글은 음성 파일을 저장하지 않지만, 음성이 브라우저의 음성 인식 서비스로 전송될 수 있어요.</p>
    {account?.cloud&&<>
      <h3>실시간 음성 입력과 기록 분류</h3>
      <p>GPT 실시간 음성을 사용하면 말하는 동안 음성이 OpenAI로 전송돼요. 몽글에 녹음 파일은 저장하지 않아요. 분당 $0.017, 한 번에 최대 1분, 한국 시간 기준 가족 합산 하루 30회까지 연결할 수 있어요. 연결 실패도 한도에 포함될 수 있어요.</p>
      <p>실시간 음성으로 기록하면 발화가 끝난 뒤 그때 받아쓴 글만 OpenAI에 보내 항목별로 나눠요. 몽글이 톡과 기본 브라우저 음성에는 자동 분류 요청을 보내지 않아요. ‘AI로 분류’와 ‘AI로 다시 분류’는 선택한 글 한 건을 보냅니다. AI 분류는 가족 합산 하루 30회로 음성·대화 한도와 별개이며 사용료가 추가돼요. 저장 전 항목과 수치를 확인해 주세요.</p>
      {live&&<VoicePreference uid={account.uid}/>}
      <h3>AI 맞춤 추천</h3>
      <p>‘추천 받기’를 누르면 월령 구간과 선택한 날까지 7일의 기록 요약을 OpenAI로 보내요. 수면과 수유량, 기저귀 횟수, 놀이 유형과 성장일지에 기록한 항목이 포함돼요. 신체 측정값, 메모 원문과 이전 대화는 제외해요. 추천 1회는 몽글이 톡의 가족 GPT 질문 1회로 계산해요.</p>
    </>}
    <h3>몽글이의 답변</h3>
    <p>홈의 기본 피드백과 기본 대화는 이 기기에서 만들어요. {account?.cloud?'몽글이 톡 대화는 가족끼리 공유되지 않아요.':'OpenAI API 키를 설정하면 몽글이 톡은 GPT 모드로 열려요.'} GPT 모드에서 질문을 보내면 질문과 최근 GPT 대화 최대 3쌍, 월령 구간과 수면·행동 요약이 OpenAI로 전송돼요. 질문을 보낼 때 기록 요약에는 일기 원문과 음성, 프로필을 넣지 않아요. 질문에 이름이나 생년월일 등 개인 정보를 넣지 마세요. 응급상황에는 119에 연락하세요.</p>
  </Modal>
}

export function Guide({state,persist,m,open}) {
  const current=getStage(m)
  const [selected,choose]=useState(current.months)
  const [expanded,expand]=useState(0)
  const stage=getStage(selected)
  const checks=state.checks[selected]||[]
  const idx=stages.indexOf(stage)
  const [lo,hi]=rangeOf(selected===current.months?m:selected)
  function jump(s){if(s){choose(s.months);expand(0)}}
  function toggle(i) {
    persist({...state,checks:{...state.checks,[selected]:checks.includes(i)?checks.filter(k=>k!==i):[...checks,i]}})
  }
  return <div className="guide">
    <div className="page-title"><h1>성장 가이드</h1>
      <button className="tint" onClick={()=>jump(current)}><Sprout size={18}/>우리 아이 단계</button></div>
    <div className="age-buttons">{stages.map(s=><button key={s.months} onClick={()=>jump(s)} className={(s===stage?'chosen ':'')+(s===current?'current':'')}>{stageLabel(s.months)}</button>)}</div>
    <div className="board">
      <section className="card panel guide-list">
        <div className="row between stage-top"><span className="badge">{stageLabel(selected)} {selected===0?'돌봄':'발달'}</span><div className="row">
          <button className="icon-btn" disabled={!idx} aria-label="이전 단계" onClick={()=>jump(stages[idx-1])}><ChevronLeft/></button>
          <button className="icon-btn" disabled={idx===stages.length-1} aria-label="다음 단계" onClick={()=>jump(stages[idx+1])}><ChevronRight/></button>
        </div></div>
        <h2>{stage.title}</h2><p>{stage.intro}</p>
        <div className="row between check-count">관찰한 항목 {state.demo?'(예시)':''}<b>{checks.length} / {stage.items.length}</b></div>
        <div className="progress"><i style={{width:checks.length/stage.items.length*100+'%'}}/></div>
        {stage.items.map((item,i)=><div className="check-row" key={item.text}>
          <div className="row">
            <button role="checkbox" aria-checked={checks.includes(i)} className="check-item" onClick={()=>toggle(i)}>
              <span className="checkbox">{checks.includes(i)&&<Check size={16}/>}</span>
              <small>{item.area}</small><b>{item.text}</b>
            </button>
            <button className="icon-btn" aria-expanded={expanded===i} aria-label={item.text+' 놀이 팁'} onClick={()=>expand(expanded===i?-1:i)}><ChevronDown size={19}/></button>
          </div>
          {expanded===i&&<div className="note-box"><Lightbulb size={18}/>{item.tip}</div>}
        </div>)}
        {idx<stages.length-1&&<button className="tint full" onClick={()=>{jump(stages[idx+1]);window.scrollTo(0,0)}}>다음 단계 · {stageLabel(stages[idx+1].months)}<ArrowRight size={17}/></button>}
      </section>
      <aside>
        <section className="card panel guide-help">
          <h2>이 시기의 수면</h2><strong>하루 {lo}~{hi}시간</strong>
          <p>낮잠과 밤잠을 합한 24시간 기준이에요. {selected<12?safeSleep:'매일 비슷한 시간에 자고 일어나도록 도와주세요.'}</p>
          <Source url={sleepURL}>WHO 수면 권장 시간</Source>
        </section>
        <section className="card panel guide-help">
          <h2>이렇게 활용해 보세요</h2>
          <p>아이에게서 본 모습을 체크하고, 오른쪽 화살표를 눌러 함께 할 놀이를 살펴보세요. 체크 수는 관찰 기록이에요. 아이의 발달 점수를 뜻하지 않아요.</p>
          <p>월령이 두 단계 사이라면 앞 단계를 참고하세요. 3주 넘게 일찍 태어났다면 교정 연령을 소아청소년과와 확인해 단계를 선택해 주세요.</p>
          <p>{concern}</p>
          <Source url={stage.url}>{!selected?'UNICEF 신생아 돌봄':'CDC '+stageLabel(selected)+' 발달 지표'}</Source>
        </section>
      </aside>
    </div>
  </div>
}

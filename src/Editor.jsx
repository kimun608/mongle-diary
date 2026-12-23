import React,{useEffect,useState,useRef} from 'react'
import {LoaderCircle, Mic, Square, Sparkles, Trash2, Plus, X, ChevronDown} from 'lucide-react'
import {Modal,Spot,eventTitle} from './ui.jsx'
import {EntryAuthor} from './EntryAuthor.jsx'
import {TimeControls} from './TimeControls.jsx'
import {GrowthFields} from './GrowthDiary.jsx'
import {growthTitle,validGrowth} from './growth.js'
import {QuickDetails,VolumeControl,Choices} from './QuickLog.jsx'
import {quickDraft,completeQuick,onlyClockChanged} from './quick.js'
import {types,timeNow,uid,formatDate,asTime,minutesAt,rollOver,caution,startDay,duration} from './journal.js'
import {parseDiary} from './parse.js'
import {toDrafts} from './classification.js'
import {useClassification} from './useClassification.js'
import {useVoice,OtherReadings,VoiceNotice} from './Voice.jsx'
import './entry-delete.css'

const sample='오후 두 시부터 네 시까지 낮잠 잤고, 오늘 처음 뒤집었어'
function Draft({item,change,remove,birth,now,quick,last}) {
  const {type,text}=item
  const clock=<TimeControls {...{item,birth,now,change}}/>
  if(item.growth)return <div className="draft fast-draft">{clock}<GrowthFields {...{item,change}}/></div>
  if(quick)return <div className="draft fast-draft">
    {type==='sleep'&&clock}
    <QuickDetails {...{item,change,last,birth,now}} option={quick}/>
    {type!=='sleep'&&clock}
    <label className="quick-memo">메모 (선택)
      <input aria-label="기록 내용" maxLength={1990} value={text} onChange={e=>change({text:e.target.value})} placeholder="짧게 덧붙일 내용이 있나요?"/>
    </label>
  </div>
  return <div className="draft">
    <div className="row between">
      <div className="row"><Spot type={type}/>
        <select className="category" aria-label="기록 종류" value={type} onChange={e=>change({type:e.target.value})}>
          {Object.entries(types).map(([k,v])=><option key={k} value={k}>{k==='feed'?'수유·식사':v}</option>)}
        </select></div>
      {remove&&<button type="button" aria-label="이 항목 빼기" className="icon-btn" onClick={remove}><X size={17}/></button>}
    </div>
    {clock}
    {type==='sleep'&&<QuickDetails {...{item,birth,now,change}} option={{key:'sleep'}}/>}
    {type==='feed'&&<Choices label="수유·식사 종류" values={['분유','모유','이유식','식사','간식']} selected={item.feedKind} pick={feedKind=>change({feedKind})}/>}
    {type==='feed'&&<VolumeControl {...{item,change}}/>}
    <input aria-label="기록 내용" maxLength={2000} value={text} onChange={e=>change({text:e.target.value})} placeholder="기억할 내용을 적어 주세요" required={type==='note' || type==='play'}/>
  </div>
}

export function DeleteEntry({entry,dirty,shared,account,remove,saveError,cancel}) {
  const dialog=useRef(null)
  const cancelButton=useRef(null)
  const pending=useRef(false)
  const [busy,wait]=useState(false)
  const [failed,fail]=useState(false)
  const {type,time,day,nap,minutes,ml,text}=entry
  const sleep=type==='sleep'
  const category=entry.growth?growthTitle(entry):sleep?(nap?'낮잠':'밤잠'):type==='feed'?entry.feedKind||'수유·식사':types[type]
  useEffect(()=>{
    const element=dialog.current
    element.showModal()
    cancelButton.current.focus({preventScroll:true})
    return ()=>element.close()
  },[])
  function dismiss() {
    if(pending.current)return
    dialog.current.close()
    cancel()
  }
  async function confirmDelete() {
    if(pending.current)return
    pending.current=true
    wait(true)
    fail(false)
    try {
      // The parent dismisses the editor only after the selected record is removed.
      if(await remove(entry.id)===false)fail(true)
    } catch {
      fail(true)
    } finally {
      pending.current=false
      wait(false)
    }
  }
  return <dialog className="entry-delete-dialog" ref={dialog}
    aria-labelledby="entry-delete-title" aria-describedby="entry-delete-preview entry-delete-warning"
    onCancel={e=>{e.preventDefault();e.stopPropagation();dismiss()}}
    onClick={e=>{if(e.target===dialog.current)dismiss()}}>
    <div className="entry-delete-body">
      <header><h2 id="entry-delete-title">이 기록을 삭제할까요?</h2>
        <button type="button" className="icon-btn" aria-label="삭제 창 닫기" disabled={busy} onClick={dismiss}><X size={21}/></button>
      </header>
      <div id="entry-delete-preview" className="entry-delete-preview">
        <div className="row">
          <span className={'mini '+type} aria-hidden="true"><Spot type={type}/></span>
          <div>
            <b>{category}{sleep&&minutes>0?' · '+duration(minutes):type==='feed'&&ml>0?' · '+ml+'mL':''}</b>
            <span>{formatDate(day)}</span>
            <span>{rollOver(entry)?'전날 ':''}{time}{sleep&&minutes>0?' ~ '+asTime(minutesAt(time)+minutes):''}</span>
          </div>
        </div>
        <EntryAuthor entry={entry} account={account} details/>
        {text&&<p>{text}</p>}
      </div>
      <p id="entry-delete-warning">
        {shared&&'가족의 일기에서도 이 기록이 사라져요. '}
        {dirty&&'수정 중인 내용도 함께 삭제돼요. '}
        삭제한 기록은 복구할 수 없어요.
      </p>
      {!busy&&(failed||saveError)&&<p role="alert" className="warn">{saveError||'기록을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'}</p>}
      <div className="entry-delete-actions">
        <button type="button" ref={cancelButton} disabled={busy} onClick={dismiss}>취소</button>
        <button type="button" className="entry-delete-submit" disabled={busy} aria-busy={busy} onClick={confirmDelete}>
          {busy?<><LoaderCircle size={17} className="spin" aria-hidden="true"/>삭제 중</>:<><Trash2 size={17} aria-hidden="true"/>삭제하기</>}
        </button>
      </div>
    </div>
  </dialog>
}

export function Editor({view,entry,review,quick,last,aiFetch,day,now,profile,demo,close,save,remove,saveError,account,shared=account?.shared}) {
  const [birth,setBirth]=useState(profile.birth)
  const [name,setName]=useState(profile.name)
  const [locked,lock]=useState(false)
  const [words,setWords]=useState('')
  const [clock]=useState(timeNow)
  const [drafts,setDrafts]=useState(()=>review||(entry?[entry]:quick?[quickDraft(quick,day,clock)]:[]))
  const [error,fail]=useState('')
  const [confirm,ask]=useState('')
  const [dirty,mark]=useState(false)
  const [saving,setSaving]=useState(false)
  const pending=useRef(false)
  const sorting=useClassification(aiFetch,name)
  const voice=useVoice(words,transcribe,2000,aiFetch,account?.uid,finalSpeech)
  // This callback captures only the drafts present before the microphone opened.
  function finalSpeech(transcript){
    sorting.run(transcript,clock,rows=>setDrafts([...drafts,...toDrafts(rows,day)]))
  }
  const {listening,field:txt,toggle:record,cancel:stop}=voice
  const deleteButton=useRef(null)
  function transcribe(value) {
    sorting.cancel()
    setWords(value)
    setDrafts(toDrafts(parseDiary(value,clock),day))
    mark(!!value.trim())
  }
  useEffect(()=>{
    if(view==='voice')record()
    if(view==='write')txt.current?.focus()
  },[])
  function update(items){sorting.cancel();setDrafts(items);mark(true);lock(true)}
  function cancel(){if(confirm||pending.current)return;sorting.cancel();stop();if(dirty)ask('discard');else close()}
  const timeEdit=onlyClockChanged(entry,drafts[0])
  const growth=!!drafts[0]?.growth
  const compact=!!review||!!aiFetch&&!entry&&!quick&&!demo
  const fast=!!quick||timeEdit||growth||compact
  async function submit(e) {
    e.preventDefault()
    if(confirm||pending.current||listening||sorting.busy||!drafts.length||invalid||!name.trim())return
    stop()
    const items=drafts.map(x=>{
      const item={...x,example:false,text:x.text.trim(),minutes:x.type==='sleep'?x.minutes:0,ml:x.type==='feed'?x.ml:0,nap:x.type==='sleep'&&x.nap}
      if(item.type!=='feed')delete item.feedKind
      if(item.type!=='sleep'||item.minutes)delete item.timing
      return quick?completeQuick(item):item
    })
    const child={birth,name:name.trim()}
    if(!fast)return save(items,child)
    pending.current=true
    setSaving(true);fail('')
    try{
      if(!await save(items,child,true))fail('저장하지 못했어요. 연결 상태와 다른 기기의 변경 사항을 확인해 주세요.')
    }catch{fail('저장하지 못했어요. 다시 시도해 주세요.')}
    finally{pending.current=false;setSaving(false)}
  }
  const warn=caution(drafts.map(d=>d.text).join(' '))
  const beforeBirth=drafts.some(d=>startDay(d)<birth)
  const invalid=beforeBirth||drafts.some(d=>!d.day||d.day>now||!d.time||(d.type==='sleep'&&(d.minutes>1440||d.minutes<0))||(d.growth?!validGrowth(d):!quick&&['play','note'].includes(d.type)&&!d.text.trim()))
  return <Modal title={review?'분류 결과 확인':quick?quick.label+' 기록':entry?'기록 수정':view==='voice'?'말로 기록하기':'직접 입력'} close={cancel} cls={quick?'editor quick-editor':'editor'}>
    <VoiceNotice voice={voice}/>
    <form onSubmit={submit}>
      {entry&&<EntryAuthor entry={entry} account={account} details/>}
      {review&&<p className="hint">저장하면 기존 메모 한 건이 아래 기록으로 바뀌어요. 항목을 눌러 수정할 수 있어요.</p>}
      {!entry&&!quick&&(!locked||compact)&&<>
        <div className={'voice-entry '+(listening?'listening':'')}>
          <div className="row between"><b role="status">{listening?voice.status:formatDate(day)}</b>
            {locked?<button type="button" className="record-btn" onClick={()=>ask('reset')}>원문 다시 입력</button>:
              !listening&&<button type="button" className="record-btn" disabled={sorting.busy} onClick={record}>
              <Mic size={16}/>{words?'이어서 말하기':'말하기'}
            </button>}
          </div>
          <textarea ref={txt} aria-label="오늘의 이야기" value={words} maxLength={2000} readOnly={listening||locked}
            placeholder={'예) '+sample} onChange={e=>{voice.clear();transcribe(e.target.value)}}/>
          {voice.notice&&<p className="speech-error" role="alert">{voice.notice}</p>}
          <OtherReadings voice={voice}/>
          <div className="row between"><small>{locked?'변경한 내용은 아래 기록에 반영돼요.':voice.phase?'말을 마치면 OpenAI가 기록을 분류해요 · 별도 과금':aiFetch?(words?'말하지 않은 시각은 입력 시작 시각으로 표시해요.':'기록을 눌러 종류와 시간을 수정할 수 있어요.'):'음성 인식은 브라우저의 외부 서비스를 이용할 수 있어요.'}</small>
            {!words&&!listening&&<button className="link purple" type="button" onClick={()=>{voice.clear();transcribe(sample)}}>예시 입력</button>}
          </div>
        </div>
      </>}
      {!entry&&!quick&&locked&&!compact&&<p className="hint">아래에서 내용을 직접 수정하고 있어요. <button type="button" className="link purple" onClick={()=>ask('reset')}>원문 다시 입력</button></p>}
      {demo&&<div className="first-profile"><p className="hint">피드백에 사용할 애칭과 생일을 확인해 주세요. 저장하면 예시 기록은 사라져요.</p>
        <div className="row field-pair"><label>아이 애칭<input required maxLength={10} value={name} onChange={e=>setName(e.target.value)} /></label>
        <label>생년월일<input required type="date" value={birth} min="2000-01-01" max={now} onChange={e=>setBirth(e.target.value)}/></label></div>
      </div>}
      {!entry&&!quick&&!compact&&<>
        <div className="row between draft-title"><b>기록 확인 {drafts.length>0&&<em>{drafts.length}건</em>}</b>
          <button type="button" className="link purple" disabled={listening} onClick={()=>update([...drafts,{id:uid(),time:clock,type:'note',day,minutes:0,nap:false,ml:0,text:''}])}><Plus size={16}/>직접 추가</button>
        </div>
        {!drafts.length&&<p className="hint">이야기를 입력하면 시간과 행동을 여기에 정리해 드려요.</p>}
        {!!drafts.length&&<p className="hint">말하지 않은 시각에는 현재 시간을 넣었어요. 저장 전에 확인해 주세요.</p>}
      </>}
      {warn&&<div className="warn">{warn}</div>}
      {!entry&&!quick&&!listening&&!locked&&aiFetch&&!!drafts.length&&<div className="sort-status">
        {sorting.busy?<span role="status"><LoaderCircle className="spin" size={16}/>말씀하신 내용을 항목별로 나누고 있어요…</span>:
          sorting.status?<span role="status"><Sparkles size={16}/>{sorting.status}</span>:
          drafts.some(d=>d.type==='note')&&<>
            <button className="link purple" type="button" onClick={()=>sorting.run(words,clock,rows=>setDrafts(toDrafts(rows,day)))}>
              <Sparkles size={16}/>AI로 분류</button><small>입력한 글만 OpenAI로 전송 · 별도 과금</small>
          </>}
      </div>}
      <fieldset disabled={listening||saving||sorting.busy}>
        {drafts.map(item=>{
          const fields=<Draft key={item.id} {...{item,birth,now,quick,last}} change={data=>update(drafts.map(e=>e===item?{...e,...data}:e))}
            remove={entry||quick?null:()=>update(drafts.filter(x=>x!==item))}/>
          if(!compact)return fields
          return <details key={item.id} className="spoken-item">
            <summary><Spot type={item.type}/><time>{item.day===day?'':item.day.slice(5).replace('-','/')+' '}{item.time}</time>
              <b>{eventTitle(item)}{item.type==='note'&&item.text?' · '+item.text.slice(0,16)+(item.text.length>16?'…':''):''}</b><ChevronDown size={16}/></summary>
            {fields}
          </details>
        })}
      </fieldset>
      {invalid&&(growth&&!validGrowth(drafts[0])?null:
        <p className="warn">{beforeBirth?'기록이 생일 전에 시작해요. 날짜를 확인해 주세요.':drafts.some(d=>d.type==='sleep'&&d.day>now)?'기상 날짜가 내일이에요. 잠든 날짜나 수면 시간을 확인해 주세요.':'날짜와 시간, 내용이 올바른지 확인해 주세요. 내일 이후에는 기록할 수 없어요.'}</p>)}
      <div className="submit-area">
        {saveError&&<p role="alert" className="warn">{saveError}</p>}
        {(entry||quick||compact)&&error&&!saveError&&<p role="alert" className="warn">{error}</p>}
        <div className={entry&&!review?'entry-edit-actions':undefined}>
          {entry&&!review&&<button ref={deleteButton} className="entry-delete-trigger" type="button" aria-haspopup="dialog" disabled={saving}
            onClick={()=>ask('delete')}><Trash2 size={17} aria-hidden="true"/>기록 삭제</button>}
          {listening?<button key="voice-stop" className="primary full" type="button" onClick={e=>{e.preventDefault();record()}} disabled={voice.phase==='finishing'}><Square size={13} fill="white"/>{voice.phase==='connecting'?'연결 취소':voice.phase==='finishing'?'마무리 중…':'말하기 완료'}</button>:
          sorting.busy?<button key="sorting" type="button" className="tint full" onClick={sorting.cancel}>분류 중지</button>:
          fast?<button key="save" className="primary full" type="submit" aria-busy={saving} disabled={saving||invalid||!name.trim()||!drafts.length}>
            {saving?<><LoaderCircle className="spin" size={18}/>저장 중</>:review?drafts.length+'건으로 변경':timeEdit?'시간 저장':growth?'성장 기록 저장':drafts.length?drafts.length+'건 저장':'저장'}
          </button>:<button key="save-review" type="submit" className="primary full" disabled={!drafts.length||invalid||!name.trim()}><Sparkles size={18}/>저장하고 피드백 보기</button>}
        </div>
      </div>
    </form>
    {confirm==='delete'&&<DeleteEntry {...{entry,dirty,shared,account,remove,saveError}}
      cancel={()=>{ask('');deleteButton.current?.focus({preventScroll:true})}}/>}
    {(confirm==='discard'||confirm==='reset')&&<Modal title={confirm==='reset'?'원문에서 다시 정리할까요?':'입력한 내용을 지울까요?'} close={()=>ask('')} cls="confirm">
      <p>{confirm==='reset'?'직접 수정하거나 추가한 항목은 사라져요.':'지운 내용은 복구할 수 없어요.'}</p>
      <div className="row"><button type="button" className="tint" onClick={()=>ask('')}>취소</button>
      <button type="button" className="primary" onClick={confirm==='reset'?()=>{ask('');lock(false);transcribe(words)}:close}>{confirm==='reset'?'다시 정리':'저장하지 않고 닫기'}</button></div>
    </Modal>}
  </Modal>
}

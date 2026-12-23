import React,{useRef,useState} from 'react'
import {ChevronDown,LoaderCircle,Trash2,Sparkles,Combine} from 'lucide-react'
import {Modal,Spot} from './ui.jsx'
import {EntryAuthor} from './EntryAuthor.jsx'
import {DeleteEntry,Editor} from './Editor.jsx'
import {convertNote} from './classification.js'
import {useClassification} from './useClassification.js'
import {parseDiary} from './parse.js'
import {Choices,QuickDetails,VolumeControl} from './QuickLog.jsx'
import {TimeControls} from './TimeControls.jsx'
import {types,caution,startDay} from './journal.js'
import {feedLabel} from './quick.js'
import './simple-editor.css'

const kinds=['분유','모유','이유식','식사','간식']
const defaultPlay='함께 놀았어요.'
const details={
  diaper:['소변','대변','둘 다'],
  play:['터미타임','책 읽기','까꿍','산책'],
  모유:['왼쪽','오른쪽','양쪽'],
}

function clean(item){
  const next={...item,text:item.text.trim(),example:false}
  if(item.type!=='sleep'){next.minutes=0;next.nap=false}
  if(item.type!=='sleep'||item.minutes)delete next.timing
  if(item.type!=='feed'){next.ml=0;delete next.feedKind}
  return next
}

export function SimpleEditor({entry,now,profile,close,save,remove,saveError,account,aiFetch,repair,shared=account?.shared,last}){
  const [item,setItem]=useState(entry)
  const [review,preview]=useState(null)
  const sorting=useClassification(aiFetch,profile.name)
  const [confirm,ask]=useState('')
  const [saving,wait]=useState(false)
  const [error,report]=useState('')
  const pending=useRef(false)
  const deleteButton=useRef(null)
  const {type,day,time,text,minutes}=item
  const {birth}=profile
  const feed=type==='feed'
  const title=feed?feedLabel(item):types[type]
  const choices=details[feed?title:type]
  const [choice,select]=useState(()=>choices?.find(value=>text===value||text.startsWith(value+' · ')))
  const selected=choices?.includes(choice)&&(text===choice||text.startsWith(choice+' · '))?choice:''
  const memo=selected?text.slice(selected.length).replace(/^ · /,''):text
  const isMeal=feed&&['식사','간식','이유식'].includes(title)
  const dirty=Object.keys(item).some(key=>item[key]!==entry[key])
  const warning=caution(text)
  const invalid=type==='sleep'&&day>now?'기상 날짜가 내일이에요. 잠든 날짜나 수면 시간을 확인해 주세요.':
    !day||!time||day>now||startDay(item)<birth?'기록 날짜와 시각을 확인해 주세요.':
    type==='sleep'&&(minutes<0||minutes>1440)?'수면 시간은 24시간까지 입력할 수 있어요.':
    (type==='note'||type==='play')&&!text.trim()?'메모에 내용을 입력해 주세요.':
    text.length>2000?'내용을 2,000자 이내로 줄여 주세요.':''

  const diaperCount=repair?.originals.filter(row=>row.type==='diaper').length
  const canSort=type==='note'&&entry.type==='note'&&!!text.trim()
  const local=canSort?parseDiary(text,time):[]
  const offline=local.some(row=>row.type!=='note')&&(!aiFetch||!!sorting.status)
  function reclassify(){
    const show=rows=>{
      if(rows.some(row=>row.type!=='note'))preview(convertNote(item,rows))
    }
    if(offline)show(local)
    else sorting.run(text,time,show)
  }
  function change(patch){
    sorting.cancel()
    setItem({...item,...patch})
    report('')
  }
  function pickDetail(value){
    // A specific play replaces the generated placeholder. Keep custom notes.
    const detail=selected===value?'':value
    const playDefault=type==='play'&&entry.text===defaultPlay
    const note=playDefault&&memo===defaultPlay?'':memo
    select(detail)
    change({text:[detail,note].filter(Boolean).join(' · ')||(playDefault?defaultPlay:'')})
  }
  function cancel(){
    if(confirm||pending.current)return
    sorting.cancel()
    if(dirty)ask('discard')
    else close()
  }
  async function submit(event){
    event.preventDefault()
    if(invalid||pending.current||confirm||sorting.busy)return
    if(!dirty){close();return}
    pending.current=true
    wait(true);report('')
    try{
      if(!await save([clean(item)],profile,true))report('저장하지 못했어요. 연결과 다른 기기의 변경 사항을 확인해 주세요.')
    }catch{report('저장하지 못했어요. 다시 시도해 주세요.')}
    finally{pending.current=false;wait(false)}
  }
  async function combine(){
    if(pending.current||!repair||dirty||confirm!=='combine')return
    pending.current=true
    wait(true);report('')
    try{
      if(!await save([repair.result],profile,true,true))report('합치지 못했어요. 창을 닫고 다른 기기에서 바뀐 기록이 있는지 확인해 주세요.')
    }catch{report('연결을 확인하고 다시 시도해 주세요.')}
    finally{pending.current=false;wait(false)}
  }
  if(review)return <Editor {...{entry,now,profile,save,remove,saveError,account,shared,review}}
    day={day} view="edit" close={()=>{preview(null);sorting.cancel()}}/>
  const props={item,change,birth,now}
  const heading=<div className="simple-context">
    <h2><Spot type={type}/>{title} 기록 수정</h2>
    <EntryAuthor entry={entry} account={account} details/>
  </div>
  return <Modal cls="editor simple-editor" title="기록 수정" heading={heading} close={cancel}>
    <form onSubmit={submit}>
      <fieldset disabled={saving||sorting.busy} className="draft simple-fields">
        {repair&&!dirty&&<div className="repair-option">
          <div><strong>한 번에 말한 기록인가요?</strong><small>{time} · {repair.originals.length}건</small></div>
          <button type="button" aria-haspopup="dialog" className="tint" onClick={()=>{report('');ask('combine')}}>
            <Combine size={15} aria-hidden="true"/>한 건으로 합치기
          </button>
        </div>}
        {!repair&&canSort&&(aiFetch||offline)&&<div className="sort-status note-sort">
          <button className="tint full" type="button" onClick={reclassify}>
            {sorting.busy?<LoaderCircle className="spin" size={17}/>:<Sparkles size={17}/>}
            {sorting.busy?'기록을 나누고 있어요…':offline?'기기에서 다시 분류':'AI로 다시 분류'}
          </button>
          <small>{sorting.status||(!offline?'이 메모만 OpenAI로 전송 · 별도 과금 · 저장 전 확인':'저장하기 전에 분류 결과를 볼 수 있어요.')}</small>
        </div>}
        {isMeal&&<QuickDetails {...props} option={{key:'meal'}}/>}
        {choices&&<Choices label={title+' 세부 기록'} values={choices} selected={selected} pick={pickDetail}/>}
        {feed&&<VolumeControl {...props} last={title==='분유'&&last?.id!==entry.id?last:null}/>}
        <TimeControls {...props}/>
        {type==='sleep'&&<QuickDetails {...props} option={{key:'sleep'}}/>}
        <details className="simple-extra" open={entry.type==='note'||!!entry.text&&entry.text!==defaultPlay}>
          <summary>메모 · 종류 변경<ChevronDown size={17} aria-hidden="true"/></summary>
          <textarea rows={2} aria-label="기록 내용" maxLength={2000} value={memo} placeholder="메모 남기기"
            onChange={e=>change({text:[selected,e.target.value].filter(Boolean).join(' · ')})}/>
          <div className="row">
            <select aria-label="기록 종류" value={type} onChange={e=>change({type:e.target.value})}>
              {Object.entries(types).map(([key,label])=><option key={key} value={key}>{key==='feed'?'수유·식사':label}</option>)}
            </select>
            {feed&&<select aria-label="수유·식사 종류" value={title} onChange={e=>change({feedKind:e.target.value})}>
              {!kinds.includes(title)&&<option value={title}>{title}</option>}
              {kinds.map(kind=><option key={kind} value={kind}>{kind}</option>)}
            </select>}
          </div>
        </details>
      </fieldset>
      {warning&&<p className="warn">{warning}</p>}
      {invalid&&<p className="warn" role="alert">{invalid}</p>}
      <div className="submit-area">
        {(saveError||error)&&<p className="warn" role="alert">{saveError||error}</p>}
        <div className="entry-edit-actions">
          <button ref={deleteButton} type="button" className="entry-delete-trigger" disabled={saving||sorting.busy} aria-haspopup="dialog"
            onClick={()=>ask('delete')}><Trash2 size={16} aria-hidden="true"/>기록 삭제</button>
          <button type="submit" className="primary" disabled={saving||sorting.busy||!!invalid} aria-busy={saving}>
            {saving?<><LoaderCircle className="spin" size={17}/>저장 중</>:'저장'}
          </button>
        </div>
      </div>
    </form>
    {confirm==='combine'&&repair&&<Modal title="한 건으로 합칠까요?" cls="repair-review" close={()=>{if(!pending.current)ask('')}}>
      <p>{time}에 남긴 기록 {repair.originals.length}건을 행동·놀이 한 건으로 바꿔요.</p>
      <div className="repair-sample">
        <strong><Spot type="play"/>{repair.title}</strong>
        <p>{repair.result.text}</p>
      </div>
      <p>{diaperCount?'기저귀 교체 횟수가 '+diaperCount+'회 줄어요. ':''}원문은 모두 남아요.{shared&&<><br/>가족 일기에도 반영돼요.</>}</p>
      {(saveError||error)&&<p role="alert" className="warn">{saveError||error}</p>}
      <div className="row">
        <button type="button" className="tint" disabled={saving} onClick={()=>{ask('');report('')}}>취소</button>
        <button type="button" className="primary" disabled={saving} onClick={combine}>
          {saving?<LoaderCircle className="spin" size={17}/>:'합쳐서 저장'}
        </button>
      </div>
    </Modal>}
    {confirm==='delete'&&<DeleteEntry {...{entry,dirty,shared,account,remove,saveError}}
      cancel={()=>{ask('');deleteButton.current?.focus({preventScroll:true})}}/>}
    {confirm==='discard'&&<Modal cls="confirm" title="수정을 취소할까요?" close={()=>ask('')}>
      <p>저장한 기록은 그대로 유지돼요.</p>
      <div className="row">
        <button type="button" className="tint" onClick={()=>ask('')}>계속 수정</button>
        <button type="button" className="primary" onClick={close}>저장하지 않고 닫기</button>
      </div>
    </Modal>}
  </Modal>
}

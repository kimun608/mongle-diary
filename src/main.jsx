import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {House, NotebookText, Sprout, MessageCircleMore, ChevronDown, Bell, Mic, Check, UserRound, ChevronRight,ChartNoAxesCombined,Ruler,LoaderCircle} from 'lucide-react'
import {age,starter,clearExamples,childName,recordsFor,today,getStage,types,formatDate,totals,duration} from './journal.js'
import {Logo,Hero,DateBar,Summary,Timeline,Feedback,GrowthCard,Modal,Calendar,Week} from './ui.jsx'
import {Editor} from './Editor.jsx'
import {SimpleEditor} from './SimpleEditor.jsx'
import {observationRepair} from './observation-repair.js'
import {QuickLog} from './QuickLog.jsx'
import {Patterns} from './Patterns.jsx'
import {GrowthDiary} from './GrowthDiary.jsx'
import {Recommendations,DailyAdvice} from './Recommendations.jsx'
import {lastFormula,quickDraft,completeQuick,runningSleep,wakeNow} from './quick.js'
import {Account} from './Account.jsx'
import {Profile,Guide,InfoPanel} from './pages.jsx'
import {Chat} from './Chat.jsx'
import {attributeEntries} from './attribution.js'
import {EntryAuthor} from './EntryAuthor.jsx'
import avatar from './baby.webp'
import './style.css'
import './compact.css'

const storage='mongle-diary-v1'
const recordViews=['voice','write','edit','quick']
const draftViews=[...recordViews,'profile','setup']
const nav=[['home','홈',House],['journal','육아 기록',NotebookText],['guide','성장 가이드',Sprout],['chat','몽글이 톡',MessageCircleMore]]
const sections=[['list','기록 목록',NotebookText],['patterns','패턴·통계',ChartNoAxesCombined],['growth','성장일지',Ruler]]
function readGuest() {
  try {return localStorage.getItem(storage)} catch {return null}
}
function parseGuest(raw) {
  if(raw===null)return starter(today())
  const value=JSON.parse(raw)
  if(!value?.profile?.birth || !value.profile.name || !Array.isArray(value.entries) || !value.checks)throw Error('bad format')
  return value
}
const conflict='다른 탭에서 기록이 변경됐어요. 덮어쓰지 않도록 저장을 멈췄어요. 입력 내용을 복사한 뒤 창을 닫고 새 기록을 확인해 주세요.'
const unreadable='저장된 기록을 읽을 수 없어 예시를 보여 드려요. 원래 기록을 보호하기 위해 저장을 멈췄어요.'
function App({accountButton,account,remote,write,problem,busy,chatFetch,aiFetch,familyNotice,chatFamily}) {
  const snapshot=useRef(null)
  const [initial]=useState(()=>{
    if(account)return {state:remote||starter(today())}
    snapshot.current=readGuest()
    try {return {state:parseGuest(snapshot.current)}}catch{return {state:starter(today()),error:unreadable}}
  })
  const [state,set]=useState(initial.state)
  const [saveError,setError]=useState(initial.error||'')
  const [now,setNow]=useState(today)
  const [day,setDay]=useState(today)
  const [page,setPage]=useState('home')
  const [section,setSection]=useState('list')
  const [topic,setTopic]=useState('종합')
  const [view,show]=useState(chatFamily?.resume?'chat':'')
  const [filter,select]=useState('all')
  const [target,edit]=useState(null)
  const [quick,setQuick]=useState(null)
  const [recent,setRecent]=useState([])
  const [messages,update]=useState([])
  const [seen,mark]=useState(false)
  const [toast,tell]=useState('')
  const [action,setAction]=useState(null)
  const tapLock=useRef(false)
  const lastTap=useRef(null)
  const [tapBusy,setTapBusy]=useState(false)
  const [deleteError,deleteFail]=useState('')
  // Hold incoming changes while an editor owns the current snapshot. Its save
  // is reconciled with the latest server state in the Firestore transaction.
  useEffect(()=>{
    if(!account?.cloud||!remote||busy||problem||draftViews.includes(view))return
    set(remote)
    if(day<remote.profile.birth)setDay(today())
  },[remote,account?.cloud,busy,problem,view,day])
  useEffect(()=>{
    const timer=setInterval(()=>{if(today()!==now){if(!view&&day===now){setDay(today());update([])}setNow(today())}},30000)
    return ()=>clearInterval(timer)
  },[day,now,view])
  useEffect(()=>{
    if(!toast)return
    const timer=setTimeout(()=>tell(''),3000)
    return ()=>clearTimeout(timer)
  },[toast])
  useEffect(()=>{
    if(!action||tapBusy||action.failed)return
    const timer=setTimeout(()=>setAction(null),7000)
    return ()=>clearTimeout(timer)
  },[action,tapBusy])
  useEffect(()=>{if(view)setAction(null)},[view])
  useEffect(()=>{
    if(account)return
    const refresh=event=>{
      if(event && event.key!==storage && event.key!==null)return
      const raw=readGuest()
      if(snapshot.current===raw)return
      if(draftViews.includes(view)){setError(conflict);return}
      try {
        const latest=parseGuest(raw)
        snapshot.current=raw
        set(latest)
        if(day<latest.profile.birth)setDay(today())
        update([]);setRecent([]);show('');setError('')
        tell('다른 탭에서 변경한 기록을 불러왔어요.')
      } catch {setError(unreadable)}
    }
    window.addEventListener('storage',refresh)
    refresh()
    return ()=>window.removeEventListener('storage',refresh)
  },[account,view,day])
  const persist=value=>{
    if(account){set(value);write(value,state);return true}
    if(saveError===unreadable)return false
    try{
      if(localStorage.getItem(storage)!==snapshot.current){setError(conflict);return false}
      const text=JSON.stringify(value)
      localStorage.setItem(storage,text)
      snapshot.current=text
      set(value);setError('');return true
    }catch{setError('기기에 저장하지 못했어요. 브라우저의 저장 권한과 남은 저장 공간을 확인해 주세요.');return false}
  }
  const {profile,entries,demo}=state
  const birth=profile.birth
  const {months:m,days}=age(birth,day)
  const checks=state.checks[getStage(m).months] || []
  const list=recordsFor(entries,day)
  const activeSleep=runningSleep(entries,day,now)
  const isToday=day===now
  const label=childName(profile.name)
  const close=()=>{deleteFail('');show('')}
  function change(date) {
    if(date<birth || date>now)return
    setAction(null)
    if(date!==day)update([])
    setDay(date)
    close()
  }
  function go(to,f='all',part='list') {
    setAction(null)
    if(to==='chat'){show(to);return}
    setSection(part);setPage(to);select(f);close();window.scrollTo(0,0)
  }
  function pickQuick(option){
    if(tapLock.current)return
    if(option.key==='growth'){setQuick(option);deleteFail('');show('quick');return}
    const time=performance.now()
    if(lastTap.current?.key===option.key&&time-lastTap.current.time<650)return
    lastTap.current={key:option.key,time}
    const draft=quickDraft(option,day)
    if(draft.type==='sleep'){
      if(activeSleep){
        const end=wakeNow(activeSleep,birth,now)
        if(!end){pick(activeSleep);return}
        const [item]=attributeEntries([{...activeSleep,...end,timing:false}],account,activeSleep)
        commitTap({item,label:'기상',previous:activeSleep,at:draft.time})
        return
      }
      draft.timing=day===now
      draft.nap=draft.time>='06:00'&&draft.time<'18:00'
    }
    const [item]=attributeEntries([completeQuick({...draft,example:false})],account)
    const record={item,label:option.label}
    if(demo){setQuick(record);show('setup');return}
    commitTap(record)
  }
  async function commitTap(record,undo=false,child=profile){
    if(tapLock.current)return
    const {item,previous}=record
    const existing=entries.find(e=>e.id===item.id)
    const expected=undo?item:previous
    if(expected&&(!existing||Object.keys(existing).length!==Object.keys(expected).length||Object.keys(expected).some(k=>existing[k]!==expected[k]))){
      setAction(null);tell('기록이 바뀌었어요. 다시 확인해 주세요.');return
    }
    if(!expected&&existing){setAction(null);tell('이미 저장된 기록이에요.');return}
    tapLock.current=true;setTapBusy(true);setAction(null);tell('')
    const base=clearExamples(state)
    const retained=base.entries.filter(e=>e.id!==item.id)
    const updated=undo?previous:item
    const next={...base,profile:child,entries:updated?[updated,...retained]:retained}
    try{
      const saved=account?.cloud?!busy&&!problem&&await write(next,state,true):persist(next)
      if(!saved)throw Error()
      update([]);deleteFail('')
      if(undo){lastTap.current=null;tell('방금 한 기록을 취소했어요.')}
      else{
        if(view==='setup'){close();setDay(item.day)}
        if(page==='journal')select('all')
        setAction({item,previous,label:record.label,at:record.at})
      }
    }catch{
      if(view==='setup')deleteFail('저장하지 못했어요. 연결 상태를 확인해 주세요.')
      else setAction({...record,failed:true,undo})
    }finally{tapLock.current=false;setTapBusy(false)}
  }
  async function save(drafts,newProfile,fast=false,merge=false) {
    const modifying=view==='edit'
    if(merge&&(!modifying||!repair))return false
    const originals=merge?repair.originals.map(e=>e.id):null
    const items=attributeEntries(merge?[repair.result]:drafts,account,modifying?target:null)
    const base=clearExamples(state)
    const rest=modifying ? base.entries.filter(e=>originals?!originals.includes(e.id):e.id!==target.id):base.entries
    const next={...base,profile:newProfile,entries:[...items,...rest]}
    if(fast&&account?.cloud){
      if(busy||problem||!await write(next,state,true,originals))return false
    }else if(!persist(next))return false
    setDay(items[0].day)
    if(page==='journal')select('all')
    setRecent(items);update([])
    if(fast){
      const item=items[0]
      close()
      tell(merge?originals.length+'건을 한 건으로 합쳤어요.':modifying?'기록을 수정했어요.':view==='quick'?quick.label+' · '+item.time+' 기록했어요.':items.length+'건을 기록했어요.')
    }else show('result')
    return true
  }
  const pick=e=>{deleteFail('');edit(entries.find(item=>item.id===e.id));show('edit')}
  async function remove(id){
    if(!target||target.id!==id||!entries.some(e=>e.id===id))return false
    const next={...state,entries:entries.filter(e=>e.id!==id)}
    if(account?.cloud){
      deleteFail('')
      if(busy||problem){deleteFail('이전 기록을 먼저 저장해 주세요.');return false}
      if(!await write(next,state,true)){
        deleteFail('삭제를 확인할 수 없어요. 창을 닫고 최근 변경 내용과 연결 상태를 확인해 주세요.')
        return false
      }
    }else if(!persist(next))return false
    update([]);edit(null);close();tell('기록을 삭제했어요.')
    return true
  }
  function saveProfile(p) {
    const base=clearExamples(state)
    if(!persist({...base,profile:p}))return
    if(day<p.birth)setDay(now)
    update([]);close()
    tell(demo?'이제 우리 아이의 기록을 시작해 보세요.':'프로필을 저장했어요.')
  }
  const advise=aiFetch?focus=>{setTopic(focus);show('advice')}:null
  const common={open:show,entries:list,m,checks,advise}
  const simple=view==='edit'&&!demo&&target&&!target.growth
  const repair=simple&&(!account?.cloud||target.authorUid)?observationRepair(entries,target):null
  function openList(date){change(date);go('journal')}
  const resultDays=[...new Set(recent.map(e=>e.day))]
  const sum=totals(list.filter(e=>e.type===filter))
  return <>
    <header className="top"><div className="wrap top-inner">
      <button className="brand" onClick={()=>go('home')}><Logo/>몽글</button>
      <nav>{nav.map(([key,text,Icon])=><button key={key} className={(view==='chat'?view:page)===key?'active':''}
        onClick={()=>go(key)}><Icon size={20} strokeWidth={2.1}/>{text}</button>)}</nav>
      <div className="user-area">
        <button className={'icon-btn bell '+(!seen?'unread':'')} aria-label="알림" onClick={()=>{mark(true);show('notices')}}><Bell size={22}/></button>
        <span className="divider"/>
        <button className="user" onClick={()=>show('profile')} aria-label="아이 프로필 설정">
          {demo?<img alt="" src={avatar}/>:<span><UserRound size={19}/></span>}<b>{label}</b><ChevronDown size={16}/>
        </button>
        {accountButton}
      </div>
    </div></header>
    <main className="wrap">
      {familyNotice}
      {problem&&<div className="warn" role="alert">{problem}</div>}
      {saveError&&<div className="warn" role="alert">{saveError}</div>}
      {page!=='guide' ? <>
        <div className="page-title">
          <div className="identity"><h1>{page==='home'?label+'의 하루':'육아 기록'}</h1>
            <button className="badge" onClick={()=>show('profile')}>생후 {m>0?m+'개월 ':''}{days}일</button>
          </div>
          <DateBar {...{day,now,birth,change}} open={()=>show('calendar')}/>
        </div>
        {page==='home'&&<Hero open={show} isToday={isToday} entries={list} demo={demo}/>}
        {page==='journal'&&<div role="group" aria-label="육아 기록 메뉴" className="journal-nav">
          {sections.map(([key,title,Icon])=><button key={key} aria-current={section===key?'page':undefined} onClick={()=>go('journal','all',key)}><Icon size={17}/>{title}</button>)}
        </div>}
        {section==='list'&&<QuickLog pick={pickQuick} busy={tapBusy||busy} sleep={activeSleep}/>}
        {page==='home'?<>
          <Summary entries={list} select={t=>go('journal',t)} m={m}/>
          <div className="board">
            <Timeline account={account} entries={list.slice(0,5)} heading={<>{isToday?'오늘':'이날'}의 기록 {demo&&<span className="sample">예시</span>}</>} edit={pick} all={()=>go('journal')} open={show}/>
            <aside>
              {aiFetch&&!demo?<DailyAdvice {...{...common,day,demo}} all={entries} request={aiFetch}/>:<Feedback {...common}/>}
              <GrowthCard months={m} checks={checks} go={()=>go('guide')}/>
            </aside>
          </div>
        </>:section==='patterns'?<Patterns {...{entries,day,birth,m,advise}} change={openList}/>:
          section==='growth'?<>
            <GrowthDiary {...{entries,day,birth,account,advise}} edit={pick} change={openList} add={()=>pickQuick({key:'growth',label:'성장',type:'note'})}/>
          </>:<>
          <div className="journal-tools row between">
            <div className="tabs">{Object.entries({all:'전체',...types}).map(([t,name])=>
              <button key={t} className={t===filter?'chosen':''} onClick={()=>select(t)}>{t==='feed'?'수유·식사':name}</button>)}</div>
            <button className="primary" onClick={()=>show('voice')}><Mic size={18}/>말로 기록하기</button>
          </div>
          <div className="board">
            <Timeline account={account} entries={list.filter(e=>filter==='all'||e.type===filter)} edit={pick} open={show}
              heading={<>{filter==='all'?'전체 기록 '+list.length+'건':types[filter]+' '+sum[filter]+'건'} {demo&&<span className="sample">예시</span>}</>}
              subtitle={filter==='sleep'?(sum.overlap?'시간이 겹치는 수면 기록을 확인해 주세요.':'총 '+duration(sum.minutes)+' · 낮잠 '+sum.naps+'회 · 밤잠은 깬 날에 합산해요.'):filter==='feed'&&sum.ml?'입력한 양의 합계 '+sum.ml+'mL':''}/>
            <aside><Week {...{entries,day,birth,change,filter}}/><Feedback {...common}/><GrowthCard months={m} checks={checks} go={()=>go('guide')}/></aside>
          </div>
        </>}
      </>:<Guide key={m+'-'+demo} state={state} persist={persist} m={m} open={show}/>}
      <footer>
        {demo&&<button onClick={()=>show('profile')}>예시 기록을 보고 있어요. <b>우리 아이로 시작하기</b><ChevronRight size={14}/></button>}
        <button onClick={()=>show('info')}>피드백 기준과 개인정보 안내</button>
      </footer>
    </main>
    {view==='calendar'&&<Calendar {...{day,birth,now,entries,change,close}}/>}
    {view==='advice'&&aiFetch&&<Recommendations {...{...common,day,demo,topic,close}} all={entries} request={aiFetch} journal={()=>go('journal')}/>}
    {view==='profile'&&<Profile {...{state,saveProfile,close,now,account,saveError}}/>}
    {view==='setup'&&<Profile {...{state,now,account}} action={quick.label} busy={tapBusy}
      saveProfile={child=>commitTap({...quick,item:{...quick.item,day:quick.item.day<child.birth?now:quick.item.day}},false,child)}
      close={()=>{if(!tapLock.current)close()}} saveError={saveError||deleteError}/>}
    {view==='info'&&<InfoPanel m={m} close={close} account={account} live={!!aiFetch}/>}
    {view==='notices'&&<Modal title="알림" close={close}>
      <div className="notifications">
        {demo&&<button onClick={()=>show('profile')}><b>우리 아이로 시작하기</b><p>지금은 예시 기록이에요. 이름과 생일을 설정해 주세요.</p></button>}
        <button onClick={()=>go('guide')}><b>이달의 성장 가이드</b><p>{getStage(m).intro}</p></button>
        <button onClick={()=>show('voice')}><b>하루 기록 남기기</b><p>잠든 시간과 깬 시간, 기억하고 싶은 순간을 말로 들려주세요.</p></button>
      </div>
    </Modal>}
    {view==='chat'&&<Chat {...{...common,day,messages,update,close,profile,demo,chatFetch,aiFetch,chatFamily}} all={entries} voiceUid={account?.uid}/>}
    {simple?<SimpleEditor key={target.id} {...{profile,now,day,save,close,remove,account,aiFetch,repair}} entry={target}
      last={lastFormula(entries.filter(e=>e.id!==target.id),target.day)} saveError={deleteError||saveError||problem}/>:
    recordViews.includes(view)&&<Editor key={view} {...{view,demo,profile,now,day,save,close,remove,account,aiFetch}} entry={view==='edit'?target:null}
      quick={view==='quick'?quick:null}
      saveError={deleteError||saveError||(view==='quick'&&problem)} shared={account?.shared}/>}
    {view==='result'&&<Modal title={problem||saveError?'저장하지 못했어요':busy?'저장하고 있어요':recent.length+'건을 기록했어요'} close={close} cls="result-modal">
      {(problem||saveError)&&<p className="warn" role="alert">{problem||'기기의 브라우저 저장 공간이 부족해요.'}</p>}
      {resultDays.map(date=><React.Fragment key={date}>
        <div className="saved-list"><strong>{formatDate(date)}</strong>
          {recent.filter(e=>e.day===date).map(e=><p key={e.id}><Check size={16}/><span>{e.text||types[e.type]}</span><EntryAuthor entry={e} account={account}/></p>)}
        </div>
        <Feedback {...common} entries={recordsFor(entries,date)} m={age(birth,date).months} checks={state.checks[getStage(age(birth,date).months).months]||[]}
          recent={recent.filter(e=>e.day===date)} open={to=>{change(date);show(to)}}/>
      </React.Fragment>)}
      <p className="hint">참고용 자동 피드백이에요. 건강이나 발달이 걱정되면 소아청소년과에 상담해 주세요.</p>
      <button className="primary full" onClick={close}>확인</button>
    </Modal>}
    {!view&&tapBusy&&<div className="toast" role="status"><LoaderCircle className="spin" size={17}/>저장 중</div>}
    {!view&&!tapBusy&&action&&<div className="toast quick-toast" role={action.failed?'alert':'status'}>
      {action.failed?<><span>{action.undo?'취소하지 못했어요':'저장하지 못했어요'}</span>
        <button onClick={()=>commitTap(action,action.undo)}>다시 시도</button><button onClick={()=>setAction(null)}>닫기</button></>:
        <><Check size={17}/><span>{action.at||action.item.time} {action.label} 기록</span>
          <button onClick={()=>pick(action.item)}>수정</button>
          <button onClick={()=>commitTap(action,true)}>실행 취소</button></>}
    </div>}
    {!action&&!tapBusy&&toast&&<div className="toast" role="status"><Check size={17}/>{toast}</div>}
  </>
}
const root=createRoot(document.querySelector('#root'))
if(import.meta.env.MODE==='firebase'){
  root.render(<main className="login-page" role="status">몽글에 연결하고 있어요…</main>)
  import('./cloud.jsx').then(({mountCloud})=>mountCloud(root,App)).catch(()=>{
    root.render(<main className="login-page"><section className="login-card">
      <Logo/><h1>몽글에 연결할 수 없어요</h1>
      <p role="alert">인터넷 연결을 확인하고 다시 시도해 주세요.</p>
      <button className="primary full" onClick={()=>location.reload()}>다시 시도</button>
    </section></main>)
  })
}else root.render(<Account App={App}/>)

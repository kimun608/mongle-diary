import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {initializeApp} from 'firebase/app'
import {
  browserLocalPersistence, getAuth, getRedirectResult, GoogleAuthProvider,
  onAuthStateChanged, setPersistence, signInWithPopup, signInWithRedirect, signOut,
} from 'firebase/auth'
import {doc, getFirestore, onSnapshot, runTransaction} from 'firebase/firestore'
import {Download, LoaderCircle, LogOut, RefreshCw, UsersRound} from 'lucide-react'
import {FamilyPanel} from './FamilyPanel.jsx'
import {mergeDiary} from './diary-merge.js'
import {GoogleIcon} from './Account.jsx'
import {Logo, Modal} from './ui.jsx'
import bear from './mongle.webp'

function loginMessage(error) {
  switch (error.code) {
    case 'auth/cancelled-popup-request':
    case 'auth/popup-closed-by-user': return '로그인 창이 닫혔어요. 다시 로그인해 주세요.'
    case 'auth/web-storage-unsupported': return '이 브라우저에서 사이트 데이터 저장을 허용한 뒤 다시 열어 주세요.'
    case 'auth/network-request-failed': return '인터넷 연결을 확인하고 다시 시도해 주세요.'
    case 'auth/unauthorized-domain': return '이 주소에서는 로그인할 수 없어요. 몽글의 공식 주소에서 다시 열어 주세요.'
    case 'auth/operation-not-allowed': return 'Google 로그인이 아직 설정되지 않았어요. 앱 관리자에게 문의해 주세요.'
    case 'auth/too-many-requests': return '로그인 시도가 많아요. 잠시 후 다시 시도해 주세요.'
    default: return 'Google 로그인에 실패했어요. Chrome이나 Safari에서 다시 시도해 주세요.'
  }
}

function LoginPage({children}) {
  return <main className="login-page">
    <section className="login-panel card">
      <div className="login-sky"><img src={bear} alt="별을 안은 몽글이"/></div>
      <div className="login-main">
        <div className="brand"><Logo/>몽글</div>
        <h1>우리 아이의 하루를 담아요</h1>
        {children}
      </div>
    </section>
  </main>
}

function Login({auth, error, report}) {
  const [busy, wait] = useState(false)
  async function start(redirect) {
    wait(true)
    report('')
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({prompt:'select_account'})
    try {
      if (redirect) return await signInWithRedirect(auth, provider)
      try {
        await signInWithPopup(auth, provider)
      } catch (e) {
        if (!['auth/popup-blocked','auth/operation-not-supported-in-this-environment'].includes(e.code)) throw e
        await signInWithRedirect(auth, provider)
      }
    } catch (e) {
      report(loginMessage(e))
      wait(false)
    }
  }
  return <LoginPage>
    <p>각자의 Google 계정으로 로그인하고<br/>가족 초대를 수락하면 함께 기록할 수 있어요.</p>
    {error && <p className="warn" role="alert">{error}</p>}
    <button className="account-btn full" style={{height:44}} disabled={busy}
      onClick={()=>start(window.matchMedia('(pointer: coarse)').matches)}>
      {busy ? <LoaderCircle className="spin" size={18}/> : <GoogleIcon/>}
      {busy ? '로그인 중' : 'Google 계정으로 로그인'}
    </button>
    {error && <button className="link purple" disabled={busy} onClick={()=>start(true)}>이 창에서 로그인하기</button>}
    <small>가족 초대는 로그인 후 확인할 수 있어요.<br/>공용 기기에서는 사용 후 로그아웃해 주세요.</small>
  </LoginPage>
}

function readDiary(snapshot) {
  if (!snapshot.exists()) return {state:null, version:0}
  const {state, version} = snapshot.data()
  if (!Number.isSafeInteger(version) || version < 1 || typeof state?.demo !== 'boolean' ||
      typeof state.profile?.name !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(state.profile.birth) ||
      !Array.isArray(state.entries) || !state.entries.every(entry=>entry && typeof entry.id === 'string' &&
        typeof entry.text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.day) && /^\d{2}:\d{2}$/.test(entry.time) &&
        ['sleep','feed','diaper','play','note'].includes(entry.type)) ||
      !state.checks || typeof state.checks !== 'object' || Array.isArray(state.checks) ||
      !Object.values(state.checks).every(Array.isArray)) throw Error('invalid-diary')
  return {state, version}
}

// Always rebase the same local change if Firestore retries this transaction.
export async function commitDiary(transaction, ref, expected, state, base, originals) {
  const current = readDiary(await transaction.get(ref))
  if (!base && current.version !== expected) throw Error('conflict')
  const saved = {state:base ? mergeDiary(base,state,current.state,originals) : state, version:current.version + 1}
  transaction.set(ref, saved)
  return saved
}

function saveMessage(error) {
  if (error.message === 'conflict') return '다른 기기에서 같은 기록을 변경했어요. 가족 공유 메뉴에서 내 변경 내용을 내려받고 최신 기록을 불러와 주세요.'
  if (error.code === 'permission-denied') return '저장 권한을 확인할 수 없어요. 가족 메뉴에서 현재 기록을 내려받고 다시 로그인해 주세요.'
  if (error.code === 'invalid-argument') return '기록의 형식이나 용량을 확인해 주세요. 가족 메뉴에서 현재 기록을 내려받을 수 있어요.'
  return '클라우드에 저장하지 못했어요. 인터넷 연결을 확인한 뒤 가족 메뉴에서 다시 저장해 주세요.'
}

function downloadDiary(state) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)], {type:'application/json'}))
  link.download = 'mongle-diary.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href), 10000)
}

export async function requestChat(auth, user, enabled, url, options = {}) {
  if (!['/api/status','/api/chat','/api/live','/api/classify'].includes(url)) throw Error('invalid-endpoint')
  if (!enabled) {
    const status = url === '/api/status'
    return new Response(JSON.stringify(status ? {available:false} : {error:'기본 모드를 이용해 주세요.'}),
      {status:status ? 200 : 503, headers:{'Content-Type':'application/json'}})
  }
  const response = await authenticatedFetch(auth,user,url,options)
  if (url === '/api/status' && response.status === 403) return Response.json({available:false, restricted:true})
  return response
}

async function authenticatedFetch(auth,user,url,options) {
  if (auth.currentUser?.uid !== user.uid) throw Error('signed-out')
  const token = await user.getIdToken()
  if (auth.currentUser?.uid !== user.uid) throw Error('signed-out')
  const headers = new Headers(options.headers)
  headers.set('Authorization', 'Bearer ' + token)
  // Call the streaming endpoint directly so Hosting cannot buffer chat chunks.
  const endpoint = new URL('https://asia-northeast3-mongle-diary-518116.cloudfunctions.net/mongleChat' + url)
  return fetch(endpoint, {...options, headers, redirect:'error', credentials:'omit'})
}

function FamilyAccount({App, auth, db, user, chatEnabled}) {
  const [family,setFamily]=useState(null)
  const [resumeChat,setResumeChat]=useState(null)
  const [loading,wait]=useState(false)
  const [error,report]=useState('')
  const flight=useRef(null)
  const run=useCallback(async (request, background=false, fromChat=false)=>{
    if(flight.current?.write || (background && flight.current))return false
    flight.current?.controller.abort()
    const controller=new AbortController()
    flight.current={controller,write:!!request}
    const timer=setTimeout(()=>controller.abort(),20000)
    if(!background){wait(true);report('')}
    try{
      const response=await authenticatedFetch(auth,user,'/api/family',{
        cache:'no-store',signal:controller.signal,
        ...(request?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)}:{})
      })
      const value=await response.json()
      if(flight.current?.controller!==controller || auth.currentUser?.uid!==user.uid)return false
      if(!response.ok){
        if(!background)report(value.error||'가족 설정을 확인할 수 없어요. 다시 시도해 주세요.')
        return false
      }
      if(!['personal','owner','invited','member'].includes(value.role) ||
        (value.role==='member'&&(!value.ownerUid||value.memberUid!==user.uid||!value.membershipId)))throw Error()
      // Return to chat after accepting there, but never carry the personal
      // diary's messages or unsent question across the change of diary.
      if(request?.action==='accept' && fromChat && value.role==='member')setResumeChat(value.membershipId)
      setFamily(value)
      if(!background)report('')
      return true
    }catch{
      if(!background&&flight.current?.controller===controller)report('가족 설정에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.')
      return false
    }finally{
      clearTimeout(timer)
      if(flight.current?.controller===controller){flight.current=null;wait(false)}
    }
  },[auth,user])
  useEffect(()=>{
    run()
    const onVisible=()=>{if(!document.hidden)run(null,true)}
    document.addEventListener('visibilitychange',onVisible)
    return ()=>{
      document.removeEventListener('visibilitychange',onVisible)
      flight.current?.controller.abort()
      flight.current=null
    }
  },[run])
  useEffect(()=>{
    if(!family)return
    const timer=setInterval(()=>{if(!document.hidden)run(null,true)},family.inviteId?20000:120000)
    return ()=>clearInterval(timer)
  },[run,family?.role,family?.inviteId])
  if(!family)return <LoginPage>
    {error?<><p role="alert">{error}</p><button className="tint full" onClick={()=>run()}>다시 연결하기</button>
      <button className="link full" onClick={()=>signOut(auth)}>로그아웃</button></>:<p role="status">내 기록을 확인하고 있어요.</p>}
  </LoginPage>
  const diaryUid=family.role==='member'?family.ownerUid:user.uid
  return <Diary key={diaryUid} {...{App,auth,db,user,chatEnabled,diaryUid,family,run,loading,error,resumeChat}}/>
}

function Diary({App, auth, db, user, chatEnabled,diaryUid,family,run,loading,error,resumeChat}) {
  const shared=!!family.membershipId
  const partnerUid=shared?(family.role==='owner'?family.memberUid:family.ownerUid):null
  const account = {uid:user.uid, name:user.displayName || '보호자', email:user.email || '', cloud:true,shared,partnerUid}
  const ref = useMemo(()=>doc(db, 'diaries', diaryUid), [db,diaryUid])
  const [remote, setRemote] = useState(undefined)
  const [busy, wait] = useState(false)
  const [problem, report] = useState('')
  const [readError, warn] = useState('')
  const [visible, show] = useState(false)
  const [logoutError, fail] = useState('')
  const [stale,setStale]=useState(false)
  const queue = useRef(Promise.resolve())
  const pending = useRef(null)
  const writing = useRef(0)
  const mounted=useRef(true)
  function receive(saved){
    setRemote(prev=>!prev||prev.version<saved.version?saved:prev)
  }
  useEffect(()=>{
    mounted.current=true
    const timer = setTimeout(()=>warn('클라우드에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'),15000)
    const unsubscribe = onSnapshot(ref, {includeMetadataChanges:true}, snapshot=>{
      if(snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites)return
      clearTimeout(timer)
      try{
        receive(readDiary(snapshot))
        warn('')
      }catch{warn('기록 형식을 확인할 수 없어 불러오지 못했어요. 앱 관리자에게 문의해 주세요.')}
    }, err=>{
      clearTimeout(timer)
      if(err.code==='permission-denied'){
        // Stop rendering a revoked diary, including drafts and chat messages.
        setRemote(undefined)
        run()
      }
      warn('계정의 기록을 불러올 수 없어요. 인터넷 연결과 공유 상태를 확인해 주세요.')
    })
    return ()=>{mounted.current=false;clearTimeout(timer);unsubscribe()}
  }, [ref,run])

  useEffect(()=>{
    if (!busy && !problem) return
    const guard = e=>{e.preventDefault(); e.returnValue = ''}
    window.addEventListener('beforeunload', guard)
    return ()=>window.removeEventListener('beforeunload', guard)
  }, [busy, problem])

  // Preserve order even for multiple quick checkmarks. Each transaction applies
  // only the difference between the two snapshots, not a stale complete diary.
  function write(state,base,waitForCommit=false,originals){
    if(!waitForCommit)pending.current={state,base:pending.current?.base||base}
    writing.current++
    wait(true)
    const job=queue.current.then(async previous=>{
      if(!mounted.current || auth.currentUser?.uid!==user.uid || previous===false)return false
      try{
        const saved=await runTransaction(db, tx=>commitDiary(tx,ref,remote.version,state,base,originals))
        if(!mounted.current)return false
        receive(saved)
        if(pending.current?.state===state)pending.current=null
        else if(pending.current)pending.current.base=state
        report('');setStale(false)
        return true
      }catch(e){
        if(e.code==='permission-denied')run()
        if(!waitForCommit){setStale(e.message==='conflict');report(saveMessage(e))}
        return false
      }
    }).finally(()=>{
      if(!--writing.current){wait(false);queue.current=Promise.resolve()}
    })
    queue.current=job
    return job
  }

  async function logout() {
    if (writing.current || (pending.current && !window.confirm('아직 저장되지 않은 변경사항이 사라져요. 로그아웃할까요?'))) return
    try { await signOut(auth) }
    catch { fail('로그아웃하지 못했어요. 연결을 확인해 주세요.') }
  }
  const exit = <button className="tint full" disabled={busy||loading} onClick={logout}><LogOut size={18}/>로그아웃</button>
  const refresh = <button className="link purple" disabled={busy} onClick={()=>location.reload()}>
    <RefreshCw size={15}/>{stale ? '새 기록 불러오기' : '다시 연결하기'}
  </button>
  if (remote === undefined) return <LoginPage>
    {readError ? <><p className="warn" role="alert">{readError}</p>{refresh}{exit}</> :
      <p role="status"><LoaderCircle className="spin" size={18}/> 기록을 불러오고 있어요.</p>}
    {logoutError && <p role="alert">{logoutError}</p>}
  </LoginPage>

  const open=()=>{show('account');run(null,true)}
  const chatFamily={
    role:family.role,
    resume:!!resumeChat && family.membershipId===resumeChat,
    open:()=>{show('chat');run(null,true)},
  }
  const accountButton = <button className="account-btn family-link" aria-label="Google 계정과 가족 공유" onClick={open}>
    <UsersRound size={17}/><span>{shared?'우리 가족':'가족 공유'}</span><b>가족</b>
  </button>
  const familyNotice=family.role==='invited'?<div className="family-invite" role="status">
    <UsersRound size={18}/><span>초대를 수락하면 가족 기록과 GPT를 함께 쓸 수 있어요.</span><button className="tint" onClick={open}>초대 확인</button>
  </div>:null
  const chatFetch = async (url, options)=>{
    const response=await requestChat(auth, user, chatEnabled, url, options)
    // An invite may have arrived while the app was already open.
    if(url==='/api/status' && family.role==='personal')run(null,true)
    return response
  }
  return <>
    {readError && <div className="wrap"><div role="status" className="warn">{readError} {refresh}</div></div>}
    <App {...{accountButton,account,familyNotice,write,problem,busy,chatFetch,chatFamily}} remote={remote.state}
      aiFetch={chatEnabled&&['owner','member'].includes(family.role)?chatFetch:null}/>
    {visible && <Modal title="Google 계정과 가족 공유" cls="account" close={()=>{if(!loading)show(false)}}>
      <div className="row account-info"><GoogleIcon/><div><b>{account.name}</b><p>{account.email}</p></div></div>
      <FamilyPanel key={family.role+'-'+(family.inviteId||family.membershipId||'')} {...{family,user,loading,error}}
        run={request=>run(request,false,visible==='chat')} blocked={busy||!!problem}/>
      {busy && <p role="status">기록을 저장하고 있어요.</p>}
      {problem && pending.current && <>
        <p role="alert" className="warn">{problem}</p>
        {!stale && <button className="primary full" onClick={()=>write(pending.current.state,pending.current.base)}>다시 저장하기</button>}
        <button className="tint full" onClick={()=>downloadDiary(pending.current.state)}><Download size={17}/>현재 기록 내려받기</button>
        <small>아이의 정보가 담긴 JSON 파일이에요. 개인 기기에만 보관해 주세요.</small>
      </>}
      {(readError || stale) && refresh}
      {exit}
      {logoutError && <p className="warn" role="alert">{logoutError}</p>}
    </Modal>}
  </>
}

export function FirebaseAccount({App, config}) {
  const [session, setSession] = useState(null)
  const [error, report] = useState('')
  useEffect(()=>{
    let active = true, unsubscribe
    async function connect() {
      const {apiKey, projectId, appId, authDomain = projectId + '.firebaseapp.com'} = config
      const app = initializeApp({apiKey,projectId,appId,authDomain})
      const auth = getAuth(app)
      auth.languageCode = 'ko'
      await setPersistence(auth, browserLocalPersistence)
      try { await getRedirectResult(auth) }
      catch (e) { if (active) report(loginMessage(e)) }
      if (!active) return
      unsubscribe = onAuthStateChanged(auth, user=>{
        if (user) report('')
        setSession({auth, user, db:user ? getFirestore(app) : null})
      })
    }
    connect().catch(e=>{if (active) report(loginMessage(e))})
    return ()=>{active = false; unsubscribe?.()}
  }, [config])
  if (!session) return <LoginPage>
    {error ? <><p role="alert">{error}</p><button className="tint full" onClick={()=>location.reload()}>다시 연결하기</button></>
      : <LoaderCircle className="spin" aria-label="로그인 확인 중"/>}
  </LoginPage>
  if (!session.user) return <Login auth={session.auth} error={error} report={report}/>
  return <FamilyAccount key={session.user.uid} App={App} {...session} chatEnabled={config.chatEnabled === true}/>
}

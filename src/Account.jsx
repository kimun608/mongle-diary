import React,{useEffect,useRef,useState} from 'react'
import {ChevronRight, ExternalLink, LoaderCircle, LogOut, ShieldCheck} from 'lucide-react'
import {Modal,Logo} from './ui.jsx'
import bear from './mongle.webp'

const mobilePreview=!!document.querySelector('meta[name="mongle-preview"]')
const online=location.protocol!=='file:'&&!mobilePreview
const anonymous={clientId:'',user:null,version:0}
async function api(path,data,nonce) {
  const response=await fetch('/api/'+path,{
    method:data?'POST':'GET', cache:'no-store',
    headers:data?{'Content-Type':'application/json',...(nonce?{'X-Mongle-Nonce':nonce}:{})}:{},
    body:data?JSON.stringify(data):undefined,
    signal:AbortSignal.timeout(20000),
  })
  const result=await response.json()
  if(!response.ok) {
    const problem=new Error(result.error||'다시 시도해 주세요.')
    problem.status=response.status
    throw problem
  }
  return result
}

export function GoogleIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="#4285f4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.93 3.27-4.77 3.27-8.09z"/>
    <path fill="#34a853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.24 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84A11 11 0 0 0 12 23z"/>
    <path fill="#fbbc05" d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.16a11 11 0 0 0 0 9.86z"/>
    <path fill="#ea4335" d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.84 6.07l3.68 2.84C6.71 7.31 9.14 5.38 12 5.38z"/>
  </svg>
}

function GoogleSignIn({session}) {
  const button=useRef(null)
  const [error,showError]=useState('')
  const [busy,wait]=useState(false)
  useEffect(()=>{
    const script=document.createElement('script')
    script.async=true
    script.src='https://accounts.google.com/gsi/client?hl=ko'
    const unavailable=()=>showError('Google 로그인 화면을 열지 못했어요. 인터넷 연결과 브라우저 설정을 확인해 주세요.')
    script.onerror=unavailable
    script.onload=()=>{
      const id=window.google?.accounts?.id
      if(!id)return unavailable()
      id.initialize({
        client_id:session.clientId,nonce:session.nonce,auto_select:false,ux_mode:'popup',
        callback:async ({credential})=>{
          try{
            wait(true);showError('')
            await api('google',{credential,nonce:session.nonce})
            location.reload()
          }catch{wait(false);showError('로그인을 확인하지 못했어요. 새로고침 후 다시 시도해 주세요.')}
        },
      })
      id.renderButton(button.current,{locale:'ko',type:'standard',theme:'outline',size:'large',text:'signin_with',shape:'pill',width:Math.min(320,button.current.clientWidth)})
    }
    document.head.append(script)
    return ()=>script.remove()
  },[session])
  return <><div className="google-button" ref={button}/>
    {busy&&<LoaderCircle className="spin"/>}
    {error&&<><p role="alert" className="warn">{error}</p><button className="tint" onClick={()=>location.reload()}>새로고침</button></>}
  </>
}

function Login({session,error}) {
  return <main className="login-page">
    <section className="login-panel card">
      <div className="login-sky"><img src={bear} alt="별을 안은 몽글이"/></div>
      <div className="login-main"><div className="brand"><Logo/>몽글</div>
        <h1>우리 아이의 하루를 담아요</h1>
        {error?<><p role="alert">{error}</p><button className="tint full" onClick={()=>location.reload()}>다시 연결하기</button></>:
        <><p>Google 계정으로 로그인해<br/>아이의 기록과 성장 가이드를 만나 보세요.</p>
          <GoogleSignIn session={session}/>
          <small>기록은 이 컴퓨터에 계정별로 저장돼요.</small>
        </>}
      </div>
    </section>
  </main>
}

function AccountModal({session,close,busy}) {
  const [id,setId]=useState('')
  const [loading,wait]=useState(false)
  const [error,fail]=useState('')
  async function submit(event){
    event.preventDefault();wait(true);fail('')
    try{
      if(session.user) {
        await api('logout',{},session.nonce)
        window.google?.accounts?.id.disableAutoSelect()
        localStorage.setItem('mongle-logout',String(Date.now()))
      } else {
        await api('setup',{clientId:id.trim()})
      }
      location.reload()
    }catch(e){fail(e.status?e.message:'서버와 연결할 수 없어요. 다시 시도해 주세요.');wait(false)}
  }
  return <Modal title={session.user?'Google 계정':'Google 로그인'} close={close} cls="account">
    {session.user?<form onSubmit={submit}>
      <div className="row account-info"><GoogleIcon/><div><b>{session.user.name}</b><p>{session.user.email}</p></div></div>
      <p>기록은 이 컴퓨터에 계정별로 저장돼요. 로그아웃하면 다시 로그인해야 기록을 볼 수 있어요.</p>
      <button className="tint full" disabled={loading||busy}><LogOut size={18}/>로그아웃</button>
    </form>:<>
      <p>휴대폰과 컴퓨터에서 같은 기록을 보려면 몽글 웹 앱에서 로그인하세요. 이 브라우저의 기존 기록은 자동으로 올라가지 않아요.</p>
      <a href="https://mongle-diary-518116.firebaseapp.com/" target="_blank" rel="noopener noreferrer" className="tint full" style={{justifyContent:'center',minHeight:48}}><GoogleIcon/> Google 계정으로 몽글 열기<ChevronRight size={16}/></a>
      {online&&<details style={{marginTop:24}}><summary>이 PC만 사용하는 로그인 설정</summary><form onSubmit={submit}>
      <div className="note-box"><ShieldCheck size={20}/><div>웹 애플리케이션의 승인된 JavaScript 원본에 아래 주소를 등록해 주세요.<strong>{location.origin}</strong></div></div>
      <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Google Cloud 클라이언트 설정 열기<ExternalLink size={15}/></a>
      <label>웹 클라이언트 ID<input type="text" value={id} onChange={e=>setId(e.target.value)} placeholder="…apps.googleusercontent.com" required autoComplete="off"/></label>
      <small>공개 ID만 입력하세요. 비밀번호나 클라이언트 보안 비밀은 필요 없어요. 연결하면 Google 로그인으로만 앱에 들어갈 수 있어요. 로그인 전 기록은 자동으로 옮겨지지 않아요.</small>
      <button className="primary full" disabled={loading||!id.trim()}>연결하고 로그인하기</button>
    </form></details>}
    </>}
    {error&&<div className="warn" role="alert">{error}</div>}
  </Modal>
}

export function Account({App}) {
  const [session,setSession]=useState(null)
  const [error,fail]=useState('')
  const [problem,report]=useState('')
  const [visible,show]=useState(false)
  const [busy,wait]=useState(false)
  const version=useRef(0)
  const queue=useRef(Promise.resolve())
  const pending=useRef(0)
  useEffect(()=>{
    if(!online){setSession(anonymous);return}
    api('session').then(data=>{version.current=data.version;setSession(data)}).catch(()=>fail('몽글 서버에서 로그인 상태를 확인할 수 없어요.'))
  },[])
  useEffect(()=>{
    if(!session?.user)return
    const logout=ev=>{if(ev.key==='mongle-logout')location.reload()}
    const verify=async ()=>{
      if(document.hidden||pending.current)return
      try {
        const data=await api('session')
        if(data.nonce!==session.nonce||!data.user)location.reload()
      } catch { /* the next write will also check the session */ }
    }
    const timer=setInterval(verify,120000)
    window.addEventListener('storage',logout)
    document.addEventListener('visibilitychange',verify)
    return ()=>{clearInterval(timer);window.removeEventListener('storage',logout);document.removeEventListener('visibilitychange',verify)}
  },[session])
  useEffect(()=>{
    if(!busy&&!problem)return
    const warn=e=>{e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[busy,problem])
  const write=value=>{
    pending.current++
    wait(true)
    queue.current=queue.current.then(async()=>{
      try {
        const data=await api('state',{state:value,version:version.current},session.nonce)
        version.current=data.version
        report('')
      }catch(e){
        if(e.status===401||e.status===403)location.reload()
        else report(e.status===409?'다른 창에서 기록을 변경해 저장하지 못했어요. 현재 입력을 따로 복사한 후 새로고침해 주세요.':'저장하지 못했어요. 서버 연결을 확인하고 변경사항을 다시 저장해 주세요.')
      }finally{pending.current--;if(!pending.current)wait(false)}
    })
  }
  if(error)return <Login error={error}/>
  if(!session)return <main className="login-page"><LoaderCircle className="spin" aria-label="연결 중"/></main>
  if(session.clientId&&!session.user)return <Login session={session}/>
  const accountButton=<button className="account-btn" onClick={()=>show(true)} aria-label={session.user?'Google 계정':'Google 로그인'}><GoogleIcon/><span>{session.user?'내 계정':'Google 로그인'}</span>{!session.user&&<b>로그인</b>}</button>
  return <>
    {mobilePreview&&<div className="lan-notice">휴대폰 미리보기 · 예시로만 테스트해 주세요. PC와 동기화되지 않아요.</div>}
    <App {...{accountButton:mobilePreview?null:accountButton,account:session.user,remote:session.state,write,problem,busy}}/>
    {visible&&<AccountModal {...{session,busy}} close={()=>show(false)}/>}
  </>
}

import React,{useState} from 'react'
import {UsersRound, Check, Clock3, Mail, Copy, RefreshCw, UserRoundPlus, ShieldCheck} from 'lucide-react'
import './family.css'

const site='https://mongle-diary-518116.firebaseapp.com/'
const expiry=ms=>new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',hour:'numeric',minute:'numeric'}).format(ms)

export function FamilyPanel({family,run,loading,error,user,blocked}){
  const {role,memberEmail,inviteEmail,ownerEmail,memberUid,ownerUid,membershipId,inviteId,expiresAt}=family
  const [email,change]=useState('')
  const [step,confirm]=useState('')
  const [status,report]=useState('')
  const [copy,setCopy]=useState('')
  const linked=Boolean(membershipId)
  const owner=role==='owner'
  const invited=role==='invited'
  const target=email.trim().toLowerCase()
  const disabled=loading||blocked
  const heading=linked?'함께 기록 중':invited?'가족 초대가 도착했어요':inviteId?'수락을 기다리고 있어요':owner?'가족 초대':'가족 공유'
  const act=async(action)=>{
    report('')
    const request={action}
    if(action==='invite')request.email=target
    if(inviteId)request.inviteId=inviteId
    if(linked)Object.assign(request,{ownerUid,memberUid,membershipId})
    if(await run(request)){
      confirm('')
      change('')
      report(({cancel:'초대를 취소했어요.',decline:'초대를 거절했어요.',revoke:'가족 공유를 해제했어요.'})[action]||'')
    }
  }
  const prompt=(name,label,detail)=>
    step===name?<div className="family-confirm">
      <p>{detail}</p>
      <div className="family-actions">
        <button type="button" className="tint" disabled={loading} onClick={()=>confirm('')}>돌아가기</button>
        <button type="button" className="family-remove" disabled={disabled} onClick={()=>act(name)}>{label}</button>
      </div>
    </div>:<button type="button" disabled={disabled} className="family-sub" onClick={()=>{report('');confirm(name)}}>{label}</button>
  const sendCopy=async()=>{
    try{await navigator.clipboard.writeText(site);setCopy('몽글 주소를 복사했어요. 가족에게 알려 주세요.')}
    catch{setCopy(site)}
  }
  return <section className="family-panel" aria-labelledby="family-heading">
    <div className="family-heading">
      <span className="family-symbol">{linked?<Check size={19}/>:inviteId?<Clock3 size={19}/>:<UsersRound size={19}/>}</span>
      <h3 id="family-heading">{heading}</h3>
      <button aria-label="가족 공유 상태 새로고침" className="icon-btn" type="button" disabled={loading} onClick={()=>run()}><RefreshCw size={16} className={loading?'spin':''}/></button>
    </div>
    {owner&&!inviteId&&!linked&&<>
      <p>한 분을 초대해 아이의 프로필과 육아 기록, 성장 체크를 함께 관리할 수 있어요.</p>
      {step==='invite'?<div className="family-confirm">
        <b className="family-address"><Mail size={16}/>{target}</b>
        <p>이 계정에서 수락하면 이전 기록까지 모두 보고 수정하거나 삭제할 수 있어요. 받는 주소를 다시 확인해 주세요.</p>
        <div className="family-actions">
          <button className="tint" type="button" disabled={loading} onClick={()=>confirm('')}>수정</button>
          <button className="primary" type="button" disabled={disabled} onClick={()=>act('invite')}>초대하기</button>
        </div>
      </div>:<form onSubmit={e=>{e.preventDefault();report('');confirm('invite')}}>
        <label htmlFor="family-email">가족의 Google 계정 이메일</label>
        <input type="email" id="family-email" placeholder="이메일 주소 입력" required maxLength={254} value={email} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={e=>change(e.target.value)}/>
        {target&&target===user.email?.toLowerCase()&&<small role="alert">내 계정 외에 함께할 가족의 이메일을 입력해 주세요.</small>}
        <button type="submit" disabled={disabled||!target||target===user.email?.toLowerCase()} className="primary full"><UserRoundPlus size={17}/>가족 초대하기</button>
      </form>}
      <small>이메일은 발송되지 않아요. 가족이 초대받은 계정으로 몽글에 로그인하면 초대가 보여요.</small>
    </>}
    {owner&&inviteId&&<>
      <b className="family-address"><Mail size={16}/>{inviteEmail}</b>
      <p>가족이 위 계정으로 로그인한 뒤 ‘초대 확인’에서 ‘초대 수락하고 함께 쓰기’를 누르면 기록과 GPT가 연결돼요.</p>
      <small>{expiry(expiresAt)}까지 수락할 수 있어요.</small>
      <button className="tint full" type="button" onClick={sendCopy}><Copy size={16}/>몽글 주소 복사</button>
      {copy&&<small role="status">{copy}</small>}
      {prompt('cancel','초대 취소','초대를 취소하면 이 계정으로 참여할 수 없어요.')}
    </>}
    {invited&&<>
      <b className="family-address"><Mail size={16}/>{ownerEmail}</b>
      <p>초대를 수락하면 몽글이 톡에서 GPT를 쓸 수 있어요. 초대한 분의 아이 프로필과 기록도 함께 보고 수정·삭제할 수 있어요.</p>
      <p>내 기존 기록은 공유되거나 합쳐지지 않아요. 가족에서 나가면 다시 볼 수 있어요.</p>
      <small>{expiry(expiresAt)}까지 수락할 수 있어요.</small>
      {step!=='decline'&&<button type="button" className="primary full" disabled={disabled} onClick={()=>act('accept')}>초대 수락하고 함께 쓰기</button>}
      {prompt('decline','초대 거절','현재 기록을 그대로 사용하고 이 초대를 거절할까요?')}
    </>}
    {linked&&<>
      <b className="family-address"><UsersRound size={16}/>{owner?memberEmail:ownerEmail}</b>
      <p>두 분이 같은 아이의 기록을 보고 있어요. 한 분이 수정하거나 삭제하면 다른 분에게도 반영돼요.</p>
      {owner?prompt('revoke','공유 해제','가족은 이 기록과 GPT를 더 이상 사용할 수 없어요. 공유하던 기록은 내 계정에 남아요.'):
        prompt('leave','가족에서 나가기','공유하던 기록과 GPT에 대한 접근이 종료돼요. 내 개인 기록으로 돌아갑니다.')}
    </>}
    {role==='personal'&&<p>초대한 분이 내 Google 계정 이메일을 입력하면 이곳에서 초대를 수락할 수 있어요.</p>}
    {(owner||linked||invited)&&<div className="family-privacy"><ShieldCheck size={16}/><span>몽글이 톡은 두 분 합산 하루 30회예요. 대화 내용은 서로에게 보이지 않아요.</span></div>}
    {blocked&&<small>기록을 저장한 후 가족 설정을 변경할 수 있어요.</small>}
    {error&&<p className="warn" role="alert">{error}</p>}
    {status&&<small role="status">{status}</small>}
  </section>
}

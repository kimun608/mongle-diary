import React from 'react'
import './entry-author.css'

const subjects={self:'내가',family:'가족이',former:'이전 가족이'}

function role(uid,account) {
  if(!uid)return 'unknown'
  if(uid===account.uid)return 'self'
  return uid===account.partnerUid?'family':'former'
}

export function entryAuthorText(entry,account) {
  if(!account?.cloud||!account.uid||!entry||entry.example)return
  if(!entry.authorUid)return account.shared?'작성자 정보 없음':undefined
  return subjects[role(entry.authorUid,account)]+' 기록'
}

export function EntryAuthor({entry,account,details=false}) {
  const label=entryAuthorText(entry,account)
  if(!label)return null
  const badge=<span className={'entry-author is-'+role(entry.authorUid,account)}>{label}</span>
  if(!details)return badge
  const {editedByUid,authorUid}=entry
  return <div className="entry-authorship">
    {badge}
    {editedByUid&&editedByUid!==authorUid&&<span>{subjects[role(editedByUid,account)]} 마지막으로 수정</span>}
  </div>
}

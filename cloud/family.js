import { randomUUID } from 'node:crypto'

const path = 'family/main'
const week = 7 * 24 * 60 * 60 * 1000
const actions = new Set(['invite', 'cancel', 'accept', 'decline', 'revoke', 'leave'])

export class FamilyError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function forbidden() {
  throw new FamilyError(403, '이 계정에서는 처리할 수 없어요. 가족 연결 상태를 다시 확인해 주세요.')
}

function staleInvite() {
  throw new FamilyError(409, '초대가 바뀌었거나 만료됐어요. 가족 연결 상태를 다시 확인해 주세요.')
}

function emptyFamily(ownerUid) {
  return {
    ownerUid, memberUid: null, memberEmail: null, membershipId: null,
    inviteEmail: null, inviteId: null, expiresAt: null,
  }
}

// Never expose a raw Firestore document, including to the invited account.
function view(data, viewer, now) {
  const { uid, email, owner } = viewer
  const { ownerUid, memberUid, memberEmail, membershipId, inviteEmail, inviteId, expiresAt } = data ?? {}
  const linked = ownerUid && memberUid && membershipId && memberEmail
  const pending = ownerUid && !linked && inviteId && inviteEmail && Number.isSafeInteger(expiresAt) && expiresAt > now
  if (email === owner && (!data || uid === ownerUid)) {
    const result = { role: 'owner', ownerUid: uid }
    if (linked) return { ...result, memberUid, memberEmail, membershipId }
    if (pending) return { ...result, inviteEmail, inviteId, expiresAt }
    return result
  }
  if (uid !== ownerUid && email !== owner) {
    if (linked && uid === memberUid && email === memberEmail) {
      return { role: 'member', ownerUid, memberUid, membershipId, ownerEmail: owner }
    }
    if (pending && email === inviteEmail) {
      return { role: 'invited', ownerEmail: owner, inviteId, expiresAt }
    }
  }
  return { role: 'personal' }
}

export async function readFamily(db, viewer, now, tx) {
  const ref = db.doc(path)
  const snapshot = await (tx ? tx.get(ref) : ref.get())
  return view(snapshot.data(), viewer, now())
}

function transition(data, viewer, body, now) {
  const state = view(data, viewer, now)
  const { action } = body
  if (['invite', 'cancel', 'revoke'].includes(action) && state.role !== 'owner') forbidden()
  if (action === 'invite') {
    if (state.memberUid) throw new FamilyError(409, '이미 가족 한 명과 연결돼 있어요.')
    if (state.inviteId) throw new FamilyError(409, '기다리는 초대가 있어요. 기존 초대를 취소한 후 다시 초대해 주세요.')
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (email.length > 254 || !/^[^@\s<>]+@[^@\s<>.]+(?:\.[^@\s<>.]+)+$/.test(email) || email === viewer.owner) {
      throw new FamilyError(400, '초대할 가족의 Google 계정 이메일을 확인해 주세요.')
    }
    return { ...emptyFamily(viewer.uid), inviteEmail: email, inviteId: randomUUID(), expiresAt: now + week }
  }
  if (action === 'cancel') {
    if (!state.inviteId || body.inviteId !== state.inviteId) staleInvite()
    return emptyFamily(viewer.uid)
  }
  if (action === 'accept' || action === 'decline') {
    if (viewer.email !== data?.inviteEmail || viewer.uid === data.ownerUid) forbidden()
    if (state.role !== 'invited' || body.inviteId !== state.inviteId) staleInvite()
    const next = emptyFamily(data.ownerUid)
    if (action === 'decline') return next
    return { ...next, memberUid: viewer.uid, memberEmail: viewer.email, membershipId: randomUUID() }
  }
  if (action === 'leave' && state.role !== 'member') forbidden()
  // A re-invite gives the same UIDs a fresh membership. Old tabs cannot end it.
  if (!state.membershipId || body.membershipId !== state.membershipId || body.memberUid !== state.memberUid ||
      (action === 'leave' && body.ownerUid !== state.ownerUid)) {
    throw new FamilyError(409, '가족 연결이 변경됐어요. 새로고침 후 다시 확인해 주세요.')
  }
  return emptyFamily(state.ownerUid)
}

export async function changeFamily(db, viewer, body, now) {
  if (!actions.has(body?.action)) throw new FamilyError(400, '가족 연결 요청을 확인해 주세요.')
  const ref = db.doc(path)
  return db.runTransaction(async tx => {
    const previous = (await tx.get(ref)).data()
    // Firestore can retry this transaction. Recheck identity, IDs and expiry each time.
    const time = now()
    const next = transition(previous, viewer, body, time)
    tx.set(ref, next)
    return view(next, viewer, time)
  })
}

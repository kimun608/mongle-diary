import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, user, member, other, mockAnswer } from './helpers.mjs'

const owner = 'fake-token'
const ownerState = { role: 'owner', ownerUid: user.uid }
const personal = { role: 'personal' }
const memberHeaders = { authorization: 'Bearer member' }
const invite = { action: 'invite', email: '  ' + member.email.toUpperCase() + ' ' }
const start = Date.parse('2026-12-10T12:00:00Z')
const week = 7 * 86400000

async function success(response) {
  response = await response
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  return response.json()
}

async function connect(family) {
  const { inviteId } = await success(family(owner, invite))
  return success(family('member', { action: 'accept', inviteId }))
}

test('Initial and pending family views disclose only the fields for that Google account', async t => {
  const { family, db, upstream, getKey } = await fixture(t, { now: () => start })
  assert.deepEqual(await success(family(owner)), ownerState)
  assert.deepEqual(await success(family('member')), personal)
  assert.equal(db.records.size, 0)
  assert.equal((await family('other', invite)).status, 403)
  for (const email of [user.email, 'not-an-email', 'a@example.test b@example.test', null]) {
    assert.equal((await family(owner, { action: 'invite', email })).status, 400)
  }
  const pending = await success(family(owner, { ...invite, ownerUid: other.uid, memberUid: other.uid }))
  const { inviteId } = pending
  assert.match(inviteId, /^[a-f0-9-]{36}$/)
  assert.deepEqual(pending, { ...ownerState, inviteId, inviteEmail: member.email, expiresAt: start + week })
  assert.deepEqual(await success(family('member')), {
    role: 'invited', ownerEmail: user.email, inviteId, expiresAt: start + week,
  })
  assert.deepEqual(await success(family('other')), personal)
  for (const action of ['accept', 'decline', 'cancel']) {
    const denied = await family('other', { action, inviteId })
    assert.equal(denied.status, 403)
    assert.doesNotMatch(await denied.text(), /example\.test|user-1/)
  }
  assert.equal((await family(owner, invite)).status, 409)
  assert.equal((await family('member', { action: 'accept', inviteId: 'old' })).status, 409)
  assert.equal((await family(owner, { action: 'cancel', inviteId: 'old' })).status, 409)
  assert.deepEqual(await success(family(owner)), pending)
  assert.deepEqual(await success(family('member', { action: 'decline', inviteId })), personal)
  assert.equal(db.records.get('family/main').ownerUid, user.uid)
  const next = await success(family(owner, invite))
  assert.notEqual(next.inviteId, inviteId)
  assert.deepEqual(await success(family(owner, { action: 'cancel', inviteId: next.inviteId })), ownerState)
  assert.deepEqual(await success(family('member')), personal)
  assert.equal(upstream.mock.callCount(), 0)
  assert.equal(getKey.mock.callCount(), 0)
})

test('Only the matching UID and verified Google email can use a membership', async t => {
  const { family, verifyToken, status, db } = await fixture(t)
  const state = await connect(family)
  const { membershipId } = state
  assert.match(membershipId, /^[a-f0-9-]{36}$/)
  const linked = { ownerUid: user.uid, memberUid: member.uid, membershipId }
  assert.deepEqual(state, { ...linked, role: 'member', ownerEmail: user.email })
  assert.deepEqual(await success(family(owner)), { ...linked, role: 'owner', memberEmail: member.email })
  assert.deepEqual(db.records.get('family/main'), {
    ...linked, memberEmail: member.email, inviteEmail: null, inviteId: null, expiresAt: null,
  })
  assert.equal((await family(owner, invite)).status, 409)
  assert.equal((await family('member', { ...linked, action: 'revoke' })).status, 403)
  assert.equal((await family('other', { ...linked, action: 'leave' })).status, 403)
  for (const claims of [
    { ...member, uid: other.uid }, { ...member, email: other.email }, { ...user, uid: other.uid },
  ]) {
    verifyToken.mock.mockImplementation(async () => claims)
    assert.deepEqual(await success(family('other')), personal)
    assert.equal((await status('other')).status, 403)
  }
  for (const claims of [{ ...user, email_verified: false }, { ...user, firebase: { sign_in_provider: 'password' } }]) {
    verifyToken.mock.mockImplementation(async () => claims)
    assert.equal((await family(owner)).status, 403)
    assert.equal((await family(owner, { action: 'revoke', ...linked })).status, 403)
  }
})

test('Expired invitations are hidden and stale approvals cannot accept replacements', async t => {
  let time = start
  const { family } = await fixture(t, { now: () => time })
  const old = await success(family(owner, invite))
  time += week
  assert.deepEqual(await success(family('member')), personal)
  assert.deepEqual(await success(family(owner)), ownerState)
  const stale = { action: 'accept', inviteId: old.inviteId }
  assert.equal((await family('member', stale)).status, 409)
  const fresh = await success(family(owner, invite))
  assert.equal((await family('member', stale)).status, 409)
  assert.equal((await family(owner, { action: 'cancel', inviteId: old.inviteId })).status, 409)
  assert.equal((await family('member', { action: 'accept', inviteId: fresh.inviteId })).status, 200)
})

test('Cancellation and acceptance cannot both win, and retries recheck membership and expiry', async t => {
  let time = start
  const { family, db } = await fixture(t, { now: () => time })
  const attempts = await Promise.all([family(owner, invite), family(owner, invite)])
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409])
  const { inviteId } = await success(family(owner))
  db.beforeCommit = () => {
    time += week
    db.write('family/main', db.records.get('family/main'))
  }
  assert.equal((await family('member', { action: 'accept', inviteId })).status, 409)
  assert.equal(db.retries, 1)
  const next = await success(family(owner, invite))
  const results = await Promise.all([
    family(owner, { action: 'cancel', inviteId: next.inviteId }),
    family('member', { action: 'accept', inviteId: next.inviteId }),
  ])
  assert.equal(results.filter(r => r.status === 200).length, 1)
  assert.equal(db.records.get('family/main').inviteId, null)
})

test('Revoke and leave clear access, and old tabs cannot end a fresh membership for the same pair', async t => {
  const { family, db, status } = await fixture(t)
  const first = await connect(family)
  const revoke = { action: 'revoke', membershipId: first.membershipId, memberUid: first.memberUid }
  assert.equal((await family(owner, { ...revoke, memberUid: other.uid })).status, 409)
  assert.deepEqual(await success(family(owner, revoke)), ownerState)
  assert.equal((await status('member')).status, 403)
  const next = await connect(family)
  assert.notEqual(next.membershipId, first.membershipId)
  assert.equal((await family(owner, revoke)).status, 409)
  const leave = { action: 'leave', memberUid: next.memberUid, ownerUid: next.ownerUid, membershipId: next.membershipId }
  assert.equal((await family('member', { ...leave, membershipId: first.membershipId })).status, 409)
  assert.equal((await family('member', { ...leave, ownerUid: other.uid })).status, 409)
  assert.deepEqual(await success(family('member', leave)), personal)
  assert.deepEqual(await success(family(owner)), ownerState)
  assert.equal(db.records.get('family/main').ownerUid, user.uid)
  assert.equal(db.records.get('family/main').memberEmail, null)
  assert.equal((await status('member')).status, 403)
})

test('Pending accounts have no GPT access, accepted accounts share one 30-request quota', async t => {
  const { family, db, status, chat, upstream } = await fixture(t)
  upstream.mock.mockImplementation(mockAnswer)
  const { inviteId } = await success(family(owner, invite))
  assert.equal((await status('member')).status, 403)
  assert.equal((await chat(memberHeaders)).status, 403)
  assert.equal(upstream.mock.callCount(), 0)
  await success(family('member', { action: 'accept', inviteId }))
  assert.equal((await status('member')).status, 200)
  for (let i = 0; i < 30; i++) {
    assert.equal((await chat(i % 2 ? memberHeaders : {})).status, 200)
  }
  assert.equal((await chat(memberHeaders)).status, 429)
  assert.equal((await chat()).status, 429)
  assert.equal(upstream.mock.callCount(), 30)
  assert.equal(db.records.size, 2)
})

test('A concurrent revocation invalidates an in-flight quota reservation before any upstream call', async t => {
  const { family, db, chat, upstream } = await fixture(t)
  await connect(family)
  db.beforeCommit = () => db.write('family/main', { ownerUid: user.uid })
  assert.equal((await chat(memberHeaders)).status, 403)
  assert.equal(db.retries, 1)
  assert.equal(db.records.size, 1)
  assert.equal(upstream.mock.callCount(), 0)
})

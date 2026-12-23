import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {transformWithEsbuild} from 'vite'

// Exercise the adapter without mounting React or initializing a Firebase app.
const source = await readFile(new URL('../src/FirebaseAccount.jsx', import.meta.url), 'utf8')
const {code} = await transformWithEsbuild(source, 'FirebaseAccount.jsx', {format:'cjs'})
function adapter(fetch) {
  const module = {exports:{}}
  runInNewContext(code, {
    module, require:()=>({}), Headers, Response, URL, fetch,
    location:{origin:'https://example.invalid'},
  })
  return module.exports
}

const state = {demo:false, profile:{name:'test',birth:'2026-01-01'}, entries:[], checks:{6:[0]}}

test('a retried Firestore transaction cannot replace a newer diary or malformed data', async ()=>{
  const {commitDiary} = adapter()
  const ref = {}
  let data = null
  const tx = {
    async get(target) {
      assert.equal(target, ref)
      return {exists:()=>data !== null, data:()=>data}
    },
    set(target, next) {
      assert.equal(target, ref)
      data = next
    },
  }
  await commitDiary(tx, ref, 0, state)
  assert.equal(data.version, 1)
  const edit = {...state, checks:{6:[1]}}
  await commitDiary(tx, ref, 1, edit)
  await assert.rejects(commitDiary(tx, ref, 1, state), /conflict/)
  assert.equal(data.state, edit)
  assert.equal(data.version, 2)
  data = {state:{...state, entries:[null]}, version:2}
  await assert.rejects(commitDiary(tx, ref, 2, state), /invalid-diary/)
  assert.equal(data.state.entries[0], null)
})

test('disabled cloud chat makes no network requests or token requests', async ()=>{
  const {requestChat} = adapter(()=>assert.fail('unexpected fetch'))
  const user = {uid:'test', getIdToken:()=>assert.fail('unexpected token request')}
  const auth = {currentUser:user}
  const response = await requestChat(auth, user, false, '/api/status')
  assert.deepEqual(await response.json(), {available:false})
  assert.equal((await requestChat(auth, user, false, '/api/chat')).status, 503)
})

test('chat forwards the current account token only to the approved Firebase function', async ()=>{
  const user = {uid:'test', getIdToken:async()=>'mock'}
  const auth = {currentUser:user}
  let calls = 0
  const {requestChat} = adapter((url,options)=>{
    calls++
    assert.equal(url.href, 'https://asia-northeast3-mongle-diary-518116.cloudfunctions.net/mongleChat/api/chat')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.get('Authorization'), 'Bearer mock')
    assert.equal(options.headers.get('Accept'), 'application/x-ndjson')
    assert.equal(options.redirect, 'error')
    return new Response()
  })
  await requestChat(auth, user, true, '/api/chat', {method:'POST', headers:{Accept:'application/x-ndjson'}})
  await assert.rejects(requestChat(auth, user, true, 'https://elsewhere.invalid/'), /invalid-endpoint/)
  user.getIdToken = async()=>{auth.currentUser = null; return 'stale'}
  await assert.rejects(requestChat(auth, user, true, '/api/status'), /signed-out/)
  assert.equal(calls, 1)
})

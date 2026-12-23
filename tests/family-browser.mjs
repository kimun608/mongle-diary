// Bundle the real UI with two isolated Google identities and an in-memory
// Firestore facade. Only the bundled assets are served. All network is mocked.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {build} from 'vite'
import {readFamily,changeFamily} from '../cloud/family.js'
import {today} from '../src/journal.js'

const site='https://mongle-diary-518116.firebaseapp.com'
const mock=`
  export const initializeApp=()=>({})
  const user={...window.identity,getIdToken:async()=>'test-only'}
  const auth={currentUser:user}
  export const getAuth=()=>auth
  export const onAuthStateChanged=(a,cb)=>{cb(a.currentUser);return ()=>{}}
  export const browserLocalPersistence={},setPersistence=async()=>{},getRedirectResult=async()=>null
  export const GoogleAuthProvider=class{},signInWithPopup=async()=>{},signInWithRedirect=async()=>{},signOut=async()=>{}
  export const getFirestore=()=>({}),doc=(db,col,uid)=>uid
  const snapshot=data=>({exists:()=>!!data,data:()=>data,metadata:{}})
  export function onSnapshot(uid,opts,next,error){
    let listening=true
    const sync=async()=>{
      const data=await window.getDiary(uid)
      if(listening){
        if(data==='denied')error({code:'permission-denied'})
        else next(snapshot(data))
      }
    }
    window.addEventListener('test-update',sync);sync()
    return ()=>{listening=false;window.removeEventListener('test-update',sync)}
  }
  export async function runTransaction(db,run){
    // As in Firestore, rerun a transaction if the other parent committed first.
    for(let attempt=0;attempt<2;attempt++){
      let save
      const value=await run({get:async uid=>snapshot(await window.getDiary(uid)),set:(uid,data)=>save={uid,data}})
      if(await window.saveDiary(save))return value
    }
    throw Error('Concurrent write did not resolve')
  }`
const result=await build({mode:'firebase',logLevel:'error',build:{write:false},plugins:[{
  name:'test-fixtures',enforce:'pre',
  resolveId(id){if(id.startsWith('firebase/'))return 'test:firebase'},
  load(id){if(id==='test:firebase')return mock}
}]})
const assets=new Map(result.output.map(o=>['/'+o.fileName,o.code||o.source]))
let link,failNextWrite=false
const store={doc:path=>({get:()=>({data:()=>link})}),runTransaction:run=>run({
  get:async()=>({data:()=>link}),set:(_,value)=>{link=value}
})}
const create=(name,id)=>({version:1,state:{demo:false,profile:{name,birth:'2026-01-01'},entries:[{id,day:today(),time:'09:00',type:'play',text:name+' 놀이',minutes:0,nap:false,ml:0}],checks:{}}})
const data={a:create('우리','first'),b:create('개인','second')}
const browser=await chromium.launch({channel:'chrome'})
const pages=[],errors=[]
const recommendations=[]
const transcripts={a:'오후 두 시에 분유 백이십 밀리 먹었어요',b:'수면 기록을 요약해 줘'}
const uploads=[],classifications=[]
const mixed=['오후 두 시에 분유 백이십 밀리 먹고','한 시간 반 동안 눈 붙였어.','일어나서 기저귀도 갈았어.']
const bath=['아기가 방금 일어나가지고','목욕을 하고','지금 씻고','지금 쪽쪽 손을 빨고 있어요']
const oldMemo='보틀 90ml 클리어. 꿈나라로 한 시간.'
let classificationFail=false
const tap=(p,name)=>p.getByRole('button',{name,exact:true}).first().click()
const account=p=>tap(p,'Google 계정과 가족 공유')
const event=(p,str)=>p.locator('.event').filter({hasText:str})
const sync=async()=>Promise.all(pages.map(p=>p.evaluate(()=>window.dispatchEvent(new Event('test-update')))))
// A deterministic RTC peer and a synthetic microphone. No audio leaves the page.
function mockMicrophone(){
  Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(){
    const track=window.track={enabled:true,stopped:false,stop(){this.stopped=true}}
    return {getAudioTracks:()=>[track],getTracks:()=>[track]}
  }}})
  window.RTCPeerConnection=class {
    addTrack(t){this.track=t}
    createDataChannel(){
      const data=window.channel={
        send(payload){
          if(JSON.parse(payload).type!=='input_audio_buffer.commit')throw Error('Unexpected RTC request')
          window.rtcEvent('completed',window.finalText)
        },
        close(){data.closed=true}
      }
      window.rtcEvent=(type,text)=>data.onmessage({data:JSON.stringify({
        type:'conversation.item.input_audio_transcription.'+type,
        ...(type==='delta'?{delta:text}:{transcript:text})
      })})
      return data
    }
    createOffer(){return {type:'offer',sdp:'synthetic offer'}}
    setLocalDescription(){}
    setRemoteDescription(answer){
      if(answer.sdp!=='synthetic answer'||this.track.enabled)throw Error('Unexpected setup')
      window.channel.onopen()
    }
    close(){window.peerClosed=true}
  }
}
async function checkWidth(p){
  const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth||
    [...document.querySelectorAll('.hero-actions, .live-permission, .ask, .quick-toast')].some(el=>el.scrollWidth>el.clientWidth+1))
  assert.equal(overflow,false,'Horizontal overflow at '+p.viewportSize().width+'px')
}
async function dictate(p,scope,uid,cancel=false){
  const before=uploads.length
  const diary=uid==='a'
  const field=diary?p.getByLabel('오늘의 이야기'):p.getByLabel('몽글이에게 질문')
  assert.equal(await p.getByRole('button',{name:'AI 받아쓰기'}).count(),0)
  await tap(scope,diary?'말로 기록하기':'말로 질문하기')
  const consent=p.locator('dialog.live-permission')
  if(cancel||!diary){
    await consent.waitFor()
    assert.equal(uploads.length,before)
    await checkWidth(p)
    if(process.env.MONGLE_QA)await p.screenshot({animations:'disabled',path:'qa/family-permission.png'})
    await tap(consent,'실시간으로 시작')
  }
  await p.getByText('듣고 있어요…',{exact:true}).waitFor()
  assert.equal(await p.evaluate(()=>window.track.enabled),true)
  if(cancel){
    await tap(p.locator('dialog.editor'),'닫기')
  }else{
    const prefix=diary?'':'오늘 '
    await p.evaluate(text=>{
      window.finalText=text
      window.rtcEvent('delta',text.slice(0,3))
    },transcripts[uid])
    assert.equal(await field.inputValue(),prefix+transcripts[uid].slice(0,3))
    await p.evaluate(()=>window.rtcEvent('delta',window.finalText.slice(3,-1)))
    assert.equal(await field.inputValue(),prefix+transcripts[uid].slice(0,-1))
    assert.ok(!await field.isEditable())
    await tap(p,diary?'말하기 완료':'음성 입력 중지')
    await p.waitForFunction(()=>window.channel.closed)
    if(process.env.MONGLE_QA&&diary)await p.screenshot({animations:'disabled',path:'qa/family-voice.png'})
  }
  assert.ok(await p.evaluate(()=>window.track.stopped&&window.channel.closed&&window.peerClosed))
  assert.deepEqual(uploads.slice(before),[uid])
}
async function saveEntry(p){
  await tap(p,'1건 저장')
  await p.locator('.editor').waitFor({state:'detached'})
  assert.equal(await p.locator('.result-modal').count(),0)
}
async function checkAuthors(p,uid){
  for(const [type,author] of [['feed','a'],['sleep','b'],['play',null]]){
    const label=author===null?'작성자 정보 없음':author===uid?'내가 기록':'가족이 기록'
    const badge=p.locator('.event.'+type+' .entry-author')
    await badge.waitFor()
    assert.equal(await badge.innerText(),label)
  }
}
function checkStoredAuthors(){
  const {entries}=data.a.state
  assert.equal(entries.length,3)
  assert.equal(entries.find(e=>e.type==='feed').authorUid,'a')
  assert.equal(entries.find(e=>e.type==='sleep').authorUid,'b')
  assert.equal(entries.find(e=>e.id==='first').authorUid,undefined)
  assert.doesNotMatch(JSON.stringify(entries),/Fixture Parent|@example\.test/)
}
async function open(uid,width){
  const p=await browser.newPage({viewport:{width,height:780},hasTouch:true,isMobile:true,serviceWorkers:'block'})
  const owner='parent-a@example.test',email='parent-'+uid+'@example.test'
  const viewer={owner,email,uid}
  p.setDefaultTimeout(6000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(mockMicrophone)
  await p.addInitScript(obj=>{window.identity=obj},{uid,email,displayName:'Fixture Parent '+uid})
  const access=id=>id===uid || (id===link?.ownerUid && link?.memberUid===uid)
  await p.exposeFunction('getDiary',id=>access(id)?data[id]||null:'denied')
  await p.exposeFunction('saveDiary',async({uid:id,data:record})=>{
    assert.ok(access(id))
    if(failNextWrite){failNextWrite=false;throw Error('test interruption')}
    if(record.version===data[id].version)return false
    assert.equal(record.version,data[id].version+1)
    data[id]=record
    await sync()
    return true
  })
  await p.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin===site){
      if(url.pathname==='/__/firebase/init.json')return route.fulfill({json:{projectId:'mongle-diary-518116',apiKey:'mock',appId:'mock'}})
      const path=url.pathname==='/'?'/index.html':url.pathname
      if(assets.has(path))return route.fulfill({body:assets.get(path),contentType:({'html':'text/html','js':'text/javascript','css':'text/css','webp':'image/webp','woff2':'font/woff2'})[path.split('.').pop()]})
    }
    if(url.hostname==='asia-northeast3-mongle-diary-518116.cloudfunctions.net'){
      const headers={'access-control-allow-origin':site,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST'}
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers})
      assert.equal(req.headers().authorization,'Bearer test-only')
      if(url.pathname.endsWith('/api/chat')){
        const body=req.postDataJSON()
        recommendations.push(body)
        const lines=[{delta:'수유량을 기록했네요.\n'},{delta:'다음 수유 전 아이의 몸짓을 살펴보세요.\n'},{delta:'보였던 몸짓을 적어 보세요.'},{done:true}]
        return route.fulfill({headers,contentType:'application/x-ndjson',body:lines.map(x=>JSON.stringify(x)+'\n').join('')})
      }
      if(url.pathname.endsWith('/api/classify')){
        const body=req.postDataJSON()
        assert.deepEqual(Object.keys(body),['text'])
        classifications.push({uid,text:body.text})
        if(classificationFail)return route.fulfill({status:502,json:{error:'offline'},headers})
        const events=body.text===mixed.join(' ')?mixed.map((text,i)=>({text,kind:['분유','낮잠','기저귀'][i]})):
          body.text===bath.join(' ')?bath.map((text,i)=>({text,kind:i?'놀이':'기저귀'})):
          body.text===oldMemo?[{kind:'수유',text:'보틀 90ml 클리어.'},{kind:'수면',text:'꿈나라로 한 시간.'}]:
          [{kind:'분유',text:body.text}]
        return route.fulfill({json:{events},headers})
      }
      if(url.pathname.endsWith('/api/live')){
        assert.equal(req.method(),'POST')
        assert.equal(req.headers()['content-type'],'application/json')
        assert.deepEqual(req.postDataJSON(),{sdp:'synthetic offer'})
        uploads.push(uid)
        return route.fulfill({json:{sdp:'synthetic answer'},headers})
      }
      if(url.pathname.endsWith('/api/family')){
        const value=req.method()==='POST'?await changeFamily(store,viewer,req.postDataJSON(),Date.now):await readFamily(store,viewer,Date.now)
        return route.fulfill({json:value,headers})
      }
      if(url.pathname.endsWith('/api/status')){
        const {role}=await readFamily(store,viewer,Date.now)
        if(!['owner','member'].includes(role))return route.fulfill({status:403,json:{error:'Family access required'},headers})
        return route.fulfill({json:{available:true,model:'test-family'},headers})
      }
    }
    return route.abort()
  })
  await p.goto(site)
  await p.locator('.board').waitFor()
  pages.push(p)
  return p
}
try{
  const a=await open('a',390)
  await checkWidth(a)
  if(process.env.MONGLE_QA)await a.screenshot({animations:'disabled',path:'qa/family-home.png'})
  await dictate(a,a.locator('.hero'),'a',true)
  await a.locator('.editor').waitFor({state:'detached'})
  assert.equal(data.a.version,1)
  await account(a)
  if(process.env.MONGLE_QA)await a.screenshot({animations:'disabled',path:'qa/family-form.png'})
  await a.getByLabel('가족의 Google 계정 이메일').fill('parent-b@example.test')
  await tap(a,'가족 초대하기')
  await tap(a,'초대하기')
  await a.getByText('수락을 기다리고 있어요').waitFor()
  assert.equal(link.memberUid,null)
  const b=await open('b',360)
  await event(b,'개인 놀이').waitFor()
  assert.equal(await b.getByRole('button',{name:'AI 받아쓰기'}).count(),0)
  await tap(b,'초대 확인')
  assert.equal(await b.locator('.account').evaluate(el=>el.scrollWidth>el.clientWidth),false)
  if(process.env.MONGLE_QA)await b.screenshot({animations:'disabled',path:'qa/family-invite.png'})
  const family=b.locator('dialog.account'),chat=b.locator('dialog.chat')
  await tap(family,'닫기')
  const status=()=>b.waitForResponse(r=>r.request().method()==='GET'&&r.url().endsWith('/api/status'))
  const [restricted]=await Promise.all([status(),tap(b,'몽글이 톡')])
  assert.equal(restricted.status(),403)
  await chat.locator('.chat-status').filter({hasText:'기본 모드'}).waitFor()
  assert.equal(await chat.locator('.privacy-message').count(),0)
  assert.equal(await chat.getByRole('button',{name:'AI 받아쓰기'}).count(),0)
  if(process.env.MONGLE_QA)await b.screenshot({animations:'disabled',path:'qa/family-chat-invite.png'})
  await tap(chat,'초대 확인')
  const [enabled]=await Promise.all([status(),tap(family,'초대 수락하고 함께 쓰기')])
  assert.equal(enabled.status(),200)
  assert.equal(link.memberUid,'b')
  await family.waitFor({state:'detached'})
  await chat.locator('.chat-status').filter({hasText:'test-family'}).waitFor()
  await chat.locator('.privacy-message').waitFor()
  assert.equal(await chat.getByRole('button',{name:'초대 확인'}).count(),0)
  await event(b,'우리 놀이').waitFor()
  assert.equal(await event(b,'개인 놀이').count(),0)
  const question=chat.getByLabel('몽글이에게 질문')
  let autoSent=false
  const watchChat=req=>{
    if(req.method()==='POST'&&req.url().endsWith('/api/chat'))autoSent=true
  }
  b.on('request',watchChat)
  await question.fill('오늘')
  await dictate(b,chat,'b')
  assert.equal(await question.inputValue(),'오늘 '+transcripts.b)
  assert.ok(await question.isEditable())
  assert.equal(await chat.locator('.bubble.user').count(),0)
  await checkWidth(b)
  await tap(chat,'닫기')
  await chat.waitFor({state:'detached'})
  b.off('request',watchChat)
  assert.equal(autoSent,false)
  await tap(a,'가족 공유 상태 새로고침')
  await a.getByText('함께 기록 중').waitFor()
  if(process.env.MONGLE_QA)await a.screenshot({animations:'disabled',path:'qa/family-linked.png'})
  await tap(a,'닫기')
  await dictate(a,a.locator('.hero'),'a')
  await a.getByText('AI가 기록 1건으로 정리했어요.').waitFor()
  assert.deepEqual(classifications,[{uid:'a',text:transcripts.a}])
  const story=a.getByLabel('오늘의 이야기')
  assert.equal(await story.inputValue(),transcripts.a)
  await a.locator('.spoken-item summary').click()
  assert.equal(await a.getByLabel('먹은 양').inputValue(),'120')
  assert.equal(await a.getByRole('slider',{name:'수유량 조절'}).inputValue(),'120')
  assert.equal(await a.locator('.editor input[type=time]').inputValue(),'14:00')
  await story.fill('오전 9시 분유 120ml 먹었어')
  assert.equal(await a.locator('.editor input[type=time]').inputValue(),'09:00')
  await tap(b,'직접 입력')
  await b.getByLabel('오늘의 이야기').fill('오후 두 시부터 네 시까지 낮잠 잤어')
  assert.equal(data.a.version,1,'Dictation should only populate the draft')
  assert.deepEqual(uploads,['a','b','a'])
  await Promise.all([saveEntry(a),saveEntry(b)])
  checkStoredAuthors()
  assert.equal(data.a.state.entries.find(e=>e.type==='feed').time,'09:00')
  const parents=[[a,'a'],[b,'b']]
  for(const [p,uid] of parents){
    await checkAuthors(p,uid)
    await tap(p,'육아 기록')
    await p.locator('.journal-tools').waitFor()
    await checkAuthors(p,uid)
  }
  if(process.env.MONGLE_QA){
    await b.locator('.timeline').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await b.screenshot({animations:'disabled',path:'qa/family-journal.png'})
  }
  const feedId=data.a.state.entries.find(e=>e.type==='feed').id
  await b.locator('.event.feed').click()
  await b.locator('.editor .entry-author').filter({hasText:/^가족이 기록$/}).waitFor()
  await b.getByLabel('먹은 양').fill('150')
  await tap(b.locator('.editor'),'저장')
  await b.locator('.editor').waitFor({state:'detached'})
  checkStoredAuthors()
  const edited=data.a.state.entries.find(e=>e.id===feedId)
  assert.equal(edited.ml,150)
  assert.equal(edited.authorUid,'a')
  assert.equal(edited.editedByUid,'b')
  for(const [p,uid] of parents){
    await event(p,'150mL').waitFor()
    await checkAuthors(p,uid)
    await p.reload()
    await event(p,'150mL').waitFor()
    await checkAuthors(p,uid)
  }
  await b.locator('.event.feed').click()
  await b.locator('.editor .entry-author').filter({hasText:/^가족이 기록$/}).waitFor()
  await b.locator('.editor').getByText('내가 마지막으로 수정').waitFor()
  await tap(b,'기록 삭제')
  await b.getByText(/가족의 일기에서도/).waitFor()
  if(process.env.MONGLE_QA)await b.screenshot({animations:'disabled',path:'qa/family-delete.png'})
  await tap(b,'삭제하기')
  await a.locator('.event.feed').waitFor({state:'detached'})
  assert.equal(data.a.state.entries.length,2)
  assert.equal(data.b.version,1)
  // Retry an interrupted one-tap addition, then edit its amount and time.
  failNextWrite=true
  await tap(b.locator('.quick-log'),'분유')
  const toast=b.locator('.quick-toast')
  await toast.getByText('저장하지 못했어요').waitFor()
  assert.equal(data.a.state.entries.length,2)
  await tap(toast,'다시 시도')
  await event(a,'양 입력').waitFor()
  assert.equal(data.a.state.entries.length,3)
  assert.equal(data.a.state.entries.find(e=>e.type==='feed').ml,0)
  await tap(toast,'수정')
  const form=b.locator('.simple-editor')
  const volume=form.getByRole('slider',{name:'수유량 조절'})
  await volume.fill('120')
  await form.locator('input[type=time]').fill('09:15')
  await form.getByRole('slider',{name:'기록 시각 조절'}).fill('-5')
  if(process.env.MONGLE_QA)await b.screenshot({animations:'disabled',path:'qa/family-amount.png'})
  failNextWrite=true
  await tap(form,'저장')
  await form.getByRole('alert').waitFor()
  assert.equal(data.a.state.entries.find(e=>e.type==='feed').ml,0)
  assert.equal(await form.getByLabel('먹은 양').inputValue(),'120')
  assert.equal(await volume.inputValue(),'120')
  assert.equal(await form.locator('input[type=time]').inputValue(),'09:10')
  await tap(form,'저장')
  await form.waitFor({state:'detached'})
  assert.equal(await b.locator('.result-modal').count(),0)
  assert.equal(data.a.state.entries.length,3)
  const quick=data.a.state.entries.find(e=>e.type==='feed')
  assert.equal(quick.authorUid,'b')
  assert.equal(quick.feedKind,'분유')
  for(const [p,uid] of parents){
    const saved=event(p,'120mL')
    await saved.waitFor()
    assert.equal(await saved.locator('time').innerText(),'09:10')
    assert.equal(await saved.locator('.entry-author').innerText(),uid==='b'?'내가 기록':'가족이 기록')
  }
  await event(a,'120mL').click()
  await a.locator('.editor').getByRole('slider',{name:'기록 시각 조절'}).fill('30')
  await tap(a.locator('.editor'),'저장')
  await a.locator('.editor').waitFor({state:'detached'})
  assert.equal(await a.locator('.result-modal').count(),0)
  await event(b,'120mL').locator('time').filter({hasText:'09:40'}).waitFor()
  const timed=data.a.state.entries.find(e=>e.id===quick.id)
  assert.equal(timed.authorUid,'b')
  assert.equal(timed.editedByUid,'a')
  assert.equal(data.a.state.entries.length,3)
  // Undo must not silently delete an intervening edit by the other parent.
  await tap(a.locator('.quick-log'),'기저귀')
  await b.locator('.event.diaper').click()
  await tap(b.locator('.simple-editor'),'소변')
  await tap(b.locator('.simple-editor'),'저장')
  await event(a,'소변').waitFor()
  await tap(a.locator('.quick-toast'),'실행 취소')
  await a.getByText(/기록이 바뀌었어요/).waitFor()
  assert.equal(data.a.state.entries.find(e=>e.type==='diaper').editedByUid,'b')
  await tap(a,'육아 기록')
  await tap(b,'육아 기록')
  await tap(a,'성장일지')
  await tap(a,'성장 기록')
  await a.getByLabel('키 (cm)').fill('77.1')
  await a.getByLabel('몸무게 (kg)').fill('9.13')
  await a.getByLabel('성장 메모').fill('개인 메모 예시')
  await tap(a,'성장 기록 저장')
  await a.locator('.growth-plot').waitFor()
  await tap(b,'성장일지')
  const growth=b.locator('.growth-entry').filter({hasText:'개인 메모 예시'})
  await growth.locator('.entry-author').filter({hasText:'가족이 기록'}).waitFor()
  await growth.click()
  await b.getByLabel('머리둘레 (cm)').fill('45.2')
  await tap(b,'성장 기록 저장')
  await a.locator('.growth-pick').filter({hasText:'45.2'}).waitFor()
  await tap(b,'성장일지 AI 맞춤 추천')
  assert.equal(recommendations.length,0)
  const panel=b.locator('.recommend-dialog')
  assert.equal(await panel.getByRole('button',{name:'성장',exact:true}).getAttribute('aria-pressed'),'true')
  await tap(panel,'수유·식사')
  await tap(panel,'추천 받기')
  await panel.getByText('다음에 남길 기록').waitFor()
  assert.equal(await panel.locator('.advice-list h3').count(),3)
  assert.equal(recommendations.length,1)
  assert.deepEqual(recommendations[0].history,[])
  assert.doesNotMatch(recommendations[0].context,/개인 메모 예시|77\.1|9\.13|45\.2|@example/)
  assert.match(recommendations[0].context,/120mL/)
  if(process.env.MONGLE_QA)await b.screenshot({animations:'disabled',path:'qa/family-advice.png'})
  await tap(panel,'닫기')
  await tap(b,'패턴·통계')
  await tap(b.locator('.patterns'),'기저귀')
  await tap(b,'AI에게 물어보기')
  assert.equal(await panel.getByRole('button',{name:'기저귀',exact:true}).getAttribute('aria-pressed'),'true')
  await tap(panel,'닫기')
  assert.equal(recommendations.length,1)
  await tap(a,'홈')
  await tap(b,'홈')
  const daily=a.locator('.daily-advice')
  assert.equal(recommendations.length,1)
  await daily.locator('.advice-cta').click()
  await daily.getByText('다음에 남길 기록').waitFor()
  assert.equal(recommendations.length,2)
  assert.equal(await a.locator('.recommend-dialog').count(),0)
  assert.equal(classifications.length,1,'no typed text or chat sent to the diary classifier')
  const beforeVoice=data.a.state.entries.length
  transcripts.a=mixed.join(' ')
  await dictate(a,a.locator('.hero'),'a')
  await a.getByText('AI가 기록 3건으로 정리했어요.').waitFor()
  const sorted=a.locator('.editor .spoken-item summary')
  assert.equal(await sorted.count(),3)
  assert.match(await sorted.nth(0).innerText(),/분유 · 120mL/)
  assert.match(await sorted.nth(1).innerText(),/낮잠 · 1시간 30분/)
  assert.match(await sorted.nth(2).innerText(),/기저귀/)
  assert.equal(data.a.state.entries.length,beforeVoice)
  if(process.env.MONGLE_QA)await a.locator('.editor').screenshot({animations:'disabled',path:'qa/mongle-voice-entries.png'})
  await tap(a.locator('.editor'),'3건 저장')
  await a.locator('.editor').waitFor({state:'detached'})
  assert.equal(data.a.state.entries.length,beforeVoice+3)
  const latest=data.a.state.entries.slice(0,3)
  assert.deepEqual(latest.map(row=>row.type),['feed','sleep','diaper'])
  assert.equal(latest[0].feedKind,'분유')
  assert.equal(latest[0].time,'14:00')
  assert.equal(latest[1].minutes,90)
  assert.ok(latest.every(item=>item.authorUid==='a'))
  // An existing memo can be reviewed and split without duplicating it.
  const legacy={id:'legacy',day:today(),time:'23:57',type:'note',authorUid:'a',text:oldMemo,minutes:0,ml:0,nap:false}
  data.a.state.entries.unshift(legacy)
  data.a.version++
  await sync()
  await event(b,'꿈나라로').first().click()
  await tap(b.locator('.editor'),'AI로 다시 분류')
  const review=b.getByRole('dialog',{name:'분류 결과 확인'})
  await review.waitFor()
  assert.equal(data.a.state.entries.find(item=>item.id==='legacy').type,'note')
  assert.equal(await review.locator('.spoken-item').count(),2)
  await tap(review,'2건으로 변경')
  await review.waitFor({state:'detached'})
  const [first,second]=data.a.state.entries.slice(0,2)
  assert.equal(first.id,'legacy')
  assert.equal(first.ml,90)
  assert.equal(second.minutes,60)
  assert.ok([first,second].every(item=>item.authorUid==='a'&&item.editedByUid==='b'))
  assert.equal(data.a.state.entries.length,beforeVoice+5)
  assert.deepEqual(classifications.at(-1),{uid:'b',text:oldMemo})
  classificationFail=true
  transcripts.a='분유 135밀리 먹었어'
  await dictate(a,a.locator('.hero'),'a')
  await a.getByText(/AI 분류에 연결하지 못해/).waitFor()
  assert.match(await sorted.first().innerText(),/분유 · 135mL/)
  await saveEntry(a)
  assert.equal(data.a.state.entries[0].ml,135)
  assert.equal(classifications.length,4)

  // Even when the classifier invents a diaper change and splits a continuous
  // observation four ways, the family should see just one action.
  classificationFail=false
  transcripts.a=bath.join(' ')
  const beforeBath=data.a.state.entries
  await dictate(a,a.locator('.hero'),'a')
  await a.getByText('AI가 기록 1건으로 정리했어요.').waitFor()
  assert.deepEqual(classifications.at(-1),{uid:'a',text:transcripts.a})
  assert.equal(await sorted.count(),1)
  assert.match(await sorted.innerText(),/목욕/)
  assert.equal(data.a.state.entries.length,beforeBath.length)
  await saveEntry(a)
  const [observation,...unchanged]=data.a.state.entries
  assert.equal(observation.type,'play')
  assert.equal(observation.text,transcripts.a)
  assert.deepEqual(unchanged,beforeBath)

  // A parent can repair an old split after previewing it. Cancelling keeps
  // all four originals, and saving must leave every other entry untouched.
  const retained=structuredClone(data.a.state.entries)
  const retainedIds=new Set(retained.map(row=>row.id))
  const four=bath.map((text,i)=>({
    id:'bath-'+i,day:today(),time:'23:58',authorUid:'b',type:i?'play':'diaper',
    text,minutes:0,ml:0,nap:false
  }))
  data.a.state.entries.unshift(...four)
  data.a.version++
  const beforeMerge=structuredClone(data.a)
  await sync()
  await tap(b,'육아 기록')
  const oldDiaper=b.locator('.event.diaper').filter({hasText:bath[0]})
  await oldDiaper.click()
  const confirmation=b.getByRole('dialog',{name:'한 건으로 합칠까요?',exact:true})
  await tap(form,'한 건으로 합치기')
  await confirmation.waitFor()
  if(process.env.MONGLE_QA)await confirmation.screenshot({animations:'disabled',path:'qa/family-merge.png'})
  await tap(confirmation,'취소')
  await confirmation.waitFor({state:'detached'})
  assert.deepEqual(data.a,beforeMerge)
  await tap(form,'한 건으로 합치기')
  await tap(confirmation,'합쳐서 저장')
  await form.waitFor({state:'detached'})
  await oldDiaper.waitFor({state:'detached'})
  const afterMerge=data.a.state.entries
  assert.deepEqual(afterMerge.filter(row=>retainedIds.has(row.id)),retained)
  const repaired=afterMerge.filter(row=>!retainedIds.has(row.id))
  assert.equal(repaired.length,1)
  assert.equal(repaired[0].type,'play')
  assert.equal(repaired[0].authorUid,'b')
  assert.equal(repaired[0].time,'23:58')
  assert.equal(repaired[0].text,transcripts.a)
  await b.locator('.event.play').filter({hasText:'23:58'}).filter({hasText:transcripts.a}).first().waitFor()
  await account(a)
  await tap(a,'공유 해제')
  await tap(a,'공유 해제')
  await a.getByText('가족 초대',{exact:true}).waitFor()
  await sync()
  await event(b,'개인 놀이').waitFor()
  assert.equal(await event(b,'우리 놀이').count(),0)
  assert.deepEqual(errors,[])
  console.log('Passed home and chat invitations, GPT eligibility, AI dictation and cancellation, concurrent adds, author badges, cross-parent edit, shared deletion, quick logging and retry, revocation and private diary restoration')
}finally{await browser.close()}

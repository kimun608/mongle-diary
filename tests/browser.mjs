import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const app = pathToFileURL('dist/index.html').href
const browser=await chromium.launch({channel:'chrome'})
const page=await browser.newPage({viewport:{width:390,height:844}})
const errors=[]
page.on('pageerror',e=>errors.push(e))
page.setDefaultTimeout(4000)
const button=(name)=>page.getByRole('button',{name,exact:true})
const tap=name=>button(name).first().click()
const text=async (selector)=>await page.locator(selector).first().innerText()
try{
  await page.addInitScript(()=>{
    class Speech {
      start() {
        setTimeout(()=>this.onresult({results:[[{transcript:'오후 두 시부터 네 시까지 낮잠 잤고, 오늘 처음 뒤집었어'}]]}),20)
      }
      stop(){this.onend()}
      abort(){}
    }
    Object.defineProperty(window,'SpeechRecognition',{value:Speech,configurable:true})
  })
  await page.goto(app)
  await button('말로 기록하기').waitFor()
  assert.equal(await button('AI 받아쓰기').count(),0)
  await tap('말로 기록하기')
  await page.locator('.draft').nth(1).waitFor()
  assert.equal(await button('말하기 완료').count(),1)
  await tap('말하기 완료')
  assert.equal(await page.locator('.result-modal').count(),0,'Stopping the microphone must not submit the form')
  assert.equal(await page.evaluate(()=>localStorage.getItem('mongle-diary-v1')),null)
  assert.equal(await page.getByLabel('수면 시간').inputValue(),'2')
  await page.getByLabel('아이 애칭').fill('도윤')
  await tap('저장하고 피드백 보기')
  assert.match(await text('.result-modal'),/2건을 기록했어요/)
  assert.match(await text('.result-modal'),/뒤집는/)
  await tap('확인')
  await page.reload()
  assert.match(await text('h1'),/도윤이/)
  assert.match(await text('.summary'),/2시간/)
  assert.equal(await page.locator('.event').count(),2)
  await tap('이전 날')
  assert.match(await text('.empty'),/아직/)
  await tap('오늘')
  await tap('몽글이 톡')
  await tap('잠은 충분했어?')
  assert.match(await text('.bubble.assistant'),/2시간/)
  await tap('닫기')
  await tap('성장 가이드')
  for(const name of ['신생아','만 1세','만 2세','만 3세'])await tap(name)
  assert.match(await text('.guide-list'),/만 3세/)
  await page.getByRole('checkbox').first().click()
  assert.match(await text('.check-count'),/1 \/ 8/)
  await tap('육아 기록')
  await page.locator('.event.sleep').first().click()
  const sheet=page.locator('.simple-editor')
  await sheet.waitFor()
  await sheet.getByLabel('수면 시간',{exact:true}).fill('3')
  await tap('저장')
  await sheet.waitFor({state:'detached'})
  assert.equal(await page.locator('.result-modal').count(),0)
  assert.match(await text('.event.sleep'),/3시간/)
  await page.locator('.event.sleep').first().click()
  await tap('기록 삭제')
  await tap('삭제하기')
  await tap('홈')
  assert.equal(await page.locator('.event').count(),1)
  await page.evaluate(()=>{Object.defineProperty(window,'SpeechRecognition',{value:undefined});Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined})})
  await tap('말로 기록하기')
  assert.match(await text('.speech-error'),/직접 입력/)
  await page.getByLabel('오늘의 이야기').fill('분유 180ml 먹었어')
  await tap('저장하고 피드백 보기')
  await tap('확인')
  assert.match(await text('.event.feed'),/180mL/)
  for(const w of [320,375,390,430,600,680,770,801,820,900,941,1024,1101,1160,1200,1221,1366]) {
    await page.setViewportSize({width:w,height:810})
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth || [...document.querySelectorAll('.stat,nav,.hero-actions,.top-inner')].some(x=>x.scrollWidth>x.clientWidth+2))
    assert.equal(overflow,false,'overflow at width '+w)
  }
  assert.deepEqual(errors,[])
  console.log('Passed voice (simulated), text fallback, profile, reload, day, chat, checks, edit, delete and responsive layout')
} finally {await browser.close()}

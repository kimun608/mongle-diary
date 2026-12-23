import { chromium } from 'playwright'
import { createAuth } from '../auth-server.js'
import { OAuth2Client } from 'google-auth-library'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const dataDir=mkdtempSync(join(tmpdir(),'mongle-browser-'))
const localAuth=createAuth({clientId:'',dataDir})
const app=readFileSync('dist/index.html')
const server=createServer((req,res)=>localAuth(req,res,()=>{res.setHeader('content-type','text/html');res.end(app)}))
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const verify=OAuth2Client.prototype.verifyIdToken
const browser=await chromium.launch({channel:'chrome'})
try {
  // Confined to this test process, the mock signs in only to a fresh local fixture.
  OAuth2Client.prototype.verifyIdToken=async ({idToken})=>({getPayload:()=>({sub:'unit-test',nonce:idToken,name:'테스트'})})
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.route('https://accounts.google.com/gsi/client*',route=>route.fulfill({
    contentType:'application/javascript',body:`window.google={accounts:{id:{
      initialize(opts){this.opts=opts},
      renderButton(el){const b=document.createElement('button');b.innerText='모의 인증';b.onclick=()=>this.opts.callback({credential:this.opts.nonce});el.append(b)}
    }}}`}))
  const tap=name=>page.getByRole('button',{name,exact:true}).first().click()
  await page.goto(origin)
  await tap('Google 로그인')
  assert.equal(await page.getByRole('link',{name:'Google 계정으로 몽글 열기'}).getAttribute('href'),'https://mongle-diary-518116.firebaseapp.com/')
  await page.getByText('이 PC만 사용하는 로그인 설정').click()
  await page.getByLabel('웹 클라이언트 ID').fill('1111111111-test.apps.googleusercontent.com')
  await tap('연결하고 로그인하기')
  await tap('모의 인증')
  await tap('아이 프로필 설정')
  await page.getByLabel('애칭').fill('은우')
  const response=page.waitForResponse('**/api/state')
  await tap('우리 아이로 시작하기')
  assert.equal((await response).status(),200)
  await tap('Google 계정')
  await tap('로그아웃')
  await page.waitForSelector('.login-panel')
  assert.equal(await page.locator('.board').count(),0)
  await tap('모의 인증')
  await page.getByText('은우의 하루').waitFor()
  assert.equal(await page.locator('.sample').count(),0)
  console.log('Passed local browser flow with mock credentials: setup, authentication, save, logout, session isolation and re-login')
}finally{
  OAuth2Client.prototype.verifyIdToken=verify
  await browser.close()
  await new Promise(resolve=>server.close(resolve))
  rmSync(dataDir,{recursive:true,force:true})
}

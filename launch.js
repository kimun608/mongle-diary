import { spawn } from 'node:child_process'
import { preview } from 'vite'
const site='http://localhost:5173/'
const active=await fetch(site+'api/session',{signal:AbortSignal.timeout(1800)})
  .then(res=>res.json()).then(data=>typeof data.clientId==='string'&&typeof data.version==='number').catch(()=>false)
if(!active) {
  await preview({preview:{host:'127.0.0.1',port:5173,strictPort:true}})
  console.log('몽글을 실행 중입니다. 이 창을 닫으면 서버가 종료됩니다.\n'+site)
}
if(process.platform==='win32'){
  spawn('rundll32.exe',['url.dll,FileProtocolHandler',site],{windowsHide:true,detached:true,stdio:'ignore'}).unref()
}

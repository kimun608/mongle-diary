// A temporary, read-only preview for devices on the same /24. No proxy or app APIs.
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {networkInterfaces} from 'node:os'
import QRCode from 'qrcode'

const address=process.argv[2]
const found=Object.values(networkInterfaces()).flat().find(item=>item.address===address && item.netmask==='255.255.255.0')
if(!found || !/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address))throw Error('A private /24 interface is required.')
const prefix=address.slice(0,address.lastIndexOf('.')+1)
const path='/'+randomBytes(12).toString('base64url')
const port=4180
const origin=address+':'+port
const url='http://'+origin+path
const server=createServer((req,res)=>{
  if(!req.socket.remoteAddress.startsWith(prefix)||req.headers.host!==origin||req.url!==path||!['GET','HEAD'].includes(req.method)){
    res.writeHead(404);res.end();return
  }
  const page=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8').replace('<head>','<head><meta name="mongle-preview" content="yes">')
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; connect-src 'none'"})
  res.end(page)
})
server.listen(port,address,async()=>{
  mkdirSync('qa',{recursive:true})
  await QRCode.toFile('qa/phone-qr.png',url,{width:280,margin:3})
  writeFileSync('qa/mobile.url.txt',url)
  console.log('Same-network preview ready for 2 hours.')
})
setTimeout(()=>server.close(),2*60*60*1000)

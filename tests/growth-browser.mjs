// Exercise the standalone app with a synthetic diary and no network access.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from 'playwright'

const origin='https://growth-diary.test'
const html=readFileSync(process.argv.includes('--stdin')?0:'dist/index.html')
const birth='2026-01-01',today='2026-07-01'
const measure=(day,height,weight,head,time='12:00')=>({
  id:day+'-'+time,day,time,type:'note',text:'',minutes:0,ml:0,nap:false,
  growth:{height,weight,head}
})
const diary={
  demo:false,profile:{name:'테스트',birth},checks:{},entries:[
    measure(birth,49.6,3.3,34.2),
    measure('2026-02-01',54.3,4.2,36.6),
    measure('2026-03-01',58.1,5.3,38.7),
    measure('2026-04-01',61.4,6.1,40.2),
    measure('2026-05-01',63.8,6.6,41.4),
    measure('2026-06-01',65.1,7.1,42.1),
    measure(today,66.5,7.4,42.5),
    measure(today,66.8,7.5,42.9,'18:00')
  ]
}

const browser=await chromium.launch({channel:'chrome',args:['--disable-background-networking']})
try{
  const page=await browser.newPage({
    locale:'ko-KR',timezoneId:'Asia/Seoul',viewport:{width:390,height:844},
    isMobile:true,hasTouch:true,serviceWorkers:'block'
  })
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(5000)
  await page.route('**/*',route=>{
    const url=route.request().url()
    if(url===origin+'/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html})
    if(url===origin+'/api/session')return route.fulfill({json:{clientId:'',user:null,version:0}})
    if(url===origin+'/api/status')return route.fulfill({json:{available:false}})
    return route.abort()
  })
  await page.clock.setFixedTime(new Date('2026-07-01T11:00:00Z'))
  await page.addInitScript(data=>{
    const key='mongle-diary-v1'
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data))
  },diary)
  const checkDiary=async()=>assert.deepEqual(
    await page.evaluate(()=>JSON.parse(localStorage.getItem('mongle-diary-v1'))),diary
  )
  const tap=(name,scope=page)=>scope.getByRole('button',{name,exact:true}).tap()
  const panel=page.locator('.growth-measure')
  const metric=panel.locator('.growth-pick button')
  const plot=panel.locator('.growth-plot')
  const readout=panel.locator('.pct-readout')
  const sex=name=>panel.locator('.growth-sex').getByRole('button',{name,exact:true})
  const girls=sex('여아 기준'),boys=sex('남아 기준')
  async function open(){
    await tap('육아 기록')
    await tap('성장일지')
    await plot.waitFor()
    await page.evaluate(()=>document.fonts.ready)
  }
  async function snapshot(name){
    if(!process.env.MONGLE_QA)return
    const target=page.viewportSize().width===320?plot:panel
    await target.evaluate(node=>node.scrollIntoView({block:node.classList.contains('growth-plot')?'center':'start'}))
    await page.screenshot({animations:'disabled',path:'qa/growth-new-'+name+'.png'})
  }
  async function layout(width){
    await page.setViewportSize({width,height:width===320?568:844})
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth||
      [...document.querySelectorAll('.growth-diary,.growth-measure,.growth-pick,.growth-sex,.pct-readout')]
        .some(node=>node.scrollWidth>node.clientWidth+1))
    assert.equal(overflow,false,'Growth chart overflows at '+width+'px')
    for(const node of await panel.locator('.centile-label,.growth-sex button,.growth-plot').all()){
      const box=await node.boundingBox()
      assert.ok(box&&box.width>0&&box.x>=-1&&box.x+box.width<=width+1,'Clipped chart at '+width+'px')
    }
  }
  async function bands(){
    const labels=await panel.locator('.centile-label').allTextContents()
    const numbers=labels.map(t=>Number(t.match(/\d+/)?.[0])).sort((a,b)=>a-b)
    assert.deepEqual(numbers,[3,15,50,85,97])
  }
  async function value(expected){
    const text=await readout.innerText()
    assert.match(text,/백분위/)
    assert.ok(text.includes(expected),'Expected '+expected+' in '+text)
  }

  await page.goto(origin)
  await open()
  for(const option of [girls,boys]){
    assert.notEqual(await option.getAttribute('aria-pressed'),'true')
    assert.match(await option.innerText(),/\d+(?:\.\d+)?\s*백분위/)
  }
  await snapshot('comparison')
  await girls.tap()
  assert.equal(await girls.getAttribute('aria-pressed'),'true')
  await value('66.8')
  await bands()
  await layout(390)
  await snapshot('height')
  await layout(320)
  await snapshot('small')
  await layout(390)
  await tap('이전 측정',panel)
  await value('66.5')
  await tap('이전 측정',panel)
  await value('65.1')
  await tap('다음 측정',panel)
  await value('66.5')
  await tap('다음 측정',panel)
  await value('66.8')

  await metric.nth(1).tap()
  await value('7.5')
  await bands()
  await snapshot('weight')
  await tap('백분위 추이',panel)
  assert.match(await panel.innerText(),/평균/)
  await snapshot('percentiles')
  await layout(320)
  await layout(390)
  await tap('측정값 추이',panel)
  await bands()
  await metric.nth(2).tap()
  await value('42.9')
  const first=await readout.innerText()
  await boys.tap()
  assert.equal(await boys.getAttribute('aria-pressed'),'true')
  await value('42.9')
  assert.notEqual(await readout.innerText(),first)
  await snapshot('head')
  await checkDiary()
  await page.reload()
  await open()
  assert.equal(await boys.getAttribute('aria-pressed'),'true')
  await bands()
  await checkDiary()
  assert.deepEqual(errors,[])
  console.log('Passed WHO chart selection, three measures, same-day navigation, percentile average, mobile widths and local persistence')
}finally{await browser.close()}

import test from 'node:test'
import assert from 'node:assert/strict'
import {startCapture} from '../src/pcm.js'

// No browser microphone is used. Supply mono samples to a fake audio graph.
function fixture(t){
  const track=Object.assign(new EventTarget(),{readyState:'live',stop(){this.readyState='ended'}})
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]}
  let processor,closed=false
  class AudioContext {
    sampleRate=16000
    async resume(){}
    async close(){closed=true}
    createMediaStreamSource(){return {connect(){},disconnect(){}}}
    createScriptProcessor(){return processor={connect(){},disconnect(){}}}
  }
  const mediaDevices={getUserMedia:async()=>stream}
  globalThis.window=Object.assign(new EventTarget(),{AudioContext})
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:mediaDevices})
  const control=new AbortController()
  t.after(()=>{
    control.abort()
    delete globalThis.window
    delete navigator.mediaDevices
  })
  const errors=[]
  let limits=0
  return {
    control,track,stream,mediaDevices,errors,
    limits:()=>limits,
    closed:()=>closed,
    start:()=>startCapture({signal:control.signal,onLimit:()=>limits++,onError:e=>errors.push(e)}),
    append:samples=>processor.onaudioprocess({inputBuffer:{getChannelData:()=>samples}}),
  }
}

test('capture emits signed mono PCM in little endian and releases the graph',async t=>{
  const f=fixture(t)
  const session=await f.start()
  const input=new Float32Array(6400).fill(.5)
  input.set([-2,-.5,0,.5,2])
  f.append(input)
  const pcm=await session.stop()
  assert.equal(pcm.length,12800)
  assert.deepEqual([...pcm.slice(0,10)],[0,128,0,192,0,0,0,64,255,127])
  assert.equal(f.track.readyState,'ended')
  assert.ok(f.closed())
  await assert.rejects(session.stop(),{name:'AbortError'})
})

test('late permissions cannot revive an aborted recording',async t=>{
  const f=fixture(t)
  let allow
  f.mediaDevices.getUserMedia=()=>new Promise(resolve=>{allow=resolve})
  const opening=f.start()
  f.control.abort()
  await assert.rejects(opening,{name:'AbortError'})
  allow(f.stream)
  await Promise.resolve()
  assert.equal(f.track.readyState,'ended')
  assert.ok(f.closed())
})

test('denied permission does not leak browser details',async t=>{
  const f=fixture(t)
  f.mediaDevices.getUserMedia=async()=>{throw new DOMException('private','NotAllowedError')}
  await assert.rejects(f.start(),/^Error: 마이크 권한/)
  assert.ok(f.closed())
})

for(const [name,block,error] of [
  ['too short',new Float32Array(6399).fill(.1),/짧아요/],
  ['silent',new Float32Array(8000),/작아요/],
]){
  test(name+' recordings are rejected locally',async t=>{
    const f=fixture(t)
    const session=await f.start()
    f.append(block)
    await assert.rejects(session.stop(),error)
    assert.equal(f.track.readyState,'ended')
  })
}

test('a recording is capped at 60 seconds even if the timer is delayed',async t=>{
  const f=fixture(t)
  const session=await f.start()
  f.append(new Float32Array(960300).fill(.25))
  assert.equal(f.limits(),1)
  assert.equal(f.track.readyState,'ended')
  assert.equal((await session.stop()).length,1920000)
})

test('user cancellation drops buffered samples and releases the microphone',async t=>{
  const f=fixture(t)
  const session=await f.start()
  f.append(new Float32Array(8000).fill(.1))
  f.control.abort()
  assert.equal(f.track.readyState,'ended')
  assert.deepEqual(f.errors,[])
  await assert.rejects(session.stop(),{name:'AbortError'})
})

test('cancellation while converting a 44.1 kHz recording never returns bytes',async t=>{
  const f=fixture(t)
  window.AudioContext=class extends window.AudioContext {sampleRate=44100}
  let finish
  window.OfflineAudioContext=class {
    constructor(channels,count,rate){
      assert.deepEqual([channels,count,rate],[1,16000,16000])
    }
    createBufferSource(){return {connect(){},start(){}}}
    createBuffer(){return {getChannelData:()=>new Float32Array(44100)}}
    startRendering(){return new Promise(resolve=>{finish=resolve})}
  }
  const session=await f.start()
  f.append(new Float32Array(44100).fill(.25))
  const pcm=session.stop()
  assert.equal(f.track.readyState,'ended')
  f.control.abort()
  finish({getChannelData:()=>new Float32Array(16000).fill(.25)})
  await assert.rejects(pcm,{name:'AbortError'})
})

test('an interrupted recording reports once and discards the result',async t=>{
  const f=fixture(t)
  const session=await f.start()
  f.track.dispatchEvent(new Event('ended'))
  f.track.dispatchEvent(new Event('ended'))
  assert.equal(f.errors.length,1)
  assert.match(f.errors[0].message,/중단/)
  assert.ok(f.closed())
  await assert.rejects(session.stop(),{name:'AbortError'})
})

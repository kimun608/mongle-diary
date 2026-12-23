const targetRate=16000
const maxSeconds=60
const interrupted='녹음이 중단됐어요. 마이크를 확인하고 다시 시도해 주세요.'
const unsupported='이 브라우저에서는 녹음할 수 없어요. 기본 받아쓰기나 직접 입력을 이용해 주세요.'
const cancelled=()=>new DOMException('녹음을 취소했어요.','AbortError')

// Use the browser's audio resampler, including at fractional ratios (44.1 kHz).
async function encode(samples,rate,signal){
  const count=Math.floor(samples.length*targetRate/rate)
  if(count<targetRate*.4)throw Error('녹음이 너무 짧아요. 조금 더 길게 말해 주세요.')
  if(rate!==targetRate){
    const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext
    try{
      const offline=new Offline(1,count,targetRate)
      const source=offline.createBufferSource()
      source.buffer=offline.createBuffer(1,samples.length,rate)
      source.buffer.getChannelData(0).set(samples)
      source.connect(offline.destination)
      source.start()
      samples=(await offline.startRendering()).getChannelData(0)
    }catch{
      if(signal.aborted)throw cancelled()
      throw Error('녹음을 변환하지 못했어요. 기본 받아쓰기를 이용해 주세요.')
    }
  }
  if(signal.aborted)throw cancelled()
  const pcm=new Uint8Array(count*2)
  const bytes=new DataView(pcm.buffer)
  let audible=0
  for(let i=0;i<count;i++){
    const value=Math.max(-1,Math.min(1,samples[i]))
    if(Math.abs(value)>.002)audible++
    bytes.setInt16(i*2,Math.round(value*(value<0?32768:32767)),true)
  }
  if(audible<80)throw Error('목소리가 너무 작아요. 마이크에 조금 더 가까이 말해 주세요.')
  return pcm
}

// The processor downmixes to a single input channel and leaves its output
// silent. A blob keeps this available in the standalone build as well.
const processorCode=`
  registerProcessor('mongle-mono',class extends AudioWorkletProcessor {
    process(inputs){
      const samples=inputs[0][0]
      if(samples)this.port.postMessage(samples)
      return true
    }
  })
`
async function createRecorder(context,append,failed){
  if(context.audioWorklet&&window.AudioWorkletNode){
    const url=URL.createObjectURL(new Blob([processorCode],{type:'text/javascript'}))
    try{
      await context.audioWorklet.addModule(url)
      const node=new window.AudioWorkletNode(context,'mongle-mono',{channelCount:1,channelCountMode:'explicit'})
      node.port.onmessage=event=>append(event.data)
      node.onprocessorerror=failed
      return node
    }catch{
      // Older mobile browsers may not be able to load a worklet.
    }finally{URL.revokeObjectURL(url)}
  }
  const node=context.createScriptProcessor(1024,1,1)
  node.onaudioprocess=event=>append(event.inputBuffer.getChannelData(0))
  return node
}

export async function startCapture({signal,onLimit,onError}){
  if(signal.aborted)throw cancelled()
  const Audio=window.AudioContext||window.webkitAudioContext
  if(!navigator.mediaDevices?.getUserMedia||!Audio)throw Error(unsupported)
  let context,stream,recorder,source,timer,samples,rate
  let used=0,closed=false,ready=false,rejectStart
  const stopped=new Promise((_,reject)=>{rejectStart=reject})
  function release(){
    if(closed)return
    closed=true
    clearTimeout(timer)
    window.removeEventListener('pagehide',failed)
    for(const track of stream?.getTracks()||[]){
      track.removeEventListener('ended',failed)
      track.stop()
    }
    source?.disconnect()
    if(recorder){
      recorder.port?.close()
      recorder.onaudioprocess=null
      recorder.disconnect()
    }
    context?.close().catch(()=>{})
  }
  function discard(){
    signal.removeEventListener('abort',abort)
    release()
    samples=null
  }
  function abort(){
    discard()
    if(!ready)rejectStart(cancelled())
  }
  function failed(){
    if(closed)return
    discard()
    if(!ready)rejectStart(Error(interrupted))
    else onError(Error(interrupted))
  }
  function limit(){
    if(closed)return
    release()
    onLimit()
  }
  function append(block){
    if(closed||!ready)return
    const take=Math.min(samples.length-used,block.length)
    samples.set(block.subarray(0,take),used)
    used+=take
    if(used===samples.length)limit()
  }
  try{
    context=new Audio()
    rate=context.sampleRate
    signal.addEventListener('abort',abort,{once:true})
    window.addEventListener('pagehide',failed)
    // Both resume and permission are initiated from the original user gesture.
    const running=context.resume()
    const mic=navigator.mediaDevices.getUserMedia({audio:{
      channelCount:1,noiseSuppression:true,echoCancellation:true,autoGainControl:true,
    }}).then(input=>{
      // A permission prompt can resolve after the user has closed the dialog.
      if(closed){input.getTracks().forEach(t=>t.stop());return}
      stream=input
      for(const track of stream.getTracks())track.addEventListener('ended',failed)
    })
    const node=createRecorder(context,append,failed).then(value=>{
      if(closed){value.port?.close();value.disconnect()}
      else recorder=value
    })
    await Promise.race([Promise.all([running,mic,node]),stopped])
    if(closed||!stream.getAudioTracks().some(t=>t.readyState==='live'))throw Error()
    samples=new Float32Array(rate*maxSeconds)
    source=context.createMediaStreamSource(stream)
    source.connect(recorder)
    recorder.connect(context.destination)
    ready=true
    timer=setTimeout(limit,maxSeconds*1000)
  }catch(error){
    discard()
    if(signal.aborted)throw cancelled()
    if(error.name==='NotAllowedError'||error.name==='SecurityError')throw Error('마이크 권한을 허용하고 다시 시도해 주세요.')
    throw Error(interrupted)
  }
  return {
    async stop(){
      if(!samples||signal.aborted)throw cancelled()
      const audio=samples.subarray(0,used)
      discard()
      const pcm=await encode(audio,rate,signal)
      if(signal.aborted)throw cancelled()
      return pcm
    },
  }
}

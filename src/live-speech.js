// One push-to-talk turn per connection. Only the SDP offer goes through
// Firebase. The live microphone track flows over WebRTC after consent.
export function liveSpeech({request,onText,onState,onEnd}){
  const controller=new AbortController()
  const {signal}=controller
  let peer,track,channel,timeout,commitTimer,preview='',ready=false,stopping=false
  function done(message='',quiet=false){
    if(signal.aborted)return
    controller.abort()
    clearTimeout(timeout);clearTimeout(commitTimer)
    document.removeEventListener('visibilitychange',background)
    window.removeEventListener('pagehide',background)
    track?.stop()
    channel?.close()
    peer?.close()
    if(!quiet)onEnd(message)
  }
  function background(e){
    if(document.hidden||e.type==='pagehide')done('화면이 닫혀 음성 입력을 멈췄어요.')
  }
  function lost(){
    done(preview?'연결이 끊겼어요. 받아쓴 내용을 확인해 주세요.':'음성 연결이 끊겼어요. 다시 시도해 주세요.')
  }
  function stop(){
    if(stopping||signal.aborted)return
    if(!ready){done();return}
    stopping=true
    clearTimeout(timeout)
    track.stop()
    onState('finishing')
    // Data-channel messages can outrun the final audio packets.
    commitTimer=setTimeout(()=>{
      if(signal.aborted)return
      try{channel.send(JSON.stringify({type:'input_audio_buffer.commit'}))}catch{lost()}
    },320)
    timeout=setTimeout(()=>done(preview?'마지막 부분을 확인해 주세요.':'목소리가 들리지 않았어요. 다시 말해 주세요.'),8000)
  }
  async function connect(){
    try{
      document.addEventListener('visibilitychange',background)
      window.addEventListener('pagehide',background)
      const stream=await navigator.mediaDevices.getUserMedia({audio:{
        channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true
      }})
      if(signal.aborted){stream.getTracks().forEach(t=>t.stop());return}
      track=stream.getAudioTracks()[0]
      if(!track)throw Error()
      track.enabled=false
      track.onended=()=>{if(!stopping)lost()}
      timeout=setTimeout(()=>done('음성 연결이 늦어지고 있어요. 다시 시도해 주세요.'),18000)
      peer=new RTCPeerConnection()
      peer.onconnectionstatechange=()=>{if(peer.connectionState==='failed')lost()}
      peer.addTrack(track,stream)
      channel=peer.createDataChannel('oai-events')
      channel.onclose=lost
      channel.onerror=lost
      channel.onopen=()=>{
        if(signal.aborted)return
        clearTimeout(timeout)
        ready=true
        track.enabled=true
        onState('live')
        timeout=setTimeout(stop,60000)
      }
      channel.onmessage=e=>{
        if(signal.aborted)return
        let event
        try{event=JSON.parse(e.data)}catch{return}
        if(event.type==='conversation.item.input_audio_transcription.delta'&&typeof event.delta==='string'){
          preview+=event.delta
          onText(preview.trimStart())
        }else if(event.type==='conversation.item.input_audio_transcription.completed'){
          const text=event.transcript?.trim()
          if(text)onText(text)
          done(text?'':preview?'받아쓴 내용을 확인해 주세요.':'목소리가 들리지 않았어요. 다시 말해 주세요.')
        }else if(event.type==='error'||event.type==='conversation.item.input_audio_transcription.failed'){
          done('음성을 끝까지 인식하지 못했어요. 내용을 확인해 주세요.')
        }
      }
      const offer=await peer.createOffer()
      await peer.setLocalDescription(offer)
      if(signal.aborted)return
      const res=await request('/api/live',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({sdp:offer.sdp}),signal,cache:'no-store'})
      const data=await res.json()
      if(signal.aborted)return
      if(!res.ok||!data.sdp){
        done(res.status===429?'오늘의 실시간 음성 한도를 모두 썼어요.':res.status===403?'가족 연결을 확인해 주세요.':'실시간 음성에 연결할 수 없어요.')
        return
      }
      await peer.setRemoteDescription({type:'answer',sdp:data.sdp})
    }catch(e){
      if(!signal.aborted)done(e.name==='NotAllowedError'?'마이크 권한을 허용하고 다시 시도해 주세요.':'실시간 음성에 연결할 수 없어요.')
    }
  }
  connect()
  return {stop,abort:()=>done('',true)}
}

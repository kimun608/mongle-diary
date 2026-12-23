import { SpeechError } from './transcribe.js'

const session = JSON.stringify({
  type: 'transcription',
  audio: { input: {
    transcription: {
      model: 'gpt-live-transcribe',
      languages: ['ko'],
      keywords: ['분유', '모유', '기저귀', '낮잠', '밤잠', '밀리리터', '이유식', '수유'],
      delay: 'low',
    },
    turn_detection: null,
  } },
})

// One microphone track and the WebRTC data channel for transcription events.
function validSdp(value) {
  if (typeof value !== 'string' || !/^v=0\r?\n/.test(value) || value.includes('\0')) return false
  const media = value.split(/\r?\n/).filter(line => line.startsWith('m='))
  return media.length === 2 && media.some(line => line.startsWith('m=audio ')) &&
    media.some(line => line.startsWith('m=application '))
}

export function readOffer(req) {
  const fail = () => new SpeechError(400, '음성 연결 정보를 확인할 수 없어요. 다시 시도해 주세요.')
  let body
  try {
    body = req.rawBody ? JSON.parse(req.rawBody.toString('utf8')) : req.body
  } catch {
    throw fail()
  }
  if (!body || Object.keys(body).length !== 1 || !validSdp(body.sdp)) throw fail()
  return body.sdp
}

export async function liveCall(sdp, apiKey, cancel) {
  if (!apiKey?.trim()) throw new SpeechError(503, '지금은 실시간 음성 인식을 사용할 수 없어요.')
  const form = new FormData()
  form.set('sdp', sdp)
  form.set('session', session)
  const timeout = AbortSignal.timeout(15000)
  try {
    const response = await fetch('https://api.openai.com/v1/realtime/calls', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey.trim() },
      redirect: 'error',
      body: form,
      signal: AbortSignal.any([cancel, timeout]),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw Error()
    }
    const answer = await response.text()
    if (!validSdp(answer)) throw Error()
    return answer
  } catch {
    if (timeout.aborted) throw new SpeechError(504, '음성 연결 시간이 초과됐어요. 다시 시도해 주세요.')
    throw new SpeechError(502, '실시간 음성 인식을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.')
  }
}

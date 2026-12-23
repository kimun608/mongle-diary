const sampleRate = 16000
const bytesPerSecond = sampleRate * 2 // mono, signed 16-bit little-endian

export class SpeechError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function checkAudio(contentType, pcm) {
  if (contentType !== 'application/octet-stream') throw new SpeechError(415, '지원하지 않는 녹음 형식이에요.')
  if (!Buffer.isBuffer(pcm) || pcm.length < bytesPerSecond * 0.4) {
    throw new SpeechError(400, '녹음이 너무 짧아요. 조금 더 길게 말씀해 주세요.')
  }
  if (pcm.length > bytesPerSecond * 60) throw new SpeechError(413, '한 번에 60초까지 녹음할 수 있어요.')
  if (pcm.length % 2) throw new SpeechError(400, '녹음이 잘렸어요. 다시 녹음해 주세요.')
}

// Set the duration from the exact sample count, never from client metadata.
function wav(pcm) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // linear PCM
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(bytesPerSecond, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return new Blob([header, pcm], { type: 'audio/wav' })
}

export async function transcribe(pcm, apiKey, cancel) {
  if (!apiKey?.trim()) throw new SpeechError(503, 'AI 받아쓰기를 지금 사용할 수 없어요.')
  const form = new FormData()
  form.set('model', 'gpt-transcribe')
  form.set('file', wav(pcm), 'recording.wav')
  form.append('languages[]', 'ko')
  for (const keyword of ['분유', '모유', '수유', '이유식', '밀리리터', '기저귀', '낮잠', '밤잠', '터미타임']) {
    form.append('keywords[]', keyword)
  }
  form.set('prompt', '아기 돌봄 기록이나 육아 질문을 한국어로 받아씁니다. 시각과 수량, 단위는 들리는 대로 적고 추측으로 보충하지 않습니다.')
  const timeout = AbortSignal.timeout(40000)
  let output
  try {
    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST', headers: { Authorization: 'Bearer ' + apiKey.trim() },
      redirect: 'error', body: form, signal: AbortSignal.any([cancel, timeout]),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw Error()
    }
    output = await response.json()
  } catch {
    if (timeout.aborted) throw new SpeechError(504, '음성 변환 시간이 초과됐어요. 조금 짧게 다시 말해 주세요.')
    throw new SpeechError(502, 'AI 받아쓰기에 실패했어요. 잠시 후 다시 시도하거나 직접 입력해 주세요.')
  }
  if (typeof output?.text !== 'string') throw new SpeechError(502, '음성 변환 결과를 읽지 못했어요.')
  const text = output.text.trim()
  if (!text) throw new SpeechError(422, '목소리를 알아듣지 못했어요. 다시 말해 주세요.')
  return text
}

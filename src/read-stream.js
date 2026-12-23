// Only explicit server errors are safe to show. Network or JSON errors can
// include URLs or fragments of a private conversation.
export class ChatResponseError extends Error {}

function validateAnswer(text) {
  if (typeof text !== 'string' || !text.trim()) throw new ChatResponseError('답변을 받지 못했어요.')
  return text.trim()
}

// onText receives a provisional preview. Only the returned value may be saved.
export async function readChatResponse(response, { onText, signal } = {}) {
  signal?.throwIfAborted()
  const type = response.headers.get('content-type') || ''
  if (!response.ok || !/ndjson/i.test(type)) {
    const data = await response.json().catch(() => null)
    signal?.throwIfAborted()
    if (!response.ok || data?.error) {
      throw new ChatResponseError(typeof data?.error === 'string' && data.error.trim() || '답변을 받지 못했어요.')
    }
    return validateAnswer(data?.answer)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const cancel = () => { reader.cancel().catch(() => {}) }
  signal?.addEventListener('abort', cancel, { once: true })
  let pending = ''
  let answer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      signal?.throwIfAborted()
      pending += decoder.decode(value, { stream: !done })
      const lines = pending.split('\n')
      pending = done ? '' : lines.pop()
      for (const line of lines) {
        signal?.throwIfAborted()
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (typeof event?.error === 'string') throw new ChatResponseError(event.error || '답변을 받지 못했어요.')
        if (event?.done === true) return validateAnswer(answer)
        if (typeof event?.delta !== 'string') throw new ChatResponseError('답변 형식을 확인할 수 없어요.')
        answer += event.delta
        onText?.(answer)
      }
      if (done) throw new ChatResponseError('답변이 끝나기 전에 연결이 끊겼어요.')
    }
  } finally {
    signal?.removeEventListener('abort', cancel)
    if (!signal?.aborted) cancel()
    reader.releaseLock()
  }
}

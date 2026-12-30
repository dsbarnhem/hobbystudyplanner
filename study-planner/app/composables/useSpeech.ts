// Speech to text by the browser itself (Web Speech API): free, no AI call. It hears one language at a time.

/** The part of the browser API used here; TypeScript does not know the constructor. */
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecognitionClass = new () => Recognition

function recognitionClass(): RecognitionClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

/** `onText` gets each finished piece of speech; `hearing` is what is still being worked out. */
export function useSpeech(lang: Ref<string>, onText: (text: string) => void) {
  const supported = ref(false)
  const listening = ref(false)
  const hearing = ref('')
  const error = ref<'blocked' | 'failed' | null>(null)
  let rec: Recognition | null = null
  /** Listen again when the browser stops by itself, which it does after a pause. */
  let goOn = false
  /** Something was heard this round. After a silent round it stops, so the microphone never stays on by accident. */
  let heard = false

  onMounted(() => (supported.value = !!recognitionClass()))

  function listen() {
    const r = new (recognitionClass()!)()
    let done = 0
    heard = false
    r.lang = lang.value
    r.interimResults = true
    // Chrome on Android repeats words in continuous mode, so there it listens sentence by sentence.
    r.continuous = !/android/i.test(navigator.userAgent)
    r.onresult = (e) => {
      heard = true
      let rest = ''
      for (let i = done; i < e.results.length; i++) {
        const result = e.results[i]!
        const text = result[0]!.transcript
        if (result.isFinal) {
          done = i + 1
          if (text.trim()) onText(text)
        } else rest += text
      }
      hearing.value = rest.trim()
    }
    r.onerror = (e) => {
      goOn = false
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') error.value = 'blocked'
      else if (e.error !== 'no-speech' && e.error !== 'aborted') error.value = 'failed'
    }
    r.onend = () => {
      // Safari can stop without finishing the last words.
      if (hearing.value) onText(hearing.value)
      hearing.value = ''
      rec = null
      if (goOn && heard) listen()
      else listening.value = false
    }
    try {
      r.start()
      rec = r
      listening.value = true
    } catch {
      listening.value = false
      error.value = 'failed'
    }
  }

  function start() {
    if (rec) return
    error.value = null
    goOn = true
    listen()
  }

  /** Finishes the last words first. */
  function stop() {
    goOn = false
    rec?.stop()
  }

  /** Stops at once and drops what was not finished. */
  function cancel() {
    goOn = false
    if (rec) {
      rec.onresult = rec.onerror = rec.onend = null
      rec.abort()
      rec = null
    }
    hearing.value = ''
    listening.value = false
  }

  // Another language while listening: carry on in that one.
  watch(lang, () => {
    heard = true
    rec?.stop()
  })
  onBeforeUnmount(cancel)

  return { supported, listening, hearing, error, start, stop, cancel }
}

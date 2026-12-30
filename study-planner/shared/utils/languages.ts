// Short codes for the vocab badges in the calendar. The kids' own codes (SP, CH), not ISO ones.
const CODES: Record<string, string> = {
  english: 'EN', engels: 'EN',
  dutch: 'NL', nederlands: 'NL',
  french: 'FR', frans: 'FR',
  spanish: 'SP', spaans: 'SP',
  chinese: 'CH', chinees: 'CH',
  german: 'DE', duits: 'DE',
  italian: 'IT', italiaans: 'IT'
}

/** What the browser's speech recognition calls them. */
const SPEECH_TAGS: Record<string, string> = {
  NL: 'nl-NL', EN: 'en-GB', FR: 'fr-FR', SP: 'es-ES', CH: 'zh-CN', DE: 'de-DE', IT: 'it-IT'
}

/** "French" -> "FR". An unknown language gets its first two letters. */
export function languageCode(language: string): string {
  const name = language.trim()
  return CODES[name.toLowerCase()] ?? name.slice(0, 2).toUpperCase()
}

export interface SpeechLanguage {
  code: string
  tag: string
}

/** Languages to speak in, the default first: the subject's own language ("Frans" -> French), then Dutch and English. */
export function speechLanguages(subject = ''): SpeechLanguage[] {
  const own = CODES[subject.trim().toLowerCase().split(/[^\p{L}]/u)[0]!]
  return [...new Set([own ?? 'NL', 'NL', 'EN'])].map((code) => ({ code, tag: SPEECH_TAGS[code]! }))
}

/** Spoken words, ready to put after `before`: with a space, and a capital at the start of a sentence. */
export function spokenText(before: string, heard: string): string {
  const text = heard.trim()
  const newSentence = !before.trim() || /[.!?]\s*$/.test(before)
  return (before && !/\s$/.test(before) ? ' ' : '') + (newSentence ? text.charAt(0).toUpperCase() + text.slice(1) : text)
}

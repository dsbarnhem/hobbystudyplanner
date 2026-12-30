import { describe, expect, it } from 'vitest'
import { languageCode, speechLanguages, spokenText } from '../../shared/utils/languages'

describe('languageCode', () => {
  it('uses the codes the kids know, for English and Dutch names', () => {
    expect(['English', 'Dutch', 'French', 'Spanish', 'Chinese'].map(languageCode)).toEqual(['EN', 'NL', 'FR', 'SP', 'CH'])
    expect(languageCode(' frans ')).toBe('FR')
  })
  it('falls back to the first two letters', () => {
    expect(languageCode('Italian')).toBe('IT')
  })
})

describe('speechLanguages', () => {
  const codes = (subject?: string) => speechLanguages(subject).map((l) => l.code)
  it('is Dutch first, then English, without a language subject', () => {
    expect(speechLanguages()).toEqual([{ code: 'NL', tag: 'nl-NL' }, { code: 'EN', tag: 'en-GB' }])
    // Not every subject that starts like a code is a language; nobody speaks Latin to a browser.
    for (const s of ['Chemistry', 'Engineering', 'Geschiedenis', 'Latijn']) expect(codes(s)).toEqual(['NL', 'EN'])
  })
  it('starts with the language of the subject', () => {
    expect(codes('Frans')).toEqual(['FR', 'NL', 'EN'])
    expect(codes('English (literature)')).toEqual(['EN', 'NL'])
    expect(codes('Nederlands')).toEqual(['NL', 'EN'])
  })
})

describe('spokenText', () => {
  it.each([
    ['', ' de cel is klein', 'De cel is klein'],
    ['De cel', 'is klein', ' is klein'],
    ['De cel ', 'is klein', 'is klein'],
    ['Klaar.', 'nu verder', ' Nu verder']
  ])('after "%s"', (before, heard, expected) => expect(spokenText(before, heard)).toBe(expected))
})

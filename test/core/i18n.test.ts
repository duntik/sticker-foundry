import { afterEach, describe, expect, test } from 'vitest'
import { fixed, LANGUAGE_CODES, LANGUAGES, pickLanguage, setLanguage, t } from '../../src/core/i18n'

afterEach(() => setLanguage('en'))

const PLURAL = /_(zero|one|two|few|many|other)$/
const base = (key: string): string => key.replace(PLURAL, '')
const placeholders = (text: string): string[] =>
  [...new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].sort()
const en: Record<string, string> = LANGUAGES.en.messages

describe.each(LANGUAGE_CODES)('%s', (code) => {
  const messages: Record<string, string> = LANGUAGES[code].messages

  test('has every text, none extra and none empty', () => {
    const keys = (m: object): string[] => [...new Set(Object.keys(m).map(base))].sort()
    expect(keys(messages)).toEqual(keys(en))
    expect(Object.keys(messages).filter((k) => !messages[k].trim())).toEqual([])
  })

  test('keeps the placeholders and *emphasis* of the English text', () => {
    for (const [key, text] of Object.entries(messages)) {
      const source = en[key] ?? en[`${base(key)}_other`]
      expect([key, placeholders(text)]).toEqual([key, placeholders(source)])
      expect([key, text.split('*').length]).toEqual([key, source.split('*').length])
    }
  })

  test('has every plural form the language needs', () => {
    const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories
    const plurals = Object.keys(messages).filter((k) => PLURAL.test(k))
    for (const key of new Set(plurals.map(base)))
      expect(plurals.filter((k) => base(k) === key).sort()).toEqual(
        forms.map((f) => `${key}_${f}`).sort()
      )
  })
})

test('the first preferred language the app has is used, else English', () => {
  expect(pickLanguage(['de-AT', 'en'])).toBe('de')
  expect(pickLanguage(['fr-FR', 'ru_RU'])).toBe('ru')
  expect(pickLanguage(['fr'])).toBe('en')
  expect(pickLanguage([])).toBe('en')
})

test('t fills in values and picks the plural', () => {
  expect(t('sheet.sheets', { count: 1 })).toBe('1 sheet')
  setLanguage('ru')
  expect([1, 3, 5, 21].map((count) => t('sheet.sheets', { count }))).toEqual([
    '1 лист',
    '3 листа',
    '5 листов',
    '21 лист'
  ])
  // values are inserted as they are, even when they look like patterns
  expect(t('remove.title', { name: '$& {{x}}' })).toBe('Удалить «$& {{x}}»?')
})

test('numbers use the decimal separator of the language', () => {
  expect(fixed(1.25, 2)).toBe('1.25')
  setLanguage('de')
  expect(fixed(1.25, 2)).toBe('1,25')
  expect(fixed(2, 0)).toBe('2')
})

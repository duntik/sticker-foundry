import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { language, setLanguage } from '../../src/core/i18n'
import { LanguageSetting } from '../../src/main/language'

afterEach(() => setLanguage('en'))
const dir = (): string => mkdtempSync(join(tmpdir(), 'icolor-lang-'))

test('starts in the system language and remembers another choice', () => {
  const d = dir()
  const first = new LanguageSetting(d, ['ru-RU'])
  expect([first.choice, first.current, language()]).toEqual(['system', 'ru', 'ru'])
  const changed = vi.fn()
  first.onChange(changed)
  first.choose('de')
  expect(changed).toHaveBeenCalledOnce()
  expect(language()).toBe('de')
  expect(new LanguageSetting(d, ['ru-RU']).current).toBe('de')
  first.choose('system')
  expect(new LanguageSetting(d, ['ru-RU']).current).toBe('ru')
})

test('a damaged file or unknown language falls back to the system language', () => {
  const d = dir()
  writeFileSync(join(d, 'settings.json'), '{oops')
  expect(new LanguageSetting(d, ['de']).current).toBe('de')
  writeFileSync(join(d, 'settings.json'), JSON.stringify({ language: 'xx', other: 1 }))
  const s = new LanguageSetting(d, ['de'])
  expect(s.choice).toBe('system')
  s.choose('en')
  expect(JSON.parse(readFileSync(join(d, 'settings.json'), 'utf8'))).toEqual({
    language: 'en',
    other: 1
  })
})

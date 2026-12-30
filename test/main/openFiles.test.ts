import { expect, test } from 'vitest'
import { openedPaths, sortOpenedPaths } from '../../src/main/openFiles'

test('Finder opens: projects open as projects, images become stickers, anything else is ignored', () => {
  expect(
    sortOpenedPaths([
      '/a/Stickers.icstudio',
      '/a/cat.PNG',
      '/a/b.jpeg',
      '/a/notes.txt',
      '/a/x.webp',
      '/a/IMG_1.HEIC',
      '/a/p.heif'
    ])
  ).toEqual({
    projects: ['/a/Stickers.icstudio'],
    images: ['/a/cat.PNG', '/a/b.jpeg', '/a/x.webp', '/a/IMG_1.HEIC', '/a/p.heif'],
    ignored: ['/a/notes.txt']
  })
})

test('Windows command lines: switches, the app itself and other files are left out', () => {
  expect(
    openedPaths([
      'out/main/index.js',
      '--user-data-dir=C:\\x.png',
      'C:\\My Art\\a.PNG',
      'b.icstudio'
    ])
  ).toEqual(['b.icstudio', 'C:\\My Art\\a.PNG'])
})

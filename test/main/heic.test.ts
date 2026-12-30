import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { decode } from 'fast-png'
import { expect, test } from 'vitest'
import { readableImages } from '../../src/main/heic'

// On Windows these need the HEIF and HEVC extensions from the Microsoft Store.
// 200 × 100 art with transparent corners, stored with EXIF orientation 6 (turn 90° to view)
const rotated = new Uint8Array(readFileSync(join(__dirname, '../samples/rotated.heic')))

test.runIf(process.platform !== 'linux')(
  'a HEIC becomes an upright PNG (that keeps its transparency on a Mac)',
  async () => {
    const { files, failed } = await readableImages([{ name: 'IMG_0001.HEIC', bytes: rotated }])
    expect(failed).toEqual([])
    expect(files[0].name).toBe('IMG_0001.HEIC')
    const png = decode(files[0].bytes)
    expect([png.width, png.height]).toEqual([100, 200])
    // Windows' decoder leaves transparency out
    if (process.platform === 'darwin') expect([png.channels, png.data[3]]).toEqual([4, 0])
  }
)

test('other images pass through untouched', async () => {
  const bytes = new Uint8Array([1, 2, 3])
  const { files } = await readableImages([{ name: 'cat.png', bytes }])
  expect(files[0].bytes).toBe(bytes)
})

test.runIf(process.platform !== 'linux')(
  'a HEIC that cannot be read is reported, not added',
  async () => {
    const { files, failed } = await readableImages([
      { name: 'broken.heic', bytes: new Uint8Array([0, 1, 2]) }
    ])
    expect(files).toEqual([])
    expect(failed).toEqual(['broken.heic'])
  }
)

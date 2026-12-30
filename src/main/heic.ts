import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { HEIC_FILE } from '../shared/images'
import type { DroppedFile } from '../shared/api'
import { callHelper } from './winHelper'

const run = promisify(execFile)
const SIPS = '/usr/bin/sips'
const SRGB = '/System/Library/ColorSync/Profiles/sRGB Profile.icc'

/**
 * HEIC → PNG with the system's own decoder. On Windows that needs the HEIF and HEVC extensions
 * from the Microsoft Store. On macOS it goes through BMP because sips only applies the photo's
 * rotation when the target format has no orientation tag; straight to PNG it copies the tag
 * and leaves the pixels sideways. The sRGB match keeps iPhone (Display P3) colors right.
 */
async function heicToPng(bytes: Uint8Array): Promise<Uint8Array> {
  const dir = await mkdtemp(join(tmpdir(), 'sticker-foundry-heic-'))
  try {
    const src = join(dir, 'in.heic'),
      bmp = join(dir, 'upright.bmp'),
      png = join(dir, 'out.png')
    await writeFile(src, bytes)
    if (process.platform === 'win32') await callHelper({ op: 'heic', path: src, output: png })
    else {
      await run(SIPS, ['-s', 'format', 'bmp', '-m', SRGB, src, '--out', bmp])
      await run(SIPS, ['-s', 'format', 'png', bmp, '--out', png])
    }
    return new Uint8Array(await readFile(png))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Converts any HEIC/HEIF files to PNG (names kept); files that fail to convert are listed by name. */
export async function readableImages(
  files: DroppedFile[]
): Promise<{ files: DroppedFile[]; failed: string[] }> {
  const out: DroppedFile[] = [],
    failed: string[] = []
  for (const f of files) {
    if (!HEIC_FILE.test(f.name)) {
      out.push(f)
      continue
    }
    try {
      out.push({ name: f.name, bytes: await heicToPng(f.bytes) })
    } catch {
      failed.push(f.name)
    }
  }
  return { files: out, failed }
}

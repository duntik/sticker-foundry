import { t } from '../core/i18n'
import { net } from 'electron'
import type { DroppedFile } from '../shared/api'
import { IMAGE_FILE } from '../shared/images'
import { extForType, nameForImage } from '../shared/webImage'

/** Larger than any sticker art should be; stops a stray drag of a huge file filling memory. */
const MAX_BYTES = 64 * 1024 * 1024

type Fetch = (url: string) => Promise<Response>

/**
 * Downloads an image dragged (or pasted) in from a browser. Runs in the main process so the
 * page's CORS rules and the renderer's CSP don't apply. Throws with a message fit for the user.
 */
export async function fetchImage(
  url: string,
  // Chromium's net.fetch refuses data: URLs; Node's fetch decodes them.
  fetchFn: Fetch = (u) => (/^data:/i.test(u) ? fetch(u) : net.fetch(u))
): Promise<DroppedFile> {
  if (!/^(https?:|data:image\/)/i.test(url)) throw new Error(t('error.webOnly'))
  const res = await fetchFn(url)
  if (!res.ok)
    throw new Error(t('error.webStatus', { status: `${res.status} ${res.statusText}`.trim() }))
  const type = res.headers.get('content-type')
  const name = nameForImage(url, type)
  // Some servers send images untyped or as octet-stream; trust an image file name in the URL then.
  const untyped = /^((application|binary)\/octet-stream)?$/i.test((type ?? '').split(';')[0].trim())
  const urlNamesImage = !/^data:/i.test(url) && IMAGE_FILE.test(new URL(url).pathname)
  if (!extForType(type) && !(untyped && urlNamesImage)) {
    throw new Error(
      type ? t('error.webTypeNamed', { type: type.split(';')[0] }) : t('error.webType')
    )
  }
  const length = Number(res.headers.get('content-length'))
  if (length > MAX_BYTES) throw new Error(t('error.webTooLarge'))
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > MAX_BYTES) throw new Error(t('error.webTooLarge'))
  if (bytes.length === 0) throw new Error(t('error.webEmpty'))
  return { name, bytes }
}

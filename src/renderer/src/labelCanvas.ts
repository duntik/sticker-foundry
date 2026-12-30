import type { Placed } from '../../core/layout/pack'
import { coverRect, labelCutPaths } from '../../core/render/labelPdf'
import type { BuiltSticker } from '../../core/sticker'
import type { Rgba } from '../../core/types'
import { CANVAS } from './theme'

/** Decoded bitmaps, kept for as long as the image they come from. */
class Bitmaps<K extends object> {
  private readonly ready = new WeakMap<K, ImageBitmap>()
  constructor(private readonly decode: (key: K) => Promise<ImageBitmap>) {}

  /** The bitmap if it is decoded; otherwise null, and `onReady` is called once it is. */
  get(key: K, onReady: () => void): ImageBitmap | null {
    const b = this.ready.get(key)
    if (!b) void this.load(key).then(onReady)
    return b ?? null
  }

  async load(key: K): Promise<ImageBitmap> {
    const b = this.ready.get(key) ?? (await this.decode(key))
    this.ready.set(key, b)
    return b
  }
}

export const stickerBitmaps = new Bitmaps<Rgba>((r) =>
  createImageBitmap(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height))
)
export const backgroundBitmaps = new Bitmaps<Uint8Array>((bytes) =>
  createImageBitmap(new Blob([bytes as BlobPart]))
)

export interface LabelDrawing {
  widthMm: number
  lengthMm: number
  edgeMm: number
  placed: Placed[]
  pieces: Map<string, BuiltSticker>
  /** Null while a bitmap is still being decoded; it is left out. */
  bitmap(sticker: BuiltSticker): ImageBitmap | null
  background?: ImageBitmap | null
}

/** Draws a label with its cut lines. `g` is scaled to mm; `pxPerMm` sizes the cut line's dashes. */
export function drawLabel(
  g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  pxPerMm: number,
  { widthMm, lengthMm, edgeMm: e, placed, pieces, bitmap, background }: LabelDrawing
): void {
  g.fillStyle = CANVAS.stock
  g.fillRect(0, 0, widthMm, lengthMm)
  if (background) {
    const r = coverRect(background.width, background.height, widthMm, lengthMm)
    g.drawImage(background, r.x, r.y, r.width, r.height)
  }
  // the band the knife must stay out of
  g.fillStyle = CANVAS.edgeBand
  g.fillRect(0, 0, widthMm, e)
  g.fillRect(0, lengthMm - e, widthMm, e)
  g.fillRect(0, e, e, lengthMm - 2 * e)
  g.fillRect(widthMm - e, e, e, lengthMm - 2 * e)
  for (const p of placed) {
    const st = pieces.get(p.stickerId)
    const bmp = st && bitmap(st)
    if (!bmp) continue
    g.save()
    g.translate(p.xMm, p.yMm)
    if (p.rotation === 90) {
      g.translate(st.heightMm, 0)
      g.rotate(Math.PI / 2)
    }
    g.drawImage(bmp, 0, 0, st.widthMm, st.heightMm)
    g.restore()
  }
  g.strokeStyle = CANVAS.cut
  g.lineWidth = 1.2 / pxPerMm
  g.setLineDash([3 / pxPerMm, 2 / pxPerMm])
  for (const path of labelCutPaths(
    { lengthMm, placed: placed.filter((p) => pieces.has(p.stickerId)) },
    pieces
  )) {
    g.beginPath()
    path.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)))
    g.closePath()
    g.stroke()
  }
  g.setLineDash([])
}

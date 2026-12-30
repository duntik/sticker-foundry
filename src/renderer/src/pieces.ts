import type { BuiltSticker } from '../../core/sticker'
import { pieceId, useStore, type Build } from './store'

/** Pieces by layout id (`${stickerId}:${k}`). */
export function builtPieces(built: Map<string, Build>): Map<string, BuiltSticker> {
  const map = new Map<string, BuiltSticker>()
  for (const [id, b] of built)
    if (b.status === 'ok') b.pieces.forEach((p, k) => map.set(pieceId(id, k), p))
  return map
}

export const usePieces = (): Map<string, BuiltSticker> => builtPieces(useStore((s) => s.built))

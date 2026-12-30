import { insideUsable, pageLength } from '../../core/layout/pack'
import type { Project } from '../../core/project/schema'
import type { StickerSettings } from '../../core/sticker'
import type { AgentCall, AgentResult } from '../../shared/agentProtocol'
import { AGENT_TOOLS, type AgentArgs, type AgentToolName } from '../../shared/agentTools'
import type { DroppedFile } from '../../shared/api'
import { useAgentUi } from './agentUi'
import { fileName, ipcErrorText, unplaceableText, WARNING_TEXT } from './copy'
import { backgroundBitmaps, drawLabel, stickerBitmaps } from './labelCanvas'
import { builtPieces } from './pieces'
import { printBlocker, printJob, usePrinting } from './printing'
import { modalOpen } from './shortcuts'
import { stickerWorkers } from './stickerPool'
import {
  allMaterials,
  currentMaterial,
  fitPage,
  isUnsaved,
  sheetPicksSize,
  stickerOfPiece,
  useStore
} from './store'

/** Placed copies listed in one get_state answer; a big job has hundreds. */
const MAX_COPIES_LISTED = 200
/** Longest side of a preview picture: more is scaled down before a model sees it. */
const PREVIEW_MAX_PX = 1500

const store = useStore.getState
const round = (v: number): number => Math.round(v * 100) / 100

/** Waits until every sticker is rebuilt and laid out. */
async function settled(): Promise<void> {
  do {
    await stickerWorkers.idle()
    // the store takes a finished build in just after the worker's answer, and may start another
    await new Promise((r) => setTimeout(r))
  } while (stickerWorkers.busy)
}

function sticker(id: string): Project['stickers'][number] {
  const found = store().project.stickers.find((s) => s.id === id)
  if (!found) throw new Error(`There is no sticker "${id}"; get_state lists the ids`)
  return found
}

/** A sticker's settings under the names update_sticker takes. */
function settingsOut(s: StickerSettings): AgentArgs<'update_sticker'>['settings'] {
  const { rimFill: f } = s
  return {
    heightMm: s.heightMm,
    rotationDeg: s.rotationDeg,
    rimMm: s.rimMm,
    rimFill:
      f.kind === 'color'
        ? `#${f.rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`
        : f.kind,
    bleedMm: s.bleedMm,
    shape: s.shape,
    smoothing: s.smoothing,
    corners: s.corners,
    pieces: s.pieces,
    fillHoles: s.fillHoles,
    background: s.background,
    peel: s.peel,
    alphaThreshold: s.alphaThreshold,
    speckMinAreaMm2: s.speckMinAreaMm2,
    dropTinyPieces: s.dropTinyPieces
  }
}

function settingsIn(
  given: NonNullable<AgentArgs<'update_sticker'>['settings']>
): Partial<StickerSettings> {
  const { rimFill, ...rest } = given
  const out: Partial<StickerSettings> = { ...rest }
  if (rimFill === 'white' || rimFill === 'extend') out.rimFill = { kind: rimFill }
  else if (rimFill) {
    const n = parseInt(rimFill.slice(1), 16)
    out.rimFill = { kind: 'color', rgb: [n >> 16, (n >> 8) & 255, n & 255] }
  }
  // as with the Rotation slider: layouts then keep the art as turned
  if (given.rotationDeg !== undefined) out.turnLocked = true
  return out
}

function state(): object {
  const s = store()
  const { project, layout, built } = s
  const { queues, status } = usePrinting.getState()
  const material = currentMaterial(project, s.library)
  const limit = pageLength(fitPage(project))
  const free = project.layoutMode === 'free'
  const copies = layout.labels.reduce((n, l) => n + l.placed.length, 0)
  let listed = 0
  return {
    file: s.path,
    unsaved: isUnsaved(s),
    stickers: project.stickers.map((x) => {
      const b = built.get(x.id)
      return {
        id: x.id,
        name: x.name,
        ...(free && { quantity: x.qty }),
        ...(b?.status === 'error' && { error: b.error }),
        ...(b?.status === 'ok' && {
          pieces: b.pieces.map((p) => ({
            widthMm: round(p.widthMm),
            heightMm: round(p.heightMm),
            dpi: Math.round(p.sourceDpi),
            ...(p.warnings.length && { warnings: p.warnings.map((w) => WARNING_TEXT[w](p)) })
          }))
        }),
        settings: settingsOut(x.settings)
      }
    }),
    layout: {
      mode: project.layoutMode,
      gapMm: project.page.gapMm,
      ...(free
        ? {
            labelLengthMm: project.page.length.mode === 'fixed' ? project.page.length.mm : 'auto',
            repeatSet: project.setRepeats
          }
        : {
            sheetLengthMm: project.sheet.lengthMm,
            sheetStyle: project.sheet.style,
            sheetSizing: project.sheet.sizing,
            sheetFill: project.sheet.repeatToFill,
            ...(sheetPicksSize(project) && { note: 'Sticker sizes come from the sheet' })
          }),
      backgroundImage: project.background?.name ?? 'none',
      usedPercent: Math.round(layout.usedPct)
    },
    labels: layout.labels.map((l, i) => ({
      label: i + 1,
      widthMm: project.page.printableWidthMm,
      lengthMm: round(l.lengthMm),
      copies: l.placed.slice(0, Math.max(0, MAX_COPIES_LISTED - listed)).map((p) => {
        listed++
        return {
          copyId: p.instanceId,
          stickerId: stickerOfPiece(p.stickerId),
          xMm: round(p.xMm),
          yMm: round(p.yMm),
          widthMm: round(p.wMm),
          heightMm: round(p.hMm),
          rotation: p.rotation,
          ...(project.pins[p.instanceId] && { pinned: true })
        }
      })
    })),
    ...(copies > MAX_COPIES_LISTED && { copiesNotListed: copies - MAX_COPIES_LISTED }),
    doesNotFit: layout.unplaceable.map((u) => ({
      copyId: u.instanceId,
      reason: unplaceableText(u.reason, project.page, limit)
    })),
    job: {
      mode: project.mode,
      copies: project.copies,
      material: { id: material.id, name: material.name, calibrated: material.calibrated },
      printer: s.queue || null
    },
    printers: queues?.map((q) => q.name) ?? 'still looking',
    ...(status && { printerStatus: `${status.state}${status.message && `: ${status.message}`}` }),
    printBlockedBy: printBlocker(s)
  }
}

/** One label as a PNG, drawn like the preview on screen. */
async function previewLabel(n: number): Promise<AgentResult> {
  const { project, layout, built, images } = store()
  const label = layout.labels[n - 1]
  if (!label)
    throw new Error(
      layout.labels.length
        ? `There are only ${layout.labels.length} labels`
        : 'There is no label yet'
    )
  const pieces = builtPieces(built)
  const widthMm = project.page.printableWidthMm
  const bitmaps = new Map(
    await Promise.all(
      [...new Set(label.placed.map((p) => pieces.get(p.stickerId)!))].map(
        async (b) => [b, await stickerBitmaps.load(b.raster)] as const
      )
    )
  )
  const bytes = project.background && images.get(project.background.image)
  const background = bytes ? await backgroundBitmaps.load(bytes) : null
  const pxPerMm = PREVIEW_MAX_PX / Math.max(widthMm, label.lengthMm)
  const canvas = new OffscreenCanvas(
    Math.round(widthMm * pxPerMm),
    Math.round(label.lengthMm * pxPerMm)
  )
  const g = canvas.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.scale(pxPerMm, pxPerMm)
  // a thicker cut line than on screen, so it survives the model's own downscaling
  drawLabel(g, pxPerMm / 2.5, {
    widthMm,
    lengthMm: label.lengthMm,
    edgeMm: project.page.edgeMm,
    placed: label.placed,
    pieces,
    bitmap: (b) => bitmaps.get(b) ?? null,
    background
  })
  const blob = await canvas.convertToBlob({ type: 'image/png' })
  return {
    text: `Label ${n} of ${layout.labels.length}: ${round(widthMm)} × ${round(label.lengthMm)} mm at ${round(pxPerMm)} px per mm, ${label.placed.length} stickers. Dashed lines are cuts; the shaded band at the edge stays empty.`,
    png: new Uint8Array(await blob.arrayBuffer())
  }
}

function setLayout(a: AgentArgs<'set_layout'>): void {
  const { project, setProject } = store()
  const { page, sheet } = project
  setProject({
    ...project,
    layoutMode: a.mode ?? project.layoutMode,
    setRepeats: a.repeatSet ?? project.setRepeats,
    page: {
      ...page,
      gapMm: a.gapMm ?? page.gapMm,
      length:
        a.labelLengthMm === undefined
          ? page.length
          : a.labelLengthMm === 'auto'
            ? { mode: 'auto' }
            : { mode: 'fixed', mm: a.labelLengthMm }
    },
    sheet: {
      ...sheet,
      lengthMm: a.sheetLengthMm ?? sheet.lengthMm,
      style: a.sheetStyle ?? sheet.style,
      sizing: a.sheetSizing ?? sheet.sizing,
      repeatToFill: a.sheetFill ?? sheet.repeatToFill
    }
  })
}

function moveCopy(a: AgentArgs<'move_copy'>): void {
  const { project, layout, pin } = store()
  if (project.layoutMode !== 'free')
    throw new Error('In sheet layout the app places the stickers; switch to free layout first')
  const p = layout.labels.flatMap((l) => l.placed).find((x) => x.instanceId === a.copyId)
  if (a.unpin) {
    if (!project.pins[a.copyId]) throw new Error(`"${a.copyId}" is not pinned`)
    return pin(a.copyId, null)
  }
  if (!p) throw new Error(`There is no placed copy "${a.copyId}"; get_state lists them`)
  const label = (a.label ?? p.label + 1) - 1
  if (label >= layout.labels.length)
    throw new Error(`There are only ${layout.labels.length} labels`)
  const rotation = a.rotation ?? p.rotation
  const turned = rotation !== p.rotation
  const to = {
    xMm: a.xMm ?? p.xMm,
    yMm: a.yMm ?? p.yMm,
    wMm: turned ? p.hMm : p.wMm,
    hMm: turned ? p.wMm : p.hMm
  }
  const { page } = project
  if (!insideUsable(to, page, pageLength(page)))
    throw new Error(
      `A ${round(to.wMm)} × ${round(to.hMm)} mm copy at ${round(to.xMm)}, ${round(to.yMm)} leaves the usable area: ${page.edgeMm} mm must stay free on every side of the ${page.printableWidthMm} × ${pageLength(page)} mm label`
    )
  pin(a.copyId, { label, xMm: to.xMm, yMm: to.yMm, rotation })
}

function setJob(a: AgentArgs<'set_job'>): void {
  const { project, library, setQueue, setProject } = store()
  if (a.materialId && !allMaterials(project, library).some((m) => m.id === a.materialId))
    throw new Error(`There is no material "${a.materialId}"; list_materials has the ids`)
  if (a.printer !== undefined) {
    if (!usePrinting.getState().queues?.some((q) => q.name === a.printer))
      throw new Error(`There is no printer "${a.printer}"; get_state lists them`)
    setQueue(a.printer)
  }
  if (a.mode || a.copies || a.materialId)
    setProject({
      ...project,
      mode: a.mode ?? project.mode,
      copies: a.copies ?? project.copies,
      materialId: a.materialId ?? project.materialId
    })
}

/** Runs `then` now, or once the user has saved or given up their unsaved changes. */
function unlessUnsaved(then: () => void): Promise<void> {
  return new Promise((resolve, reject) =>
    store().unlessUnsaved(
      () => {
        then()
        resolve()
      },
      () => reject(new Error('The user kept the open project, which has unsaved changes'))
    )
  )
}

/** Puts the job to the user, and sends exactly what they were shown if they allow it. */
async function requestPrint(): Promise<string> {
  await settled()
  const blocked = printBlocker(store())
  if (blocked) throw new Error(blocked)
  if (usePrinting.getState().busy) throw new Error('Another job is being sent')
  const job = printJob()
  const allowed = await new Promise<boolean>((answer) =>
    useAgentUi.setState({ print: { job, answer } })
  )
  useAgentUi.setState({ print: null })
  if (!allowed) throw new Error('The user decided not to print')
  const { ok, text } = await usePrinting.getState().send(job)
  if (!ok) throw new Error(text)
  return text
}

/** Tools that change something. Each returns once its change is in the store, if need be with a text. */
const CHANGES: {
  [T in AgentToolName as (typeof AGENT_TOOLS)[T] extends { readOnly: true } ? never : T]: (
    args: AgentArgs<T>,
    files: DroppedFile[]
  ) => void | string | Promise<void | string>
} = {
  add_images: (a, files) =>
    a.contactSheet ? store().addContactSheets(files) : store().addFiles(files),
  update_sticker({ id, settings, quantity }) {
    if (id !== 'all') sticker(id)
    if (quantity !== undefined && store().project.layoutMode !== 'free')
      throw new Error('Quantities apply to the free layout only; a sheet holds one of each')
    const given = settings && settingsIn(settings)
    if (given && Object.keys(given).length) store().updateSettings(id, given)
    if (quantity === undefined) return
    const { project, setProject } = store()
    const stickers = project.stickers.map((s) =>
      id === 'all' || s.id === id ? { ...s, qty: quantity } : s
    )
    setProject({ ...project, stickers })
  },
  duplicate_sticker: ({ id }) => store().duplicateSticker(sticker(id).id),
  remove_sticker: ({ id }) => store().removeSticker(sticker(id).id),
  async set_layout({ backgroundImage, ...rest }, files) {
    if (backgroundImage) await store().setBackground(files[0] ?? null)
    if (Object.keys(rest).length) setLayout(rest)
  },
  move_copy: moveCopy,
  set_job: setJob,
  undo() {
    if (!store().history.canUndo) throw new Error('There is nothing to undo')
    store().undo()
  },
  redo() {
    if (!store().history.canRedo) throw new Error('There is nothing to redo')
    store().redo()
  },
  new_project: () => unlessUnsaved(store().newProject),
  async open_project({ path }, files) {
    const before = store().history
    await unlessUnsaved(() => store().openBytes(files[0].bytes, path))
    if (store().history === before) throw new Error(store().notice ?? 'The project did not open')
  },
  async save_project({ path }) {
    if (!path && !store().path)
      throw new Error('This project has no file yet; give the path of one to create')
    if (!(await store().save(false, path))) throw new Error(store().notice ?? 'Not saved')
    return `Saved to ${fileName(store().path!)}`
  },
  request_print: requestPrint
}

const DIALOG_OPEN =
  'A dialog is open in Sticker Foundry. Ask the user to answer or close it, then try again.'

/** Changing calls run one at a time, in the order they came. */
let last: Promise<unknown> = Promise.resolve()

async function change(call: AgentCall): Promise<AgentResult> {
  if (modalOpen()) throw new Error(DIALOG_OPEN)
  const noticeBefore = store().notice
  const run = CHANGES[call.tool as keyof typeof CHANGES] as (
    args: unknown,
    files: DroppedFile[]
  ) => void | string | Promise<void | string>
  const done = await run(call.args, call.files)
  await settled()
  const { notice } = store()
  return {
    text: JSON.stringify({
      ...(done && { done }),
      // such as a file that couldn't be read, or a sticker shrunk to fit
      ...(notice && notice !== noticeBefore && { notice }),
      ...state()
    })
  }
}

async function carryOut(call: AgentCall): Promise<AgentResult> {
  switch (call.tool) {
    case 'get_state':
      await settled()
      return { text: JSON.stringify(state()) }
    case 'preview_label':
      await settled()
      return previewLabel((call.args as AgentArgs<'preview_label'>).label)
    case 'list_materials': {
      const { project, library } = store()
      return {
        text: JSON.stringify(
          allMaterials(project, library).map(({ id, name, ink, calibrated, builtIn }) => ({
            id,
            name,
            ink,
            calibrated,
            builtIn
          }))
        )
      }
    }
    default: {
      // not queued behind the dialog: the agent hears at once why it has to wait
      if (modalOpen()) throw new Error(DIALOG_OPEN)
      const result = last.then(() => change(call))
      last = result.catch(() => {})
      return result
    }
  }
}

/** Answers AI agents' tool calls; returns a function that stops. */
export function serveAgents(): () => void {
  return window.icolor.onAgentCall((call) => {
    carryOut(call).then(
      (result) => window.icolor.agentReply(call.callId, { ok: true, result }),
      (e: unknown) => window.icolor.agentReply(call.callId, { ok: false, error: ipcErrorText(e) })
    )
  })
}

import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { supabase } from '../services/supabase'
import { useAuth } from '../contexts/Auth'
import type { Doc } from './Documents'

pdfjs.GlobalWorkerOptions.workerSrc = worker
type Color = [number, number, number]
type Edit = { page: number; text: string; x: number; y: number; w: number; size: number; family: string; bold: boolean; italic: boolean; bg: Color; fg: Color }
type Edits = Record<string, Edit>
type Item = { key: string; str: string; box: number[]; base: Omit<Edit, 'text' | 'bg' | 'fg'> }

async function build(original: Uint8Array, edits: Edits) {
  const pdf = await PDFDocument.load(original)
  for (const e of Object.values(edits)) {
    const page = pdf.getPage(e.page - 1)
    const b = e.bold, i = e.italic
    const names = e.family === 'monospace' ? ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique']
      : e.family === 'serif' ? ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic']
      : ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique']
    const font = await pdf.embedFont(StandardFonts[names[(b ? 1 : 0) + (i ? 2 : 0)] as keyof typeof StandardFonts])
    const color = rgb(...e.fg)
    let width = 0, image
    try { width = font.widthOfTextAtSize(e.text, e.size) } catch {
      // Characters outside the standard fonts (e.g. Bangla) are drawn as an image.
      const c = document.createElement('canvas'), g = c.getContext('2d')!
      const css = `${i ? 'italic' : ''} ${b ? 'bold' : ''} 100px ${e.family}`
      g.font = css; c.width = Math.ceil(g.measureText(e.text).width) || 1; c.height = 140
      g.font = css; g.fillStyle = `rgb(${e.fg.map(v => v * 255).join(',')})`; g.fillText(e.text, 0, 105)
      image = await pdf.embedPng(c.toDataURL())
      width = c.width * e.size / 100
    }
    page.drawRectangle({ x: e.x, y: e.y - e.size * 0.25, width: Math.max(e.w, width), height: e.size * 1.2, color: rgb(...e.bg) })
    if (image) page.drawImage(image, { x: e.x, y: e.y - e.size * 0.35, width, height: e.size * 1.4 })
    else page.drawText(e.text, { x: e.x, y: e.y, size: e.size, font, color })
  }
  return pdf.save()
}

export default function Editor({ doc, close }: { doc: Doc; close: () => void }) {
  const userId = useAuth().profile!.id
  const canvas = useRef<HTMLCanvasElement>(null)
  const [original, setOriginal] = useState<Uint8Array>()
  const [history, setHistory] = useState<Edits[]>([{}])
  const [at, setAt] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [zoom, setZoom] = useState(1.25)
  const [items, setItems] = useState<Item[]>([])
  const [sel, setSel] = useState<Item>()
  const [draft, setDraft] = useState('')
  const [status, setStatus] = useState('Loading…')
  const edits = history[at]
  const dirty = useRef(false)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => { (async () => {
    const [file, saved] = await Promise.all([
      supabase.storage.from('originals').download(doc.storage_path),
      supabase.from('editing_sessions').select('session_data').match({ user_id: userId, document_id: doc.id }).maybeSingle(),
    ])
    const error = file.error ?? saved.error
    if (error) return setStatus(error.message)
    setHistory([(saved.data?.session_data?.edits ?? {}) as Edits])
    setOriginal(new Uint8Array(await file.data!.arrayBuffer()))
    setStatus('Click any text to edit it.')
  })() }, [doc, userId])

  function save(next: Edits) {
    setStatus('Saving…')
    queue.current = queue.current.then(async () => {
      const { error } = await supabase.from('editing_sessions').upsert({ user_id: userId, document_id: doc.id, session_data: { edits: next } }, { onConflict: 'user_id,document_id' })
      setStatus(error ? `Not saved: ${error.message}` : 'Saved.')
    })
  }
  useEffect(() => { if (dirty.current) save(edits) }, [edits])

  useEffect(() => {
    if (!original) return
    let stale = false
    ;(async () => {
      const data = Object.keys(edits).length ? await build(original, edits) : original.slice()
      const task = pdfjs.getDocument({ data })
      const pdf = await task.promise
      const p = await pdf.getPage(page)
      const view = p.getViewport({ scale: zoom })
      const off = document.createElement('canvas')
      off.width = view.width; off.height = view.height
      await p.render({ canvasContext: off.getContext('2d')!, viewport: view }).promise
      // Text positions always come from the untouched original.
      const sourceTask = pdfjs.getDocument({ data: original.slice() })
      const source = await (await sourceTask.promise).getPage(page)
      await source.getOperatorList()
      const content = await source.getTextContent()
      const found: Item[] = []
      content.items.forEach((t, n) => {
        if (!('str' in t) || !t.str.trim() || Math.abs(t.transform[1]) > 0.01 || Math.abs(t.transform[2]) > 0.01 || t.transform[0] <= 0) return
        const [, , , h, x, y] = t.transform, s = Math.abs(h)
        let name = ''
        try { name = source.commonObjs.get(t.fontName).name ?? '' } catch { /* font name unavailable */ }
        const [a, b, c, d] = view.convertToViewportRectangle([x, y - s * 0.25, x + t.width, y + s])
        found.push({ key: `${page}:${n}`, str: t.str, box: [Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)],
          base: { page, x, y, w: t.width, size: s, family: content.styles[t.fontName]?.fontFamily ?? 'sans-serif', bold: /bold|black|heavy/i.test(name), italic: /italic|oblique/i.test(name) } })
      })
      if (!stale && canvas.current) {
        canvas.current.width = off.width; canvas.current.height = off.height
        canvas.current.getContext('2d')!.drawImage(off, 0, 0)
        setPages(pdf.numPages); setItems(found)
      }
      await task.destroy(); await sourceTask.destroy()
    })().catch(e => { if (!stale) setStatus(`Cannot display or edit this PDF: ${e.message}`) })
    return () => { stale = true }
  }, [original, edits, page, zoom])

  function commit(next: Edits) {
    dirty.current = true
    setHistory([...history.slice(0, at + 1), next]); setAt(at + 1)
  }
  function go(n: number) { dirty.current = true; setAt(n); setSel(undefined) }

  function colors([x, y, w, h]: number[]) {
    const data = canvas.current!.getContext('2d')!.getImageData(x, y, Math.max(1, w), Math.max(1, h)).data
    const count = new Map<string, number>()
    for (let i = 0; i < data.length; i += 4) { const k = `${data[i]},${data[i + 1]},${data[i + 2]}`; count.set(k, (count.get(k) ?? 0) + 1) }
    const list = [...count].sort((a, b) => b[1] - a[1]).map(([k]) => k.split(',').map(v => +v / 255) as Color)
    const bg = list[0]
    const fg = list.find(c => c.reduce((s, v, i) => s + Math.abs(v - bg[i]), 0) > 0.8) ?? [0, 0, 0]
    return { bg, fg }
  }

  function apply() {
    if (!sel) return
    const c = document.createElement('canvas').getContext('2d')!
    c.font = `${sel.base.bold ? 'bold' : ''} ${sel.base.size}px ${sel.base.family}`
    if (c.measureText(draft).width > sel.base.w * 1.05 && !confirm('The new text is longer than the original and may cover nearby content. Apply anyway?')) return
    commit({ ...edits, [sel.key]: { ...sel.base, ...(edits[sel.key] ?? colors(sel.box)), text: draft } })
    setSel(undefined)
  }

  async function download() {
    const name = prompt('File name', `Updated_${doc.display_name.replace(/\.pdf$/i, '')}`)?.trim()
    if (!name || !original) return
    try {
      const url = URL.createObjectURL(new Blob([await build(original, edits) as BlobPart], { type: 'application/pdf' }))
      Object.assign(document.createElement('a'), { href: url, download: `${name.replace(/\.pdf$/i, '')}.pdf` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
      setStatus('Download started.')
    } catch (e) { setStatus((e as Error).message) }
  }

  const button = (label: string, action: () => void, disabled = false) => <button className="btn !px-3 !py-1" disabled={disabled} onClick={action}>{label}</button>

  return <div className="fixed inset-0 z-10 flex flex-col bg-paper dark:bg-slate-900">
    <div className="flex flex-wrap items-center gap-2 border-b p-2">
      {button('Close', async () => { await queue.current; close() })}
      <strong className="max-w-full truncate">{doc.display_name}</strong>
      {button('Undo', () => go(at - 1), at === 0)}
      {button('Redo', () => go(at + 1), at === history.length - 1)}
      {button('Reset page', () => commit(Object.fromEntries(Object.entries(edits).filter(([, e]) => e.page !== page))))}
      {button('Reset all', () => commit({}))}
      {button('Save', () => save(edits), !original)}
      {button('Download PDF', download, !original)}
      {button('‹', () => { setPage(page - 1); setSel(undefined) }, page === 1)}
      <span>{page} / {pages}</span>
      {button('›', () => { setPage(page + 1); setSel(undefined) }, page === pages)}
      {button('−', () => { setZoom(zoom - 0.25); setSel(undefined) }, zoom <= 0.5)}
      {button('+', () => { setZoom(zoom + 0.25); setSel(undefined) }, zoom >= 3)}
      <span role="status" className="text-sm">{status}</span>
    </div>
    <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
      {sel && <aside className="max-h-64 space-y-2 overflow-auto border p-3 md:max-h-none md:w-72">
        <p className="break-words text-sm">Original: {sel.str}</p>
        <textarea className="field" rows={3} autoFocus value={draft} onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); apply() } }} />
        <div className="flex gap-2">{button('Apply changes', apply)}{button('Cancel', () => setSel(undefined))}</div>
      </aside>}
      <div className="flex-1 overflow-auto p-2">
        <div className="relative mx-auto w-fit">
          <canvas ref={canvas} className="bg-white" />
          {items.map(t => <button key={t.key} aria-label={`Edit ${edits[t.key]?.text ?? t.str}`}
            className={`absolute hover:bg-primary/20 ${sel?.key === t.key ? 'outline outline-2 outline-primary' : ''}`}
            style={{ left: t.box[0], top: t.box[1], width: t.box[2], height: t.box[3] }}
            onClick={() => { setSel(t); setDraft(edits[t.key]?.text ?? t.str) }} />)}
        </div>
      </div>
    </div>
  </div>
}

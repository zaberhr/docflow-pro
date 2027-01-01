import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import JsBarcode from 'jsbarcode'

function download(canvas: HTMLCanvasElement, name: string) {
  Object.assign(document.createElement('a'), { href: canvas.toDataURL('image/png'), download: name }).click()
}

function Qr() {
  const [type, setType] = useState('Text')
  const [v, setV] = useState({ a: '', b: '', c: '' })
  const [size, setSize] = useState(256)
  const [dark, setDark] = useState('#000000')
  const [light, setLight] = useState('#ffffff')
  const [level, setLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M')
  const [error, setError] = useState('Enter some information.')
  const canvas = useRef<HTMLCanvasElement>(null)
  const labels: Record<string, string[]> = { Text: ['Text'], URL: ['Website URL'], Email: ['Email address'], Phone: ['Phone number'], Contact: ['Name', 'Phone', 'Email'], 'Wi-Fi': ['Network name', 'Password (empty if open)'] }
  const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1')

  useEffect(() => {
    const a = v.a.trim()
    const value = type === 'Email' ? `mailto:${a}` : type === 'Phone' ? `tel:${a}`
      : type === 'Contact' ? `BEGIN:VCARD\nVERSION:3.0\nN:${esc(a)}\nFN:${esc(a)}\nTEL:${v.b}\nEMAIL:${v.c}\nEND:VCARD`
      : type === 'Wi-Fi' ? `WIFI:T:${v.b ? 'WPA' : 'nopass'};S:${esc(v.a)};P:${esc(v.b)};;` : v.a
    const problem = !a ? 'Enter some information.'
      : type === 'URL' && !/^https?:\/\/\S+\.\S+$/i.test(a) ? 'Enter a full URL, starting with http:// or https://'
      : type === 'Email' && !/^\S+@\S+\.\S+$/.test(a) ? 'Enter a valid email address.'
      : type === 'Phone' && !/^\+?[\d\s-]{5,20}$/.test(a) ? 'Enter a valid phone number.' : ''
    setError(problem)
    if (!problem) QRCode.toCanvas(canvas.current!, value, { width: size, margin: 4, errorCorrectionLevel: level, color: { dark, light } }).catch(() => setError('Too much information for one QR code.'))
  }, [type, v, size, dark, light, level])

  return <section className="space-y-3">
    <h2 className="text-xl font-bold">QR code</h2>
    <select className="field" aria-label="Content type" value={type} onChange={e => { setType(e.target.value); setV({ a: '', b: '', c: '' }) }}>{Object.keys(labels).map(t => <option key={t}>{t}</option>)}</select>
    {labels[type].map((label, i) => { const k = (['a', 'b', 'c'] as const)[i]
      return <label key={type + k} className="block">{label}<textarea className="field" rows={type === 'Text' ? 3 : 1} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} /></label> })}
    <label className="block">Size: {size} px<input className="w-full" type="range" min="128" max="1024" step="32" value={size} onChange={e => setSize(+e.target.value)} /></label>
    <div className="flex gap-4"><label>Foreground <input type="color" value={dark} onChange={e => setDark(e.target.value)} /></label><label>Background <input type="color" value={light} onChange={e => setLight(e.target.value)} /></label></div>
    <label className="block">Error correction<select className="field" value={level} onChange={e => setLevel(e.target.value as typeof level)}><option value="L">Low</option><option value="M">Medium</option><option value="Q">Quartile</option><option value="H">High</option></select></label>
    <p role="status">{error || 'Scan it with your phone to check. Keep strong contrast.'}</p>
    <canvas ref={canvas} className={error ? 'hidden' : '!h-auto max-w-full'} />
    <button className="btn" disabled={!!error} onClick={() => download(canvas.current!, 'qr-code.png')}>Download PNG</button>
  </section>
}

function Barcode() {
  const [format, setFormat] = useState('CODE128')
  const [text, setText] = useState('')
  const [width, setWidth] = useState(2)
  const [height, setHeight] = useState(80)
  const [show, setShow] = useState(true)
  const [valid, setValid] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const rules: Record<string, string> = { CODE128: 'Letters, numbers and symbols (English)', CODE39: 'A-Z, 0-9, space and - . $ / + %', EAN13: '12 digits, or 13 with a correct check digit', EAN8: '7 digits, or 8 with a correct check digit', UPC: '11 digits, or 12 with a correct check digit', ITF: 'An even number of digits' }
  const names: Record<string, string> = { EAN13: 'EAN-13', EAN8: 'EAN-8', UPC: 'UPC-A' }

  useEffect(() => {
    let ok = false
    if (text) try { JsBarcode(canvas.current!, text, { format, width, height, displayValue: show, valid: r => { ok = r } }) } catch { ok = false }
    setValid(ok)
  }, [format, text, width, height, show])

  return <section className="space-y-3">
    <h2 className="text-xl font-bold">Barcode</h2>
    <select className="field" aria-label="Barcode type" value={format} onChange={e => setFormat(e.target.value)}>{Object.keys(rules).map(f => <option key={f} value={f}>{names[f] ?? f}</option>)}</select>
    <label className="block">Value<input className="field" value={text} onChange={e => setText(e.target.value)} /></label>
    <label className="block">Bar width: {width}<input className="w-full" type="range" min="1" max="4" value={width} onChange={e => setWidth(+e.target.value)} /></label>
    <label className="block">Height: {height}<input className="w-full" type="range" min="30" max="200" value={height} onChange={e => setHeight(+e.target.value)} /></label>
    <label className="flex gap-2"><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />Show text</label>
    <p role="status">{text && !valid ? `Invalid value. Use: ${rules[format]}` : rules[format]}</p>
    <div className="overflow-x-auto"><canvas ref={canvas} className={valid ? '' : 'hidden'} /></div>
    <button className="btn" disabled={!valid} onClick={() => download(canvas.current!, 'barcode.png')}>Download PNG</button>
  </section>
}

export default function Codes() {
  return <><h1 className="text-2xl font-bold">QR code and barcode generator</h1><div className="grid gap-8 md:grid-cols-2"><Qr /><Barcode /></div></>
}

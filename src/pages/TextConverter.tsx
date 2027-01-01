import { useState } from 'react'
import { formats } from '../utils/text'

const count = (s: string) => `${[...s].length} characters, ${s.match(/\S+/g)?.length ?? 0} words`

export default function TextConverter() {
  const [input, setInput] = useState('')
  const [format, setFormat] = useState('Normalize Text Formatting')
  const [keep, setKeep] = useState(true)
  const [hidden, setHidden] = useState(false)
  const [message, setMessage] = useState('')
  const output = hidden ? '' : formats[format](keep ? input : input.replace(/\s*\n\s*/g, ' '))
  const change = (v: string) => { setInput(v); setHidden(false); setMessage('') }

  async function copy() {
    try { await navigator.clipboard.writeText(output) } catch {
      const box = document.getElementById('output') as HTMLTextAreaElement
      box.select()
      if (!document.execCommand('copy')) return setMessage('Copy failed. Select the text and copy it manually.')
    }
    setMessage('Text copied successfully!')
  }

  return <section className="space-y-3">
    <h1 className="text-2xl font-bold">Smart Text Converter</h1>
    <select className="field" aria-label="Format" value={format} onChange={e => { setFormat(e.target.value); setHidden(false); setMessage('') }}>
      {Object.keys(formats).map(f => <option key={f}>{f}</option>)}
    </select>
    <label className="flex gap-2"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />Keep line breaks</label>
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-2">
        <textarea className="field h-64" aria-label="Input text" placeholder="Type or paste text" value={input} onChange={e => change(e.target.value)} />
        <p className="text-sm">{count(input)}</p>
        <button className="btn" onClick={() => change('')}>Clear input</button>
      </div>
      <div className="space-y-2">
        <textarea id="output" className="field h-64" aria-label="Converted text" readOnly value={output} />
        <p className="text-sm">{count(output)}</p>
        <span className="flex gap-2"><button className="btn" disabled={!output} onClick={copy}>Copy to clipboard</button><button className="btn" onClick={() => setHidden(true)}>Clear output</button></span>
        <p role="status">{message}</p>
      </div>
    </div>
  </section>
}

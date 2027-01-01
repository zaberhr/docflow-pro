import { useEffect, useState } from 'react'
import { supabase } from '../services/supabase'

export type Doc = { id: string; display_name: string; original_filename: string; storage_path: string; file_size: number; created_at: string }
export const size = (b: number) => b < 1048576 ? `${Math.ceil(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`

export async function preview(doc: Doc) {
  const tab = window.open('', '_blank')
  const { data, error } = await supabase.storage.from('originals').createSignedUrl(doc.storage_path, 60)
  if (error) { tab?.close(); return alert(error.message) }
  if (tab) tab.location.href = data.signedUrl
}

export default function Documents() {
  const [docs, setDocs] = useState<Doc[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    supabase.from('documents').select('*').order('created_at', { ascending: false })
      .then(({ data, error }) => { setDocs(data ?? []); setError(error?.message ?? '') })
  }, [])
  if (!docs) return <p>Loading…</p>
  return <section className="space-y-3">
    <h1 className="text-2xl font-bold">My PDF documents</h1>
    <p role="status">{error}</p>
    {!docs.length && !error && <p>No documents are assigned to you yet.</p>}
    {docs.map(d => <article key={d.id} className="card">
      <div className="min-w-0 break-words"><strong>{d.display_name}</strong>
        <p className="text-sm text-slate-500">{size(d.file_size)}, uploaded {new Date(d.created_at).toLocaleDateString()}</p></div>
      <button className="btn" onClick={() => preview(d)}>Preview</button>
    </article>)}
  </section>
}

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../services/supabase'
import { useAuth, type Profile } from '../contexts/Auth'
import { preview, size, type Doc } from './Documents'

type Perm = { document_id: string; user_id: string; can_edit: boolean }

export default function Admin() {
  const me = useAuth().profile!.id
  const [users, setUsers] = useState<Profile[]>([])
  const [docs, setDocs] = useState<Doc[]>([])
  const [perms, setPerms] = useState<Perm[]>([])
  const [search, setSearch] = useState('')
  const [docSearch, setDocSearch] = useState('')
  const [selected, setSelected] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [u, d, p] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.from('documents').select('*').order('created_at', { ascending: false }),
      supabase.from('document_permissions').select('document_id,user_id,can_edit'),
    ])
    const error = u.error ?? d.error ?? p.error
    if (error) return setMessage(error.message)
    setUsers(u.data as Profile[]); setDocs(d.data as Doc[]); setPerms(p.data as Perm[])
  }, [])
  useEffect(() => { load() }, [load])

  async function run(action: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await action
    setMessage(error ? error.message : 'Saved.')
    await load()
  }

  async function upload(files: FileList | null) {
    if (!files?.length || busy) return
    setBusy(true)
    const results: string[] = []
    for (const file of Array.from(files)) {
      const header = await file.slice(0, 5).text()
      if (header !== '%PDF-' || file.size > 52428800) { results.push(`${file.name}: not a PDF or over 50 MB`); continue }
      const path = `${crypto.randomUUID()}.pdf`
      const stored = await supabase.storage.from('originals').upload(path, file, { contentType: 'application/pdf' })
      if (stored.error) { results.push(`${file.name}: ${stored.error.message}`); continue }
      const { error } = await supabase.from('documents').insert({ original_filename: file.name, display_name: file.name, storage_path: path, file_size: file.size, uploaded_by: me })
      if (error) await supabase.storage.from('originals').remove([path])
      results.push(`${file.name}: ${error ? error.message : 'uploaded'}`)
    }
    setMessage(results.join('; ')); setBusy(false); await load()
  }

  async function remove(d: Doc) {
    if (!confirm(`Delete "${d.display_name}" and all its permissions and editing data?`)) return
    const { error } = await supabase.storage.from('originals').remove([d.storage_path])
    if (error) return setMessage(error.message)
    await run(supabase.from('documents').delete().eq('id', d.id))
  }

  function rename(d: Doc) {
    const name = prompt('New display name', d.display_name)?.trim()
    if (name) run(supabase.from('documents').update({ display_name: name }).eq('id', d.id))
  }

  function assign(doc: string, value: string) {
    run(value === 'none'
      ? supabase.from('document_permissions').delete().match({ document_id: doc, user_id: selected })
      : supabase.from('document_permissions').upsert({ document_id: doc, user_id: selected, can_edit: value === 'edit', granted_by: me }, { onConflict: 'document_id,user_id' }))
  }

  const has = (text: string, q: string) => text.toLowerCase().includes(q.toLowerCase())
  const active = users.filter(u => u.account_status === 'active').length
  const chosen = users.find(u => u.id === selected)

  return <section className="space-y-4">
    <h1 className="text-2xl font-bold">Admin panel</h1>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[['Users', users.length], ['Active', active], ['Inactive', users.length - active], ['PDFs', docs.length]].map(([label, n]) =>
        <div key={label} className="card flex-col !items-start"><span className="text-sm">{label}</span><strong className="text-2xl">{n}</strong></div>)}
    </div>
    <p role="status" className="break-words">{busy ? 'Uploading…' : message}</p>

    <label className="block cursor-pointer rounded-lg border-2 border-dashed border-primary p-6 text-center"
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); upload(e.dataTransfer.files) }}>
      Drop PDF files here, or choose files
      <input className="mt-2 block w-full" type="file" accept="application/pdf" multiple disabled={busy} onChange={e => { upload(e.target.files); e.target.value = '' }} />
    </label>

    <h2 className="text-xl font-bold">Documents</h2>
    <input className="field" placeholder="Search by filename" value={docSearch} onChange={e => setDocSearch(e.target.value)} />
    {docs.filter(d => has(d.display_name + d.original_filename, docSearch)).map(d => <div key={d.id} className="card flex-wrap">
      <span className="min-w-0 break-words">{d.display_name} <small>({size(d.file_size)}, file: {d.original_filename})</small></span>
      <span className="flex gap-3"><button className="link" onClick={() => preview(d)}>Preview</button><button className="link" onClick={() => rename(d)}>Rename</button><button className="link" onClick={() => remove(d)}>Delete</button></span>
    </div>)}

    <h2 className="text-xl font-bold">Users</h2>
    <input className="field" placeholder="Search by name or email" value={search} onChange={e => setSearch(e.target.value)} />
    {users.filter(u => has(u.full_name + u.email, search)).map(u => <div key={u.id} className="card flex-wrap">
      <span className="min-w-0 break-words">{u.full_name} <small>({u.email}, {u.role}, {u.account_status})</small></span>
      <span className="flex gap-3">
        <button className="link" onClick={() => setSelected(u.id)}>Manage PDFs</button>
        {u.id !== me && <button className="link" onClick={() => run(supabase.rpc('set_account_status', { target: u.id, new_status: u.account_status === 'active' ? 'inactive' : 'active' }))}>{u.account_status === 'active' ? 'Deactivate' : 'Activate'}</button>}
      </span>
    </div>)}

    {chosen && <>
      <h2 className="text-xl font-bold break-words">PDF access for {chosen.full_name || chosen.email}</h2>
      {docs.map(d => { const p = perms.find(x => x.user_id === selected && x.document_id === d.id)
        return <label key={d.id} className="block break-words">{d.display_name}
          <select className="field" value={!p ? 'none' : p.can_edit ? 'edit' : 'view'} onChange={e => assign(d.id, e.target.value)}>
            <option value="none">No access</option><option value="view">Can view</option><option value="edit">Can view and edit</option>
          </select></label> })}
    </>}
  </section>
}

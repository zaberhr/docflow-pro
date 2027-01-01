import { useState, type FormEvent } from 'react'
import { useAuth } from '../contexts/Auth'
import { supabase } from '../services/supabase'

export default function Home() {
  const { profile, error, reload } = useAuth()
  const [message, setMessage] = useState('')
  const logout = <button className="link" onClick={() => supabase.auth.signOut()}>Log out</button>
  if (!profile) return <main className="p-8"><p>Could not load your profile: {error}</p>{logout}</main>
  if (profile.account_status !== 'active') return <main className="p-8"><p>Your account is deactivated. Contact an administrator.</p>{logout}</main>

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const full_name = String(new FormData(e.currentTarget).get('name')).trim()
    const { error } = await supabase.from('profiles').update({ full_name }).eq('id', profile!.id)
    setMessage(error ? error.message : 'Profile saved.')
    if (!error) await reload()
  }

  return <>
    <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
      <strong>Smart PDF Editor</strong>{logout}
    </header>
    <main className="mx-auto max-w-lg space-y-4 p-4">
      <h1 className="text-2xl font-bold">My profile</h1>
      <p>{profile.email}, {profile.role === 'admin' ? 'administrator' : 'user'}</p>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-sm font-medium">Full name<input className="field" name="name" defaultValue={profile.full_name} required /></label>
        <button className="btn">Save profile</button>
        <p role="status">{message}</p>
      </form>
    </main>
  </>
}

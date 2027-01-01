import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../services/supabase'
import { useAuth } from '../contexts/Auth'

export type Mode = 'login' | 'register' | 'forgot' | 'reset'
const titles = { login: 'Log in', register: 'Create account', forgot: 'Send reset link', reset: 'Set new password' }

export default function AuthPage({ mode }: { mode: Mode }) {
  const { endRecovery } = useAuth()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    if ('confirm' in f && f.password !== f.confirm) return setMessage('Passwords do not match.')
    setBusy(true); setMessage('')
    const appUrl = window.location.origin + import.meta.env.BASE_URL
    const { error } =
      mode === 'login' ? await supabase.auth.signInWithPassword({ email: f.email, password: f.password })
      : mode === 'register' ? await supabase.auth.signUp({ email: f.email, password: f.password, options: { data: { full_name: f.name.trim() }, emailRedirectTo: appUrl } })
      : mode === 'forgot' ? await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: `${appUrl}reset-password` })
      : await supabase.auth.updateUser({ password: f.password })
    setBusy(false)
    if (error) return setMessage(error.message)
    if (mode === 'register') setMessage('Check your email to verify your account.')
    if (mode === 'forgot') setMessage('If that account exists, a reset link is on its way.')
    if (mode === 'reset') endRecovery()
  }

  const input = (name: string, label: string, type: string, min?: number) => (
    <label className="block text-sm font-medium">{label}<input className="field" name={name} type={type} minLength={min} required /></label>
  )
  const newPassword = mode === 'register' || mode === 'reset'
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <h1 className="mb-1 text-2xl font-bold">Smart PDF Editor</h1>
      <p className="mb-6 text-slate-500">&amp; Smart Text Converter</p>
      <form key={mode} onSubmit={submit} className="space-y-4">
        {mode === 'register' && input('name', 'Full name', 'text')}
        {mode !== 'reset' && input('email', 'Email address', 'email')}
        {mode !== 'forgot' && input('password', 'Password', 'password', newPassword ? 8 : undefined)}
        {newPassword && input('confirm', 'Confirm password', 'password', 8)}
        <button className="btn w-full" disabled={busy}>{busy ? 'Please wait…' : titles[mode]}</button>
        <p role="status" className="text-sm">{message}</p>
      </form>
      {mode !== 'reset' && <nav className="flex gap-4 text-sm" onClick={() => setMessage('')}>
        {mode !== 'login' && <Link className="link" to="/login">Log in</Link>}
        {mode !== 'register' && <Link className="link" to="/register">Create account</Link>}
        {mode === 'login' && <Link className="link" to="/forgot-password">Forgot password?</Link>}
      </nav>}
    </main>
  )
}

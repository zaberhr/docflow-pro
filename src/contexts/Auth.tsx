import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../services/supabase'

export type Profile = { id: string; full_name: string; email: string; role: 'admin' | 'user'; account_status: 'active' | 'inactive' }
type State = { session: Session | null; profile: Profile | null; loading: boolean; error: string; recovering: boolean; reload: () => Promise<void>; endRecovery: () => void }
const Ctx = createContext<State>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [error, setError] = useState('')
  const [recovering, setRecovering] = useState(false)
  const userId = session?.user.id

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s); setReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const reload = useCallback(async () => {
    setError('')
    if (!userId) return setProfile(null)
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single()
    if (error) setError(error.message)
    setProfile(data as Profile | null)
  }, [userId])
  useEffect(() => { reload() }, [reload])

  const loading = !ready || Boolean(userId && profile?.id !== userId && !error)
  return <Ctx.Provider value={{ session, profile, loading, error, recovering, reload, endRecovery: () => setRecovering(false) }}>{children}</Ctx.Provider>
}

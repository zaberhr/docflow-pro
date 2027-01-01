import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/Auth'
import AuthPage from './pages/AuthPage'
import Home from './pages/Home'
import { configured } from './services/supabase'
import './styles/index.css'

function App() {
  const { session, loading, recovering } = useAuth()
  if (loading) return <p className="p-8">Loading…</p>
  if (session && recovering) return <AuthPage mode="reset" />
  if (session) return <Routes><Route path="/" element={<Home />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>
  return <Routes>
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
    <Route path="*" element={<Navigate to="/login" replace />} />
  </Routes>
}

createRoot(document.getElementById('root')!).render(
  configured ? <BrowserRouter basename={import.meta.env.BASE_URL}><AuthProvider><App /></AuthProvider></BrowserRouter>
    : <p className="p-8">Copy .env.example to .env, add your Supabase values, then restart.</p>,
)

import { useState } from 'react'
import axios from 'axios'
import { useNavigate } from 'react-router-dom'

type Role = 'ADMIN' | 'USER'

export default function LoginPage() {
  const [role, setRole] = useState<Role>('USER')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const nav = useNavigate()

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    try {
      const res = await axios.post('/api/v1/auth/login', { username, password, role })
      localStorage.setItem('token', res.data.accessToken)
      if (role === 'ADMIN') nav('/admin')
      else nav('/user')
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'Login failed')
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-semibold">Parental Monitoring</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Login sebagai Admin (Orang Tua) atau User (Anak)
        </p>

        <form className="mt-6 space-y-4" onSubmit={onSubmit}>
          <div>
            <label className="text-sm">Role</label>
            <select
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              <option value="USER">User (Anak)</option>
              <option value="ADMIN">Admin (Orang Tua)</option>
            </select>
          </div>

          <div>
            <label className="text-sm">Username</label>
            <input
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="text-sm">Password</label>
            <input
              type="password"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">{error}</div>}

          <button className="w-full rounded-xl bg-slate-950 px-4 py-2 text-white dark:bg-white dark:text-slate-950">
            Login
          </button>
        </form>
      </div>
    </div>
  )
}


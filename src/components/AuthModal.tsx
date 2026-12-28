import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { X, LogOut, UserCheck, Mail } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface ProfileData {
  username: string
  bio: string
  avatar_url: string
  cover_url: string
}

interface AuthModalProps {
  session: Session | null
  onClose: () => void
  onToast: (msg: string) => void
}

export function AuthModal({ session, onClose, onToast }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  const [profile, setProfile] = useState<ProfileData>({
    username: '',
    bio: '',
    avatar_url: '',
    cover_url: '',
  })

  useEffect(() => {
    if (!session?.user) return
    let active = true

    supabase
      .from('profiles')
      .select('username, bio, avatar_url, cover_url')
      .eq('id', session.user.id)
      .single()
      .then(({ data, error: fetchError }) => {
        if (!active) return
        if (fetchError) {
          setError(fetchError.message)
          return
        }
        if (data) {
          setProfile({
            username: data.username ?? '',
            bio: data.bio ?? '',
            avatar_url: data.avatar_url ?? '',
            cover_url: data.cover_url ?? '',
          })
        }
      })

    return () => {
      active = false
    }
  }, [session])

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setInfo('')

    if (!email.trim() || !password.trim()) {
      setError('Укажи email и пароль.')
      return
    }

    setLoading(true)
    try {
      if (mode === 'register') {
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
            data: {
              username: username.trim() || email.split('@')[0],
            },
          },
        })
        if (signUpError) throw signUpError
        setInfo('Письмо для подтверждения отправлено. Перейди по ссылке из почты, затем войди.')
        onToast('Проверь почту для подтверждения аккаунта')
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInError) throw signInError
        onToast('Вход выполнен')
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка авторизации')
    } finally {
      setLoading(false)
    }
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!session?.user) return
    setError('')
    setLoading(true)

    try {
      const { error: upsertError } = await supabase
        .from('profiles')
        .upsert({
          id: session.user.id,
          username: profile.username.trim() || null,
          bio: profile.bio.trim(),
          avatar_url: profile.avatar_url.trim(),
          cover_url: profile.cover_url.trim(),
          updated_at: new Date().toISOString(),
        })
      if (upsertError) throw upsertError
      onToast('Профиль сохранён')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить профиль')
    } finally {
      setLoading(false)
    }
  }

  const handleSignOut = async () => {
    setLoading(true)
    const { error: signOutError } = await supabase.auth.signOut()
    setLoading(false)
    if (signOutError) {
      setError(signOutError.message)
      return
    }
    onToast('Вы вышли из аккаунта')
    onClose()
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="booking-modal">
        <div className="modal-head">
          <h2>
            {session ? <UserCheck size={18} /> : <Mail size={18} />}{' '}
            {session ? 'Профиль игрока' : mode === 'login' ? 'Вход' : 'Регистрация'}
          </h2>
          <button className="modal-close" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>

        {!session ? (
          <form onSubmit={handleAuthSubmit} className="modal-content">
            <div className="mode-switch">
              <button
                type="button"
                className={mode === 'login' ? 'active' : ''}
                onClick={() => {
                  setMode('login')
                  setError('')
                  setInfo('')
                }}
              >
                Вход
              </button>
              <button
                type="button"
                className={mode === 'register' ? 'active' : ''}
                onClick={() => {
                  setMode('register')
                  setError('')
                  setInfo('')
                }}
              >
                Регистрация
              </button>
            </div>

            {mode === 'register' && (
              <label className="field-label">
                Никнейм
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Например, CyberDanil"
                />
              </label>
            )}

            <label className="field-label">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="player@example.com"
              />
            </label>

            <label className="field-label">
              Пароль
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Минимум 6 символов"
              />
            </label>

            {error && <p className="form-error">{error}</p>}
            {info && <p className="form-disclaimer">{info}</p>}

            <button type="submit" className="btn btn-primary submit-booking" disabled={loading}>
              {loading
                ? 'Подождите...'
                : mode === 'login'
                  ? 'Войти'
                  : 'Зарегистрироваться и отправить письмо'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSaveProfile} className="modal-content">
            <p className="form-disclaimer">Аккаунт: {session.user.email}</p>

            <label className="field-label">
              Никнейм
              <input
                type="text"
                value={profile.username}
                onChange={(e) => setProfile((p) => ({ ...p, username: e.target.value }))}
                placeholder="Никнейм"
              />
            </label>

            <label className="field-label">
              О себе
              <input
                type="text"
                value={profile.bio}
                onChange={(e) => setProfile((p) => ({ ...p, bio: e.target.value }))}
                placeholder="Любимая роль, игры, зал"
              />
            </label>

            <label className="field-label">
              Ссылка на аватар
              <input
                type="url"
                value={profile.avatar_url}
                onChange={(e) => setProfile((p) => ({ ...p, avatar_url: e.target.value }))}
                placeholder="https://..."
              />
            </label>

            <label className="field-label">
              Ссылка на обложку
              <input
                type="url"
                value={profile.cover_url}
                onChange={(e) => setProfile((p) => ({ ...p, cover_url: e.target.value }))}
                placeholder="https://..."
              />
            </label>

            {error && <p className="form-error">{error}</p>}

            <button type="submit" className="btn btn-primary submit-booking" disabled={loading}>
              {loading ? 'Сохранение...' : 'Сохранить профиль'}
            </button>

            <button type="button" onClick={handleSignOut} disabled={loading} style={{ width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px 16px", borderRadius: 12, background: "rgba(239, 68, 68, 0.14)", color: "#fca5a5", border: "1px solid rgba(239, 68, 68, 0.35)", fontWeight: 600, cursor: "pointer" }}><LogOut size={16} /> Выйти</button>
          </form>
        )}
      </div>
    </div>
  )
}

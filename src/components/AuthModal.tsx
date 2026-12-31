import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { X, LogOut, UserCheck, Mail } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Turnstile } from './Turnstile'

// Проверяем пароль только при регистрации
const MIN_PASSWORD_LENGTH = 10

function validatePassword(password: string): string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return 'Пароль должен содержать минимум 10 символов.'
  }
  if (!/[A-Z]/.test(password)) {
    return 'Добавьте хотя бы одну заглавную латинскую букву (A-Z).'
  }
  if (!/[a-z]/.test(password)) {
    return 'Добавьте хотя бы одну строчную латинскую букву (a-z).'
  }
  if (!/[0-9]/.test(password)) {
    return 'Добавьте хотя бы одну цифру (0-9).'
  }
  return ''
}

// Понятные сообщения об ошибках авторизации
function translateAuthError(err: unknown): string {
  const message = err instanceof Error
    ? err.message.toLowerCase()
    : ''

  if (message.includes('invalid login credentials')) {
    return 'Неверный email или пароль.'
  }
  if (message.includes('email not confirmed')) {
    return 'Подтвердите email по ссылке из письма.'
  }
  if (message.includes('password should') || message.includes('weak password')) {
    return 'Пароль должен содержать минимум 10 символов, заглавную и строчную латинские буквы и цифру.'
  }
  if (message.includes('rate limit') || message.includes('security purposes') || message.includes('too many requests')) {
    return 'Слишком много попыток. Попробуйте немного позже.'
  }
  if (message.includes('already registered')) {
    return 'Не удалось зарегистрироваться. Попробуйте войти в аккаунт.'
  }
  if (message.includes('invalid email') || message.includes('email address')) {
    return 'Проверьте правильность email.'
  }
  if (message.includes('fetch') || message.includes('network')) {
    return 'Ошибка подключения. Проверьте интернет.'
  }
  return 'Не удалось выполнить авторизацию. Попробуйте позже.'
}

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
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaAttempt, setCaptchaAttempt] = useState(0)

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

    if (mode === 'register') {
      const passwordError = validatePassword(password)
      if (passwordError) {
        setError(passwordError)
        return
      }
    }

    if (loading) return

    if (!captchaToken) {
      setError('\u041f\u0440\u043e\u0439\u0434\u0438\u0442\u0435 \u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0443 \u0431\u0435\u0437\u043e\u043f\u0430\u0441\u043d\u043e\u0441\u0442\u0438.')
      return
    }

    setLoading(true)
    try {
      if (mode === 'register') {
        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            captchaToken,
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
          options: { captchaToken },
        })
        if (signInError) throw signInError
        onToast('Вход выполнен')
        onClose()
      }
    } catch (err) {
      setError(translateAuthError(err))
    } finally {
      setCaptchaToken('')
      setCaptchaAttempt((n) => n + 1)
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
                  placeholder="Например, CyberPlayer"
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
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setError('')
                }}
                placeholder={mode === 'register' ? 'Придумайте пароль' : 'Введите пароль'}
                aria-describedby={mode === 'register' ? 'password-requirements' : undefined}
              />
              {mode === 'register' && (
                <small id="password-requirements" style={{ opacity: 0.8, lineHeight: 1.5 }}>
                  Минимум 10 символов, заглавная и строчная латинские буквы, цифра.
                </small>
              )}
            </label>

            {error && <p className="form-error">{error}</p>}
            <Turnstile
              key={`${mode}-${captchaAttempt}`}
              onToken={setCaptchaToken}
            />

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

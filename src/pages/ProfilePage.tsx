import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ArrowLeft, CalendarDays, Clock3, ImagePlus, LogOut, Save, Shield, Upload, User } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { rooms } from '../data/rooms'
import type { Booking } from '../App'

interface ProfileData {
  username: string
  bio: string
  avatar_url: string
  cover_url: string
}

interface ProfilePageProps {
  session: Session | null
  bookings: Booking[]
  onBack: () => void
  onOpenAuth: () => void
  onOpenBooking: () => void
  onToast: (msg: string) => void
  onProfileSaved?: () => void
}

const MAX_FILE_MB = 5

export function ProfilePage({
  session,
  bookings,
  onBack,
  onOpenAuth,
  onOpenBooking,
  onToast,
  onProfileSaved,
}: ProfilePageProps) {
  const [profile, setProfile] = useState<ProfileData>({
    username: '',
    bio: '',
    avatar_url: '',
    cover_url: '',
  })
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadingField, setUploadingField] = useState<'avatar_url' | 'cover_url' | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!session?.user) return
    let active = true
    setLoading(true)
    setError('')

    supabase
      .from('profiles')
      .select('username, bio, avatar_url, cover_url')
      .eq('id', session.user.id)
      .single()
      .then(({ data, error: fetchError }) => {
        if (!active) return
        setLoading(false)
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

  const persistProfile = async (nextProfile: ProfileData, toastMessage: string) => {
    if (!session?.user) return
    const { error: upsertError } = await supabase.from('profiles').upsert({
      id: session.user.id,
      username: nextProfile.username.trim() || null,
      bio: nextProfile.bio.trim(),
      avatar_url: nextProfile.avatar_url.trim(),
      cover_url: nextProfile.cover_url.trim(),
      updated_at: new Date().toISOString(),
    })
    if (upsertError) throw upsertError
    onToast(toastMessage)
    onProfileSaved?.()
  }

  const handleFileUpload = async (
    field: 'avatar_url' | 'cover_url',
    file: File | undefined
  ) => {
    if (!session?.user || !file) return
    setError('')

    if (!file.type.startsWith('image/')) {
      setError('Выбери файл изображения (PNG, JPG, WEBP).')
      return
    }

    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Файл слишком большой. Максимум ${MAX_FILE_MB} МБ.`)
      return
    }

    const rawExt = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const ext = rawExt.replace(/[^a-z0-9]/g, '') || 'jpg'
    const prefix = field === 'avatar_url' ? 'avatar' : 'cover'
    const path = `${session.user.id}/${prefix}-${Date.now()}.${ext}`

    setUploadingField(field)
    try {
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        })
      if (uploadError) throw uploadError

      const { data: publicUrlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(path)

      const updated: ProfileData = {
        ...profile,
        [field]: publicUrlData.publicUrl,
      }
      setProfile(updated)
      await persistProfile(
        updated,
        field === 'avatar_url' ? 'Аватар загружен и сохранён' : 'Обложка загружена и сохранена'
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки файла')
    } finally {
      setUploadingField(null)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!session?.user) return
    setSaving(true)
    setError('')

    try {
      await persistProfile(profile, 'Профиль обновлён')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения')
    } finally {
      setSaving(false)
    }
  }

  const handleSignOut = async () => {
    setSaving(true)
    await supabase.auth.signOut()
    setSaving(false)
    onToast('Вы вышли из аккаунта')
    onBack()
  }

  if (!session) {
    return (
      <main className="container" style={{ paddingTop: 120, paddingBottom: 80 }}>
        <div
          style={{
            maxWidth: 520,
            margin: '0 auto',
            padding: 32,
            borderRadius: 20,
            background: 'rgba(18, 20, 32, 0.9)',
            border: '1px solid rgba(255,255,255,0.1)',
            textAlign: 'center',
          }}
        >
          <User size={40} style={{ margin: '0 auto 12px', color: '#8b5cf6' }} />
          <h1 style={{ fontSize: 24, marginBottom: 8 }}>Профиль игрока</h1>
          <p style={{ color: '#9ca3af', marginBottom: 24 }}>
            Войди в аккаунт или зарегистрируйся, чтобы настроить карточку игрока и следить за сессиями.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
              Войти / Регистрация
            </button>
            <button
              type="button"
              onClick={onBack}
              style={{
                padding: '10px 18px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.08)',
                color: '#f4f6fb',
                border: '1px solid rgba(255,255,255,0.16)',
                cursor: 'pointer',
              }}
            >
              На главную
            </button>
          </div>
        </div>
      </main>
    )
  }

  const displayName =
    profile.username.trim() || session.user.email?.split('@')[0] || 'Игрок CyberФокус'
  const isBusy = saving || uploadingField !== null
  const myBookings = bookings.filter((b) => b.userId === session.user.id)

  return (
    <main className="container" style={{ paddingTop: 110, paddingBottom: 80 }}>
      <div style={{ maxWidth: 780, margin: '0 auto' }}>
        <button
          type="button"
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 18,
            padding: '8px 14px',
            borderRadius: 10,
            background: 'rgba(255,255,255,0.06)',
            color: '#e5e7eb',
            border: '1px solid rgba(255,255,255,0.12)',
            cursor: 'pointer',
          }}
        >
          <ArrowLeft size={16} /> Назад на главную
        </button>

        <section
          style={{
            borderRadius: 22,
            overflow: 'hidden',
            background: 'rgba(17, 19, 31, 0.92)',
            border: '1px solid rgba(255,255,255,0.1)',
            marginBottom: 24,
          }}
        >
          <div
            style={{
              height: 190,
              background: profile.cover_url
                ? `url(${profile.cover_url}) center/cover no-repeat`
                : 'linear-gradient(135deg, #311068 0%, #1e1b4b 55%, #0f172a 100%)',
              position: 'relative',
            }}
          />

          <div style={{ padding: '0 24px 24px', position: 'relative' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 16,
                marginTop: -46,
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  width: 92,
                  height: 92,
                  borderRadius: 22,
                  border: '4px solid #11131f',
                  background: '#1f2337',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 32,
                  fontWeight: 700,
                  color: '#a78bfa',
                }}
              >
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={displayName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  displayName.slice(0, 1).toUpperCase()
                )}
              </div>

              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 999,
                  background: 'rgba(139, 92, 246, 0.16)',
                  color: '#c4b5fd',
                  border: '1px solid rgba(139, 92, 246, 0.35)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <Shield size={14} /> Резидент клуба
              </span>
            </div>

            <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>{displayName}</h1>
            <p style={{ color: '#9ca3af', fontSize: 14, marginBottom: 12 }}>
              {session.user.email}
            </p>
            <p style={{ color: '#d1d5db', lineHeight: 1.55 }}>
              {profile.bio.trim() ||
                'Описание пока не заполнено — расскажи о любимых играх и роли в команде ниже.'}
            </p>
          </div>
        </section>

        <section
          style={{
            borderRadius: 22,
            padding: 24,
            background: 'rgba(17, 19, 31, 0.92)',
            border: '1px solid rgba(255,255,255,0.1)',
            marginBottom: 24,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <h2 style={{ fontSize: 19, fontWeight: 700 }}>Мои бронирования ({myBookings.length})</h2>
            <button type="button" className="btn btn-primary" onClick={onOpenBooking}>
              Новое бронирование
            </button>
          </div>

          {myBookings.length === 0 ? (
            <p style={{ color: '#9ca3af' }}>Пока нет активных броней, оформленных под этим аккаунтом.</p>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {myBookings.map((item) => {
                const roomTitle = rooms.find((r) => r.id === item.roomId)?.name || item.roomId
                return (
                  <div
                    key={item.id}
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 12,
                    }}
                  >
                    <div>
                      <strong style={{ display: 'block', marginBottom: 4 }}>
                        {roomTitle} — {item.target}
                      </strong>
                      <span style={{ color: '#9ca3af', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 12 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <CalendarDays size={14} /> {item.date}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Clock3 size={14} /> {item.time} ({item.hours} ч.)
                        </span>
                      </span>
                    </div>
                    <span style={{ fontSize: 12, color: '#a78bfa', fontWeight: 600 }}>
                      Оформлено: {item.created}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section
          style={{
            borderRadius: 22,
            padding: 24,
            background: 'rgba(17, 19, 31, 0.92)',
            border: '1px solid rgba(255,255,255,0.1)',
          }}
        >
          <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 16 }}>
            Настройки профиля
          </h2>

          {loading ? (
            <p style={{ color: '#9ca3af' }}>Загрузка данных профиля...</p>
          ) : (
            <form onSubmit={handleSave} style={{ display: 'grid', gap: 16 }}>
              <label className="field-label">
                Никнейм
                <input
                  type="text"
                  value={profile.username}
                  onChange={(e) => setProfile((p) => ({ ...p, username: e.target.value }))}
                  placeholder="Например, CyberDanil"
                />
              </label>

              <label className="field-label">
                О себе
                <input
                  type="text"
                  value={profile.bio}
                  onChange={(e) => setProfile((p) => ({ ...p, bio: e.target.value }))}
                  placeholder="Любимые игры, роль, девайсы"
                />
              </label>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 14,
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 16,
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px dashed rgba(255,255,255,0.22)',
                    cursor: isBusy ? 'not-allowed' : 'pointer',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <Upload size={16} />
                    {uploadingField === 'avatar_url' ? 'Загрузка аватара...' : 'Загрузить аватар'}
                  </span>
                  <span style={{ fontSize: 12, color: '#9ca3af' }}>
                    JPG, PNG, WEBP до {MAX_FILE_MB} МБ
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isBusy}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const chosen = e.target.files?.[0]
                      e.currentTarget.value = ''
                      void handleFileUpload('avatar_url', chosen)
                    }}
                  />
                </label>

                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    padding: 16,
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px dashed rgba(255,255,255,0.22)',
                    cursor: isBusy ? 'not-allowed' : 'pointer',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <ImagePlus size={16} />
                    {uploadingField === 'cover_url' ? 'Загрузка обложки...' : 'Загрузить обложку'}
                  </span>
                  <span style={{ fontSize: 12, color: '#9ca3af' }}>
                    JPG, PNG, WEBP до {MAX_FILE_MB} МБ
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isBusy}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const chosen = e.target.files?.[0]
                      e.currentTarget.value = ''
                      void handleFileUpload('cover_url', chosen)
                    }}
                  />
                </label>
              </div>

              {error && <p className="form-error">{error}</p>}

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isBusy}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  <Save size={16} /> {saving ? 'Сохранение...' : 'Сохранить изменения'}
                </button>

                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isBusy}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '12px 18px',
                    borderRadius: 12,
                    background: 'rgba(239, 68, 68, 0.14)',
                    color: '#fca5a5',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <LogOut size={16} /> Выйти из аккаунта
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </main>
  )
}

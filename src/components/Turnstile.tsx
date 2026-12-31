import { useEffect, useRef, useState } from 'react'

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      theme: 'dark'
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    }
  ) => string
  remove: (id: string) => void
}

interface TurnstileProps {
  onToken: (token: string) => void
}

export function Turnstile({ onToken }: TurnstileProps) {
  const container = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let widgetId: string | undefined
    let api: TurnstileApi | undefined
    let checks = 0

    onToken('')
    setFailed(false)

    // Load Cloudflare only when authentication is opened.
    const scriptId = 'cloudflare-turnstile-script'

    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script')
      script.id = scriptId
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true

      script.onerror = () => {
        script.remove()
      }

      document.head.appendChild(script)
    }

    const timer = window.setInterval(() => {
      if (!active) return

      api = (window as Window & {
        turnstile?: TurnstileApi
      }).turnstile

      if (!api || !container.current) {
        if (++checks >= 100) {
          window.clearInterval(timer)
          setFailed(true)
        }
        return
      }

      window.clearInterval(timer)

      try {
        widgetId = api.render(container.current, {
          sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
          theme: 'dark',
          callback: (token) => {
            if (active) {
              setFailed(false)
              onToken(token)
            }
          },
          'expired-callback': () => {
            if (active) onToken('')
          },
          'error-callback': () => {
            if (active) {
              onToken('')
              setFailed(true)
            }
          },
        })
      } catch {
        onToken('')
        setFailed(true)
      }
    }, 100)

    return () => {
      active = false
      window.clearInterval(timer)

      if (api && widgetId !== undefined) {
        api.remove(widgetId)
      }
    }
  }, [onToken, attempt])

  return (
    <div>
      <div ref={container} />

      {failed && (
        <div role="alert">
          <p className="form-error">
            Не удалось выполнить проверку безопасности.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Повторить проверку
          </button>
        </div>
      )}
    </div>
  )
}

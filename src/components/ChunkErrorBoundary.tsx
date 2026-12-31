
import { Component, type ReactNode, type ErrorInfo } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

// Защита интерфейса от ошибок загрузки компонентов
export class ChunkErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
  }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Ошибка загрузки модуля:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            padding: 40,
            textAlign: 'center',
            color: '#f4f5ff',
            background: '#11121d',
            borderRadius: 16,
            margin: 20,
          }}
        >
          <h2>Не удалось загрузить раздел</h2>

          <p style={{ color: '#a6a8b7' }}>
            Возможно, соединение с интернетом прервалось.
            Попробуйте обновить страницу.
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '12px 24px',
              border: 0,
              borderRadius: 10,
              color: '#fff',
              background: 'linear-gradient(135deg, #9333ea, #5265ed)',
              cursor: 'pointer',
              fontWeight: 700,
            }}
          >
            Перезагрузить страницу
          </button>
        </div>
      )
    }

    return this.props.children
  }
}

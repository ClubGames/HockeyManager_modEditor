import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Button } from './ui';

interface Props {
  children: ReactNode;
  /** Reset boundary when this value changes (e.g. current page). */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Редактор перехватил ошибку:', error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="panel" style={{ maxWidth: 620, margin: '40px auto' }}>
          <div className="panel-body" style={{ display: 'grid', gap: 12, justifyItems: 'center', textAlign: 'center' }}>
            <span className="empty-icon" style={{ color: 'var(--danger)' }}>
              <Icon name="alert" size={24} />
            </span>
            <h2 style={{ fontSize: 18 }}>Не удалось отобразить раздел</h2>
            <p className="help-text" style={{ maxWidth: 440 }}>
              Данные мода оказались неожиданного формата, либо произошла ошибка интерфейса. Ваши сохранённые
              файлы не пострадали — можно открыть другой раздел, обновить страницу или проверить файлы.
            </p>
            <code className="mono" style={{ color: 'var(--danger)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
              {this.state.error.message}
            </code>
            <div className="inline-actions">
              <Button variant="secondary" icon="folder" onClick={() => { window.location.hash = window.location.hash.replace(/\/(overview|teams|players|schedule|uniforms|finances|files|checks).*$/, '/files'); }}>
                Открыть файлы
              </Button>
              <Button variant="primary" icon="refresh" onClick={() => window.location.reload()}>
                Обновить страницу
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

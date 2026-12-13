import { AlertTriangle } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { exportDiagnostics } from './diagnostics';
import styles from './system.module.css';

export type ErrorArea = 'sidebar' | 'page' | 'palette' | 'data' | 'database';

function Fallback({ area, error, stack, onRetry }: { area: ErrorArea; error: Error; stack: string | null; onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className={styles['fallback']}>
      <AlertTriangle size={28} aria-hidden="true" />
      <h2 className={styles['title']}>{t('err.title', { area: t(`err.area.${area}` as MessageKey) })}</h2>
      <p className={styles['body']}>{t('err.body')}</p>
      <div className={styles['actions']}>
        <Button variant="primary" onClick={onRetry}>
          {t('err.retry')}
        </Button>
        <Button onClick={() => void exportDiagnostics(area, error, stack)}>{t('err.diagnostics')}</Button>
      </div>
      <p className={styles['hint']}>{t('err.diagnosticsHint')}</p>
    </div>
  );
}

interface Props {
  area: ErrorArea;
  /** When this value changes (e.g. the open page id) the boundary tries to render its children again. */
  resetKey?: string;
  children: ReactNode;
}
interface State {
  error: Error | null;
  stack: string | null;
}

/** One boundary per feature (docs/ARCHITECTURE.md, "Resilience"): a crash in one area never blanks the app. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, stack: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  override componentDidCatch(_error: Error, info: ErrorInfo): void {
    this.setState({ stack: info.componentStack ?? null });
  }

  override componentDidUpdate(previous: Props): void {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null, stack: null });
  }

  override render(): ReactNode {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    return <Fallback area={this.props.area} error={error} stack={stack} onRetry={() => this.setState({ error: null, stack: null })} />;
  }
}

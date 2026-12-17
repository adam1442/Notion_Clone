import { Component, type ErrorInfo, type ReactNode } from 'react';
import { appLog, createLogger } from '@/core/log';
import { writeClipboard } from './clipboard';

const log = createLogger('boundary');

interface Props { label: string; children: ReactNode; onReset?(): void; compact?: boolean }
interface State { error: Error | null; stack: string }

/** Friendly recovery UI around islands, tool windows and dialogs: Reload this panel / Copy details. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, stack: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({ stack: info.componentStack ?? '' });
    log.error(`${this.props.label} crashed: ${error.message}`, info.componentStack ?? '');
  }

  private details(): string {
    const e = this.state.error;
    const recent = appLog.lines().slice(-20).map((l) => `${new Date(l.t).toISOString()} ${l.level} [${l.scope}] ${l.text}`).join('\n');
    return `${this.props.label}\n${e?.name}: ${e?.message}\n${e?.stack ?? ''}\n${this.state.stack}\n--- recent log ---\n${recent}`;
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="err-boundary" role="alert" data-compact={this.props.compact || undefined}>
        <div className="err-title">Something went wrong</div>
        <div className="err-sub">{this.props.label} stopped working: {this.state.error.message}</div>
        <div className="err-actions">
          <button className="btn btn-primary" onClick={() => { this.setState({ error: null, stack: '' }); this.props.onReset?.(); }}>Reload this panel</button>
          <button className="btn" onClick={() => void writeClipboard(this.details())}>Copy details</button>
        </div>
      </div>
    );
  }
}

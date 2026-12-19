import { StatusText } from '@/shell/StatusBar';
import { useLayout } from '@/state/layout.store';
import { useBindingErrors } from './store';

/** Live count of binding errors in the active run/debug session; hidden when there are none. */
export function BindingErrorsWidget() {
  const n = useBindingErrors((s) => s.liveCount);
  if (n <= 0) return null;
  return (
    <StatusText tooltip="WPF binding errors in this session — click to open the Binding Errors window" onClick={() => useLayout.getState().showToolWindow('bindingErrors')}>
      ⚠ {n} binding {n === 1 ? 'error' : 'errors'}
    </StatusText>
  );
}

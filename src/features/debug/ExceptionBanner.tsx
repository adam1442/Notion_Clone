import { copyExceptionDetails } from './exporters';
import { useDebug } from './state';

export function ExceptionBanner() {
  const e = useDebug((s) => s.exception); if (!e) return null;
  return (
    <div className="debug-exception" role="alert">
      <div><b>{e.typeName ?? e.exceptionId}</b>{e.breakMode ? <span className="debug-dim"> · {e.breakMode}</span> : null}</div>
      {(e.message ?? e.description) && <div dir="auto" className="debug-exc-msg">{e.message ?? e.description}</div>}
      {e.inner && <div className="debug-dim" dir="auto">Inner: {e.inner}</div>}
      <button onClick={() => void copyExceptionDetails()}>Copy exception details</button>
    </div>
  );
}

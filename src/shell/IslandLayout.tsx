import { useLayout, DEFAULT_SIZES } from '@/state/layout.store';
import { Splitter } from '@/ui/Splitter';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { EditorIslandSlot } from './EditorIslandSlot';
import { ToolStripe } from './ToolStripe';
import { ToolWindowHost } from './ToolWindowHost';

/** Stripes + islands. Bottom tool windows span the full island width (Rider default). */
export function IslandLayout() {
  const sizes = useLayout((s) => s.sizes);
  const active = useLayout((s) => s.active);
  const setSize = useLayout((s) => s.setSize);

  return (
    <div className="main-row">
      <ToolStripe side="left" />
      <div className="islands">
        <div className="islands-top">
          {active.left && (
            <>
              <div className="island-slot" style={{ width: sizes.left, maxWidth: '60%' }}>
                <ToolWindowHost anchor="left" />
              </div>
              <Splitter orientation="vertical" value={sizes.left} min={160} max={720} defaultValue={DEFAULT_SIZES.left} onChange={(v) => setSize('left', v)} ariaLabel="Resize left tool window" />
            </>
          )}
          <div className="island-slot island-grow">
            <ErrorBoundary label="Editor">
              <EditorIslandSlot />
            </ErrorBoundary>
          </div>
          {active.right && (
            <>
              <Splitter orientation="vertical" invert value={sizes.right} min={160} max={720} defaultValue={DEFAULT_SIZES.right} onChange={(v) => setSize('right', v)} ariaLabel="Resize right tool window" />
              <div className="island-slot" style={{ width: sizes.right, maxWidth: '60%' }}>
                <ToolWindowHost anchor="right" />
              </div>
            </>
          )}
        </div>
        {active.bottom && (
          <>
            <Splitter orientation="horizontal" invert value={sizes.bottom} min={100} max={640} defaultValue={DEFAULT_SIZES.bottom} onChange={(v) => setSize('bottom', v)} ariaLabel="Resize bottom tool window" />
            <div className="island-slot" style={{ height: sizes.bottom, maxHeight: '70%' }}>
              <ToolWindowHost anchor="bottom" />
            </div>
          </>
        )}
      </div>
      <ToolStripe side="right" />
    </div>
  );
}

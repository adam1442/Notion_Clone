/**
 * Command-pattern undo/redo stack. Pure and generic: a command is just a labelled pair of
 * closures, so the database layer decides what "undo" means (re-apply the recorded "before"
 * snapshot) while this module owns only ordering, the redo branch and the size cap.
 *
 * Why snapshots instead of hand-written inverse operations: every database mutation (cell edit,
 * schema change, type conversion, paste, bulk delete) is expressed as a `Change` of whole records;
 * its inverse is mechanically the previous versions of those same records, which cannot drift out
 * of sync with the forward operation.
 */
export interface Command {
  label: string;
  undo: () => void;
  redo: () => void;
}

export interface History {
  /** Records an already-applied command and clears the redo branch. */
  push: (command: Command) => void;
  undo: () => Command | null;
  redo: () => Command | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  clear: () => void;
  /** Monotonic counter: changes whenever the stacks change (for useSyncExternalStore). */
  readonly version: number;
  subscribe: (listener: () => void) => () => void;
}

export function createHistory(limit = 200): History {
  const undoStack: Command[] = [];
  const redoStack: Command[] = [];
  const listeners = new Set<() => void>();
  let version = 0;
  const changed = (): void => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };

  return {
    push(command) {
      undoStack.push(command);
      if (undoStack.length > limit) undoStack.shift();
      redoStack.length = 0;
      changed();
    },
    undo() {
      const command = undoStack.pop();
      if (!command) return null;
      redoStack.push(command);
      command.undo();
      changed();
      return command;
    },
    redo() {
      const command = redoStack.pop();
      if (!command) return null;
      undoStack.push(command);
      command.redo();
      changed();
      return command;
    },
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
    get undoLabel() {
      return undoStack[undoStack.length - 1]?.label ?? null;
    },
    get redoLabel() {
      return redoStack[redoStack.length - 1]?.label ?? null;
    },
    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
      changed();
    },
    get version() {
      return version;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

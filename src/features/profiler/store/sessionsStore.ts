import { create } from 'zustand';
import type { ProfilerHostClient } from '../host/client';
import type { Session } from '../host/protocol';
import { describeError, type FriendlyError } from '../model/errors';
import type { Paths } from '../session/recorder';

export interface SessionsStore {
  list: Session[];
  total: number;
  loading: boolean;
  error: FriendlyError | null;
  /** The session shown by the views. */
  selected: Session | null;
  select(s: Session | null): void;
}

export const useSessions = create<SessionsStore>((set) => ({
  list: [], total: 0, loading: false, error: null, selected: null,
  select: (selected) => set({ selected }),
}));

type Client = Pick<ProfilerHostClient, 'request'>;
const PAGE = 100;

/** List / delete through the host. Newest first. */
export const sessionsApi = {
  async refresh(client: Client, paths: () => Promise<Paths>): Promise<void> {
    useSessions.setState({ loading: true, error: null });
    try {
      const p = await paths();
      const r = await client.request('session.list', { ...p, offset: 0, limit: PAGE });
      const list = r.sessions.slice().sort((a, b) => b.createdUtc.localeCompare(a.createdUtc));
      useSessions.setState((s) => ({ list, total: r.total, selected: s.selected ? list.find((x) => x.sessionId === s.selected!.sessionId) ?? s.selected : s.selected }));
    } catch (e) {
      useSessions.setState({ error: describeError(e) });
    } finally {
      useSessions.setState({ loading: false });
    }
  },

  async remove(client: Client, paths: () => Promise<Paths>, sessionId: string): Promise<void> {
    try {
      const p = await paths();
      await client.request('session.delete', { sessionId, sessionsDir: p.sessionsDir, workspaceKey: p.workspaceKey });
      useSessions.setState((s) => ({ list: s.list.filter((x) => x.sessionId !== sessionId), total: Math.max(0, s.total - 1), selected: s.selected?.sessionId === sessionId ? null : s.selected }));
    } catch (e) {
      useSessions.setState({ error: describeError(e) });
    }
  },
};

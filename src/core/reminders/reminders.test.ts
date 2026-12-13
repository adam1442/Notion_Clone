import { describe, expect, it } from 'vitest';
import { appendCapture, parseInline } from '../capture/capture';
import { dueAt, parseDateInput, reminderFireAt, resolveKeyword, toLatinDigits } from '../dates/mention';
import { nestHeadings } from '../editor/toc';
import { countWords, goalProgress } from '../editor/wordCount';
import type { DatabaseMeta } from '../model/database';
import type { Page } from '../model/types';
import { bucketOf, collectAgenda, groupAgenda, setTaskChecked } from '../tasks/agenda';
import { collectReminders } from './collect';
import { createReminderScheduler, dueReminders, nextWait } from './scheduler';
import type { NotificationPayload, Reminder } from './types';

const NOW = new Date(2025, 2, 10, 12, 0, 0); // local 2025-03-10 12:00
const page = (over: Partial<Page>): Page => ({
  id: 'p',
  parentId: null,
  kind: 'page',
  title: 'Page',
  icon: null,
  cover: null,
  order: 'a',
  content: null,
  props: {},
  isFavorite: false,
  archivedAt: null,
  createdAt: 0,
  updatedAt: 0,
  ...over,
});
const mention = (id: string, date: string, remind: number | null, time = '') => ({
  type: 'dateMention',
  attrs: { id, date, time, remind },
});
const taskDoc = (checked: boolean, ...inline: unknown[]) => ({
  type: 'doc',
  content: [
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Pay rent ' }, ...inline] }],
        },
      ],
    },
  ],
});

describe('date parsing', () => {
  it('resolves keywords in both languages and relative offsets', () => {
    expect(resolveKeyword('today', NOW)).toBe('2025-03-10');
    expect(parseDateInput('tomorrow', NOW)).toBe('2025-03-11');
    expect(parseDateInput('فردا', NOW)).toBe('2025-03-11');
    expect(parseDateInput('+2w', NOW)).toBe('2025-03-24');
    expect(parseDateInput('-1d', NOW)).toBe('2025-03-09');
  });

  it('parses ISO, Jalali (with Persian digits) and rejects nonsense', () => {
    expect(parseDateInput('2025-02-30', NOW)).toBeNull();
    expect(parseDateInput('۱۴۰۴/۰۱/۰۱', NOW)).toBe('2025-03-21');
    expect(parseDateInput('soon', NOW)).toBeNull();
    expect(toLatinDigits('۱۲٣')).toBe('123');
  });

  it('computes fire times with an offset and a 09:00 default', () => {
    expect(dueAt('2025-03-10', '')).toBe(new Date(2025, 2, 10, 9, 0).getTime());
    expect(reminderFireAt('2025-03-10', '14:30', 15)).toBe(new Date(2025, 2, 10, 14, 15).getTime());
  });
});

describe('reminder collection', () => {
  it('collects mentions with a reminder, skipping done tasks, archived pages and silent mentions', () => {
    const pages = {
      a: page({ id: 'a', content: taskDoc(false, mention('m1', '2025-03-10', 0, '10:00')) }),
      b: page({ id: 'b', content: taskDoc(true, mention('m2', '2025-03-10', 0)) }),
      c: page({ id: 'c', content: taskDoc(false, mention('m3', '2025-03-10', null)) }),
      d: page({ id: 'd', archivedAt: 1, content: taskDoc(false, mention('m4', '2025-03-10', 0)) }),
    };
    const out = collectReminders(pages, {});
    expect(out.map((r) => r.id)).toEqual(['m:a:m1']);
    expect(out[0]?.title).toBe('Pay rent');
  });

  it('collects date-property reminders for open rows only', () => {
    const meta = {
      pageId: 'db',
      properties: [
        { id: 'd', name: 'Due', type: 'date', reminderMinutes: 30 },
        {
          id: 's',
          name: 'Status',
          type: 'status',
          options: [
            { id: 'todo', name: 'To do', color: 'gray' },
            { id: 'done', name: 'Done', color: 'green' },
          ],
        },
      ],
      views: [],
    } as unknown as DatabaseMeta;
    const pages = {
      db: page({ id: 'db', kind: 'database' }),
      r1: page({ id: 'r1', parentId: 'db', title: 'Open', props: { d: '2025-03-10T10:00', s: 'todo' } }),
      r2: page({ id: 'r2', parentId: 'db', title: 'Closed', props: { d: '2025-03-10', s: 'done' } }),
    };
    const out = collectReminders(pages, { db: meta });
    expect(out).toHaveLength(1);
    expect(out[0]?.fireAt).toBe(new Date(2025, 2, 10, 9, 30).getTime());
  });
});

describe('scheduler', () => {
  const rem = (id: string, fireAt: number): Reminder => ({
    id,
    pageId: 'p',
    title: id,
    dueAt: fireAt,
    fireAt,
    source: 'mention',
  });

  it('computes due reminders and the next wait', () => {
    const list = [rem('a', 100), rem('b', 500), rem('c', 900)];
    expect(dueReminders(list, 600, new Set(['a'])).map((r) => r.id)).toEqual(['b']);
    expect(nextWait(list, 600, new Set())).toBe(300);
    expect(nextWait(list, 1000, new Set())).toBeNull();
  });

  it('fires once, persists fired ids and re-arms a reminder moved into the future', async () => {
    let clock = 1000;
    let list = [rem('a', 500)];
    let stored: string[] = [];
    const got: NotificationPayload[] = [];
    const scheduler = createReminderScheduler({
      list: () => list,
      sinks: [
        (p) => {
          got.push(p);
        },
        () => {
          throw new Error('sink failure must not break others');
        },
      ],
      loadFired: async () => stored,
      saveFired: async (ids) => {
        stored = ids;
      },
      now: () => clock,
      setTimer: () => 0,
      clearTimer: () => undefined,
    });
    await scheduler.refresh();
    await scheduler.refresh();
    expect(got).toHaveLength(1);
    expect(stored).toEqual(['a']);
    list = [rem('a', 5000)];
    await scheduler.refresh();
    expect(stored).toEqual([]);
    clock = 6000;
    await scheduler.refresh();
    expect(got).toHaveLength(2);
    expect(got[1]?.late).toBe(false);
    scheduler.stop();
  });
});

describe('agenda', () => {
  const today = '2025-03-10';
  it('buckets dates', () => {
    expect(bucketOf('2025-03-09', today)).toBe('overdue');
    expect(bucketOf(today, today)).toBe('today');
    expect(bucketOf('2025-03-17', today)).toBe('next7');
    expect(bucketOf('2025-03-18', today)).toBe('later');
  });

  it('collects open dated to-dos and groups them; checking off is guarded by text', () => {
    const content = taskDoc(false, mention('m', '2025-03-09', null));
    const pages = { a: page({ id: 'a', content }) };
    const items = collectAgenda(pages, {});
    expect(items).toHaveLength(1);
    const grouped = groupAgenda(items, today);
    expect(grouped.overdue).toHaveLength(1);
    const item = items[0];
    const done = item?.path ? setTaskChecked(content, item.path, item.title, true) : null;
    expect(JSON.stringify(done)).toContain('"checked":true');
    expect(item?.path && setTaskChecked(content, item.path, 'something else', true)).toBeNull();
    expect(collectAgenda({ a: page({ id: 'a', content: done }) }, {})).toEqual([]);
  });
});

describe('capture, toc, word count', () => {
  it('turns @keywords into date mentions and appends after dropping an empty paragraph', () => {
    const nodes = parseInline('call mom @tomorrow please', NOW);
    expect(nodes.map((n) => n.type)).toEqual(['text', 'dateMention', 'text']);
    expect(nodes[1]?.attrs?.['date']).toBe('2025-03-11');
    expect(parseInline('mail me @home', NOW)).toEqual([{ type: 'text', text: 'mail me @home' }]);
    const doc = appendCapture({ type: 'doc', content: [{ type: 'paragraph' }] }, 'buy milk', 'todo', NOW);
    expect(doc.content?.[0]?.type).toBe('taskList');
    expect(doc.content?.at(-1)?.type).toBe('paragraph');
    expect(doc.content).toHaveLength(2);
  });

  it('nests headings by level, tolerating skipped levels', () => {
    const toc = nestHeadings([
      { level: 1, text: 'A', pos: 0 },
      { level: 3, text: 'A.1.1', pos: 1 },
      { level: 2, text: 'A.2', pos: 2 },
      { level: 1, text: 'B', pos: 3 },
    ]);
    expect(toc.map((e) => e.text)).toEqual(['A', 'B']);
    expect(toc[0]?.children.map((e) => e.text)).toEqual(['A.1.1', 'A.2']);
  });

  it('counts Persian words with ZWNJ as one word', () => {
    expect(countWords('او می‌روم به مدرسه')).toBe(4);
    expect(countWords("It's a well-known fact, 42!")).toBe(5);
    expect(goalProgress(50, 100)).toBe(0.5);
    expect(goalProgress(500, 100)).toBe(1);
    expect(goalProgress(5, 0)).toBe(0);
  });
});

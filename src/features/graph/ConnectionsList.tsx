import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { connectionsOf, degreeMap, neighbourhood, type Graph, type GraphNode } from '@/core/graph/graph';
import type { ID } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import styles from './graph.module.css';

const MAX_ITEMS = 200;

export interface ConnectionsListProps {
  graph: Graph;
  centerId: ID | null;
  onOpen: (id: ID) => void;
}

/**
 * The accessible equivalent of the canvas: every node with its connections, as nested lists of real
 * buttons (Tab/Enter/Space only; disclosure buttons use aria-expanded). Order: the centre page first,
 * then nearest neighbours, then by number of connections.
 */
export function ConnectionsList({ graph, centerId, onOpen }: ConnectionsListProps) {
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<ID>>(() => new Set(centerId ? [centerId] : []));
  const ordered = useMemo(() => {
    const dist = centerId ? neighbourhood(graph, centerId, 99) : new Map<ID, number>();
    const degree = degreeMap(graph);
    return [...graph.nodes].sort(
      (a, b) =>
        (dist.get(a.id) ?? 1e9) - (dist.get(b.id) ?? 1e9) ||
        (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) ||
        a.title.localeCompare(b.title),
    );
  }, [graph, centerId]);

  const toggle = (id: ID): void =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const label = (node: GraphNode): string => (node.title.trim() === '' ? t('rel.untitled') : node.title);
  const group = (heading: string, nodes: GraphNode[]) =>
    nodes.length === 0 ? null : (
      <li>
        <span className={styles['groupHeading']}>{heading}</span>
        <ul className={styles['sub']}>
          {nodes.map((n) => (
            <li key={n.id}>
              <button type="button" className={styles['linkButton']} dir="auto" aria-label={t('graph.list.open', { title: label(n) })} onClick={() => onOpen(n.id)}>
                {label(n)}
              </button>
            </li>
          ))}
        </ul>
      </li>
    );

  if (ordered.length === 0) return <p className={styles['empty']}>{t('graph.empty')}</p>;
  return (
    <ul className={styles['list']} aria-label={t('graph.list.label')}>
      {ordered.slice(0, MAX_ITEMS).map((node) => {
        const expanded = open.has(node.id);
        const conn = connectionsOf(graph, node.id);
        const total = conn.links.length + conn.backlinks.length + conn.relations.length;
        return (
          <li key={node.id} className={styles['item']}>
            <div className={styles['itemRow']}>
              <button
                type="button"
                className={styles['disclose']}
                aria-expanded={expanded}
                aria-label={`${label(node)}: ${t('graph.list.counts', { links: conn.links.length + conn.backlinks.length, relations: conn.relations.length })}`}
                onClick={() => toggle(node.id)}
              >
                <ChevronRight size={14} aria-hidden="true" className={`${styles['chev']} flip-rtl`} data-open={expanded || undefined} />
              </button>
              <button type="button" className={styles['linkButton']} dir="auto" data-center={node.id === centerId || undefined} onClick={() => onOpen(node.id)}>
                {label(node)}
              </button>
              <span className={styles['badge']} aria-hidden="true">
                {total}
              </span>
            </div>
            {expanded ? (
              <ul className={styles['sub']}>
                {total === 0 ? <li className={styles['empty']}>{t('graph.list.none')}</li> : null}
                {group(t('graph.list.links'), conn.links)}
                {group(t('graph.list.backlinks'), conn.backlinks)}
                {group(t('graph.list.relations'), conn.relations)}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

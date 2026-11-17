import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { buildTopicTree, flattenTopicTree, type TopicDto, type TopicNode } from '@imat/shared';
import { api } from '@imat/ui';

export function useTopics() {
  return useQuery({ queryKey: ['topics'], queryFn: () => api<TopicDto[]>('/admin/topics') });
}

/** The tree (forest) and its depth-first flattening; archived topics are optional. */
export function useTopicTree(opts: { includeArchived?: boolean; keep?: string | null } = {}) {
  const q = useTopics();
  const { includeArchived = false, keep = null } = opts;
  const built = useMemo(() => {
    const all = q.data ?? [];
    // An archived topic that is already in use stays visible (with its ancestors) so it can be shown.
    const keepPath = keep ? (all.find((t) => t.id === keep)?.path ?? '') : '';
    const visible = all.filter(
      (t) => includeArchived || !t.archived || (keepPath && keepPath.split('/').includes(t.id)),
    );
    const roots = buildTopicTree(visible);
    return { roots, flat: flattenTopicTree(roots), byId: new Map(all.map((t) => [t.id, t])) };
  }, [q.data, includeArchived, keep]);
  return { ...built, isLoading: q.isLoading, isError: q.isError };
}

export const topicPathNames = (byId: Map<string, TopicDto>, id: string): string[] => {
  const t = byId.get(id);
  return t ? t.path.split('/').map((p) => byId.get(p)?.name ?? '?') : [];
};

const LAST_KEY = 'imat.lastTopic';
/** "Remember last topic" for the question editor (a per-browser convenience only). */
export function getLastTopic(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}
export function setLastTopic(id: string): void {
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    /* storage unavailable */
  }
}

export type { TopicNode };

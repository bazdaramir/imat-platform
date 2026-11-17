import { describe, expect, it } from 'vitest';
import { buildTopicTree, flattenTopicTree, subtreeIds, type TopicDto } from './topics';

const t = (id: string, parentId: string | null, name: string, sortOrder = 0): TopicDto => ({
  id,
  parentId,
  name,
  path: parentId ? `${parentId}/${id}` : id,
  sortOrder,
  color: null,
  archived: false,
  ownQuestions: 0,
  questionCount: 0,
});

describe('topic tree helpers', () => {
  const all = [
    t('b', null, 'Bio', 2),
    t('a', null, 'Algebra', 1),
    t('a1', 'a', 'Sets', 1),
    t('a0', 'a', 'Logic', 0),
  ];

  it('builds a forest ordered by sortOrder and sets depths', () => {
    const roots = buildTopicTree(all);
    expect(roots.map((r) => r.name)).toEqual(['Algebra', 'Bio']);
    expect(roots[0]!.children.map((c) => [c.name, c.depth])).toEqual([
      ['Logic', 1],
      ['Sets', 1],
    ]);
  });

  it('flattens parents before children', () => {
    expect(flattenTopicTree(buildTopicTree(all)).map((n) => n.id)).toEqual(['a', 'a0', 'a1', 'b']);
  });

  it('collects a subtree by path prefix (and not look-alike ids)', () => {
    expect(subtreeIds(all, 'a').sort()).toEqual(['a', 'a0', 'a1']);
    expect(subtreeIds(all, 'a1')).toEqual(['a1']);
    expect(subtreeIds(all, 'zzz')).toEqual([]);
  });
});

import { z } from 'zod';
import './zod-config';

/** Topic tree (CR-01 §4): unlimited depth, course → chapter → topic. */
export const MAX_TOPIC_DEPTH = 12;

export const topicNameSchema = z.string().trim().min(1, 'Name is required').max(120);
const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use a #RRGGBB colour')
  .nullable()
  .optional();

export const createTopicSchema = z.object({
  parentId: z.string().uuid().nullable().default(null),
  name: topicNameSchema,
  color: colorSchema,
});
export type CreateTopicInput = z.infer<typeof createTopicSchema>;

export const updateTopicSchema = z.object({
  name: topicNameSchema.optional(),
  color: colorSchema,
});
export type UpdateTopicInput = z.infer<typeof updateTopicSchema>;

/** Move under `parentId` (null = top level) at position `index` among its new siblings (default: last). */
export const moveTopicSchema = z.object({
  parentId: z.string().uuid().nullable(),
  index: z.number().int().min(0).max(100_000).optional(),
});
export type MoveTopicInput = z.infer<typeof moveTopicSchema>;

export interface TopicDto {
  id: string;
  parentId: string | null;
  name: string;
  /** Ids from the top-level topic down to this one, joined by "/". */
  path: string;
  sortOrder: number;
  color: string | null;
  archived: boolean;
  /** Questions attached directly to this topic. */
  ownQuestions: number;
  /** Questions in this topic and everything below it. */
  questionCount: number;
}

/** Compact reference used in lists and exam sections. */
export interface TopicRefDto {
  id: string;
  name: string;
  color: string | null;
  /** Names from the top-level topic down to this one. */
  breadcrumb: string[];
  /** Id of the top-level topic. */
  rootId: string;
}

export interface TopicNode extends TopicDto {
  children: TopicNode[];
  depth: number;
}

/** Flat list (any order) → forest, siblings by sortOrder then name. */
export function buildTopicTree(topics: TopicDto[]): TopicNode[] {
  const nodes = new Map<string, TopicNode>(
    topics.map((t) => [t.id, { ...t, children: [], depth: 0 }]),
  );
  const roots: TopicNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  const sort = (list: TopicNode[], depth: number) => {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'en'));
    for (const n of list) {
      n.depth = depth;
      sort(n.children, depth + 1);
    }
  };
  sort(roots, 0);
  return roots;
}

/** Depth-first flattening of a forest (parents before children). */
export function flattenTopicTree(nodes: TopicNode[]): TopicNode[] {
  return nodes.flatMap((n) => [n, ...flattenTopicTree(n.children)]);
}

/** Ids of a topic and all its descendants. */
export function subtreeIds(topics: TopicDto[], id: string): string[] {
  const root = topics.find((t) => t.id === id);
  if (!root) return [];
  return topics
    .filter((t) => t.path === root.path || t.path.startsWith(`${root.path}/`))
    .map((t) => t.id);
}

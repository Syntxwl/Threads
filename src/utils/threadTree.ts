import type { PostItem } from '../types';

export type ThreadSortMode = 'popular' | 'recent';

export interface ReplyBranch {
  reply: PostItem;
  descendants: Array<{ post: PostItem; depth: number }>;
  totalDescendants: number;
}

/**
 * Resolves the root post ID for a post or reply.
 */
export function resolveRootPostId(post: Pick<PostItem, 'id' | 'rootPostId' | 'parentPostId'>): string {
  return post.rootPostId || post.id;
}

/**
 * Returns the ancestor chain from the thread root down to the immediate parent
 * of `focusedPostId`. Guarded against missing parents and cyclic references.
 */
export function collectAncestorChain(posts: PostItem[], focusedPostId: string): PostItem[] {
  const byId = new Map<string, PostItem>();
  for (const post of posts) {
    if (post?.id) byId.set(post.id, post);
  }

  const focused = byId.get(focusedPostId);
  if (!focused || !focused.parentPostId) return [];

  const chain: PostItem[] = [];
  const visited = new Set<string>([focusedPostId]);
  let cursorId: string | undefined = focused.parentPostId;

  while (cursorId && !visited.has(cursorId) && chain.length < 12) {
    visited.add(cursorId);
    const parent = byId.get(cursorId);
    if (!parent) break;
    chain.unshift(parent);
    cursorId = parent.parentPostId;
  }

  return chain;
}

/**
 * Returns direct child replies for `parentPostId`, sorted cleanly.
 */
export function buildDirectReplies(
  posts: PostItem[],
  parentPostId: string,
  sortBy: ThreadSortMode = 'popular'
): PostItem[] {
  const direct = posts.filter((p) => p.parentPostId === parentPostId);
  if (sortBy === 'recent') {
    return [...direct].sort((a, b) => b.timestampMs - a.timestampMs);
  }
  return [...direct].sort((a, b) => {
    if (b.likesCount !== a.likesCount) return b.likesCount - a.likesCount;
    if (b.repliesCount !== a.repliesCount) return b.repliesCount - a.repliesCount;
    return a.timestampMs - b.timestampMs;
  });
}

/**
 * Builds flattened nested reply branches beneath a direct reply so mobile
 * threads preserve readable vertical continuity without runaway horizontal indent.
 */
export function buildReplyBranches(
  posts: PostItem[],
  focusedPostId: string,
  sortBy: ThreadSortMode = 'popular',
  maxDepth = 3
): ReplyBranch[] {
  const childrenByParent = new Map<string, PostItem[]>();
  for (const post of posts) {
    if (!post.parentPostId) continue;
    const list = childrenByParent.get(post.parentPostId) ?? [];
    list.push(post);
    childrenByParent.set(post.parentPostId, list);
  }

  // Sort nested replies chronologically so conversations read top-to-bottom.
  for (const [key, list] of childrenByParent.entries()) {
    childrenByParent.set(
      key,
      [...list].sort((a, b) => a.timestampMs - b.timestampMs)
    );
  }

  const directReplies = buildDirectReplies(posts, focusedPostId, sortBy);

  return directReplies.map((reply) => {
    const descendants: Array<{ post: PostItem; depth: number }> = [];
    const visited = new Set<string>([focusedPostId, reply.id]);

    const walk = (parentId: string, depth: number) => {
      const children = childrenByParent.get(parentId) ?? [];
      for (const child of children) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        descendants.push({ post: child, depth: Math.min(depth, maxDepth) });
        walk(child.id, depth + 1);
      }
    };

    walk(reply.id, 1);

    return {
      reply,
      descendants,
      totalDescendants: descendants.length,
    };
  });
}

/**
 * Determines whether navigate(-1) has an in-app entry to return to.
 */
export function canNavigateBackInApp(): boolean {
  if (typeof window === 'undefined') return false;
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' && idx > 0;
}

// Plan queues of the AI (c15 00496170 + c18 004af350).
import type { Empire, Galaxy, PlanBucket, PlanNode, Star } from "./model";

/** 004af350 (queue, node): append at the tail of the bucket keyed by node.target; a missing bucket is created and pushed at the head of the queue. */
export const appendToQueue = (queue: PlanBucket[], node: PlanNode): void => {
  let b = queue.find((x) => x.key === node.target);
  if (b === undefined) {
    b = { key: node.target, nodes: [] };
    queue.unshift(b);
  }
  b.nodes.push(node);
};

/** The byte table at 0x496240, indexed by kind 0..8: 0 -> DAT_00608bf4, 1 -> DAT_00608bf8, 2 (and every kind >= 9) -> DAT_00608bfc. */
const QUEUE_OF_KIND = [0, 2, 2, 2, 1, 1, 2, 2, 1];

/** 00496170 (empire = ECX, kind = EDX, sub = s_8, flag = EAX, target = s_c): fill a plan node (serial = DAT_005b4588++) and queue it:
 *  flag 3 -> queue 0 (DAT_00608bf0), else by kind -> queue 1 / 2 / 3. The native log line "race %d, adding %s (%d), in Q" is dropped. */
export const addPlan = (
  g: Galaxy,
  empire: Empire,
  kind: number,
  sub: number,
  flag: number,
  target: Star | null,
): PlanNode => {
  const node: PlanNode = {
    empire: empire & 0xff,
    kind: kind & 0xff,
    sub: sub & 0xff,
    target,
    flag: flag & 0xff,
    serial: g.serial,
  };
  g.serial = (g.serial + 1) | 0;
  const q = g.ai[empire].plans;
  if (node.flag === 3) {
    appendToQueue(q.q0, node);
  } else if (node.kind < 9) {
    appendToQueue([q.q1, q.q2, q.q3][QUEUE_OF_KIND[node.kind]], node);
  } else {
    appendToQueue(q.q3, node);
  }
  return node;
};

/** 00496100: reset the AI state at new game: serial 0 and, for each empire, the invasion list (DAT_005a2cd4), the four plan queues (004af2d0 frees their buckets), strength, due flag, cooldown. */
export const resetAiState = (g: Galaxy): void => {
  g.serial = 0;
  for (const a of g.ai) {
    a.invasions = [];
    a.plans = { q0: [], q1: [], q2: [], q3: [] };
    a.strength = 0;
    a.due = false;
    a.cooldown = 0;
  }
};

/** 004af410 (node, queue): find the bucket keyed by node.target and unlink the node from it (the bucket stays even when it empties). Native stops at the first bucket with that key: true when the node was in it. */
export const removeFromQueue = (queue: PlanBucket[], node: PlanNode): boolean => {
  const b = queue.find((x) => x.key === node.target);
  if (b === undefined) {
    return false;
  }
  const i = b.nodes.indexOf(node);
  if (i < 0) {
    return false;
  }
  b.nodes.splice(i, 1);
  return true;
};

/** 004af4f0 (node, the empire's four queues): remove a plan node from whichever queue holds it, trying them in the order of its kind
 *  (flag 3: q0 q1 q2 q3; kind 0: q1 q0 q2 q3; kinds 4, 5, 8: q2 q3 q0 q1; every other kind: q3 q2 q0 q1). Returns whether it was found (the native frees the node either way). */
export const removePlan = (g: Galaxy, empire: Empire, node: PlanNode): boolean => {
  const q = g.ai[empire].plans;
  let order;
  if (node.flag === 3) {
    order = [q.q0, q.q1, q.q2, q.q3];
  } else if (node.kind === 0) {
    order = [q.q1, q.q0, q.q2, q.q3];
  } else if (node.kind < 9 && QUEUE_OF_KIND[node.kind] === 1) {
    order = [q.q2, q.q3, q.q0, q.q1];
  } else {
    order = [q.q3, q.q2, q.q0, q.q1];
  }
  return order.some((queue) => removeFromQueue(queue, node));
};

/** 004af470 (serial, queue) over the four queues of the empire (004ae5b0 / 0042f850 try q0, q1, q2, q3 in turn): unlink the first plan node with this serial. Returns it, or null. */
export const takePlanBySerial = (g: Galaxy, empire: Empire, serial: number): PlanNode | null => {
  const q = g.ai[empire].plans;
  for (const queue of [q.q0, q.q1, q.q2, q.q3]) {
    for (const bucket of queue) {
      const i = bucket.nodes.findIndex((n) => n.serial === serial);
      if (i >= 0) {
        return bucket.nodes.splice(i, 1)[0];
      }
    }
  }
  return null;
};

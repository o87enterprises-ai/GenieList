// The chat's messages and approval cards, and what of them is kept in this browser. Pure: storage is passed in.
// Attached files are never part of an item, so they are never written.
const KEEP = 50;
const key = (userId) => `genielist.agent.${userId}`;

// The ids of cards that were run, kept apart from the history: that can fail to write, drop old cards or be
// overwritten by another tab, and a card must still run only once.
const ranKey = (userId) => `${key(userId)}.ran`;
const RAN_KEEP = 200;
const list = (store, k) => {
  try {
    const v = JSON.parse(store.getItem(k) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

export const load = (userId, store) => {
  const ran = new Set(list(store, ranKey(userId)));
  return list(store, key(userId))
    .filter((i) => typeof i?.id === 'string' && typeof i.text === 'string')
    // interrupted: whether it ran is unknown, so it is not offered again
    .map((i) => (i.action && (i.action.state === 'running' || (i.action.state === 'waiting' && ran.has(i.id))) ? { ...i, action: { ...i.action, state: 'interrupted' } } : i));
};

// how much is known about a card: a tab never writes less over more
const KNOWN = { waiting: 0, interrupted: 1, cancelled: 2, done: 3, failed: 3, running: 4 };

export const save = (userId, store, items) => {
  const kept = new Map(load(userId, store).flatMap((i) => (i.action ? [[i.id, i.action]] : [])));
  // pictures are big and their download links die with the page, so neither is kept
  const merged = items.slice(-KEEP).map(({ image, download, ...i }) => {
    const other = kept.get(i.id);
    return i.action && other && KNOWN[other.state] > KNOWN[i.action.state] ? { ...i, action: other } : i;
  });
  try {
    store.setItem(key(userId), JSON.stringify(merged));
  } catch {
    // full or blocked: the chat still works, it is just not remembered
  }
};

export const move = (items, id, state) => items.map((i) => (i.id === id && i.action ? { ...i, action: { ...i.action, state } } : i));
const isWaiting = (items, id) => items.some((i) => i.id === id && i.action?.state === 'waiting');

/** waiting -> running; null otherwise, so a second press runs nothing. */
export const claim = (items, id) => (isWaiting(items, id) ? move(items, id, 'running') : null);

const ELSEWHERE = 'That card was already run or cancelled, perhaps in another tab.';
const NO_ROOM = "This browser's storage is full or blocked, so that can't be run safely. Free some space and try again.";

/** What became of a card somewhere else, if it is no longer open to this tab. */
const taken = (userId, store, id) => {
  const kept = load(userId, store).find((i) => i.id === id);
  const state = kept?.action && kept.action.state !== 'waiting' ? kept.action.state : list(store, ranKey(userId)).includes(id) ? 'interrupted' : undefined;
  return { kept, state };
};

/** claim, once: the id is written down before anything runs. `items` is what to show either way. */
export const approve = (userId, store, items, id) => {
  const { state } = taken(userId, store, id);
  if (state) return { run: false, items: move(items, id, state), why: ELSEWHERE };
  const claimed = claim(items, id);
  if (!claimed) return { run: false, items };
  try {
    store.setItem(ranKey(userId), JSON.stringify([...list(store, ranKey(userId)), id].slice(-RAN_KEEP)));
  } catch {
    // without the note, a reload would offer the card again
    return { run: false, items, why: NO_ROOM };
  }
  return { run: true, items: claimed };
};

/** cancel, unless another tab got there first */
export const dismiss = (userId, store, items, id) => {
  const { state } = taken(userId, store, id);
  if (!state || state === 'cancelled') return { items: isWaiting(items, id) ? move(items, id, 'cancelled') : items };
  return { items: move(items, id, state), why: ELSEWHERE };
};

/** The last messages for the model. Look-up results and anything a stranger wrote are marked private. */
export const turns = (items) => items.filter((i) => !i.private && !i.action).slice(-6).map(({ me, text }) => ({ me, text }));

/** Marks the card and adds what came of it. A failure is not "done". */
export const settle = (items, id, done, resultId) => {
  const card = items.find((i) => i.id === id);
  const hidden = card?.private || card?.action?.approval === 'read';
  const result = { id: resultId, me: false, text: done.text, href: done.href, hrefLabel: done.hrefLabel, image: done.image, download: done.download, private: hidden || undefined };
  return [...move(items, id, done.failed ? 'failed' : 'done'), result];
};

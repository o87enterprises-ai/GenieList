// Looks at an attached floor plan and photos so a draft tour comes out with named rooms and photos already in them.
// Whatever cannot be read is left for the person to sort in the editor; it never stops the tour being made.
const SMALL = 512; // enough to tell a kitchen from a bathroom and find a front door, and cheap on the free allowance
const PLAN = 1400; // the room sizes printed on a plan are unreadable much below this
const BATCH = 3; // Groq's vision model is asked for no more than it surely takes
const MAX_WAIT = 65; // seconds: a per-minute limit is worth waiting out, a daily one is not

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

export async function readHome(w, api, plan, photos, wait = sleep) {
  const shrink = async (file, size) => (await w.GLApp.toCanvas(file, size)).toDataURL('image/jpeg', 0.75);
  const ask = async (body) => {
    for (let tries = 0, failed = false; ; tries++) {
      let got;
      // one hiccup in a dozen requests should not leave the rest of the photos unsorted
      try { got = await api('tour', 'POST', body); } catch (e) { if (failed) throw e; failed = true; await wait(2); continue; }
      if (got.kind !== 'limit') return got;
      if (tries >= 2 || got.retryAfter > MAX_WAIT) throw new Error(got.text);
      await wait(got.retryAfter);
    }
  };
  const out = { rooms: [], labels: photos.map(() => ''), captions: photos.map(() => ''), doors: photos.map(() => null), why: '' };
  try {
    out.rooms = (await ask({ plan: await shrink(plan, PLAN) })).rooms || [];
    const names = out.rooms.map((r) => r.name);
    for (let i = 0; names.length && i < photos.length; i += BATCH) {
      const some = await Promise.all(photos.slice(i, i + BATCH).map((f) => shrink(f, SMALL)));
      const { labels = [], captions = [], doors = [] } = await ask({ photos: some, rooms: names });
      some.forEach((_, n) => { out.labels[i + n] = labels[n] || ''; out.captions[i + n] = captions[n] || ''; out.doors[i + n] = doors[n] || null; });
    }
  } catch (e) {
    out.why = e.message;
  }
  return out;
}

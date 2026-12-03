// One lesson's totals for one learner, worked out from its events (docs/architecture/06-sync.md, "The rules that make it
// correct"). A pure function, so the rules are tested on plain arrays.
//
// - Only events after the lesson's latest reset count: a reset wins over what came before it.
// - Right and wrong answers and "seen" are sums and sets, so phone-then-laptop and laptop-then-phone agree.
// - A run of right answers depends on order, so it is worked out again from the events in (occurred_at, id) order, by
//   shell.js's own rule (recordAnswer): a right answer adds one, a wrong one sets it to 0. Every count stops at 9999,
//   as on the device.
// - A baseline (a device's totals from before it was linked) is where an item starts; two of them (a second device
//   linked) merge by taking the larger of each number, which can under-count but never invents progress.
// ponytail: the whole lesson is worked out again for each batch; a lesson has hundreds of events, not millions.

const CAP = 9999;
const byTime = (a, b) => a.occurred_at - b.occurred_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function project(events) {
  const sorted = [...events].sort(byTime);
  const live = sorted.slice(sorted.findLastIndex((e) => e.kind === 'reset') + 1);
  const items = new Map();
  const item = (name) => {
    if (!items.has(name)) items.set(name, { seen: false, right: 0, wrong: 0, streak: 0, lastAt: 0 });
    return items.get(name);
  };

  for (const e of live.filter((event) => event.kind === 'baseline')) {
    const base = JSON.parse(e.data);
    const it = item(e.item);
    it.seen = true;
    it.right = Math.max(it.right, base.right);
    it.wrong = Math.max(it.wrong, base.wrong);
    it.streak = Math.max(it.streak, base.streak);
    it.lastAt = Math.max(it.lastAt, e.occurred_at);
  }

  let done = null; // no done or undone since the last reset
  let updatedAt = 0;
  for (const e of live) {
    updatedAt = Math.max(updatedAt, e.occurred_at);
    if (e.kind === 'done' || e.kind === 'undone') done = e.kind === 'done';
    if (e.kind !== 'answer' && e.kind !== 'seen') continue;
    const it = item(e.item);
    it.lastAt = Math.max(it.lastAt, e.occurred_at);
    if (e.kind === 'seen') it.seen = true;
    else if (e.correct) {
      it.right = Math.min(it.right + 1, CAP);
      it.streak = Math.min(it.streak + 1, CAP);
    } else {
      it.wrong = Math.min(it.wrong + 1, CAP);
      it.streak = 0;
    }
  }
  return { items, done, updatedAt };
}

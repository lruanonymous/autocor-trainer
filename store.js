// Progress lives in this browser at once, and in the artifact's private per-viewer database when that is available.
(function () {
  const KEY = 'autocor.v1', PARTS = ['items', 'lessons', 'labs', 'exams', 'days', 'meta'];
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const S = { state: Engine.merge(read(KEY) || Engine.blank(), Engine.blank()), sync: 'local', onChange() {}, read, write };
  let col = null, ready = false, timer = 0, busy = false; const sent = {}, dirty = new Set();
  const body = p => (p === 'meta' ? S.state.meta : { m: S.state[p] });

  function schedule() { clearTimeout(timer); timer = setTimeout(flush, 1500); }
  async function flush() {
    if (!col || !ready || busy) return; busy = true;
    try {
      for (const p of [...dirty]) {
        const text = JSON.stringify(body(p)); dirty.delete(p);
        if (sent[p] === text) continue;
        try { await col.doc(p).set(JSON.parse(text)); sent[p] = text; S.sync = 'saved'; }
        catch (e) { dirty.add(p); S.sync = e && e.code === 'unavailable' ? 'waiting' : 'local'; if (e && e.code === 'unavailable') setTimeout(schedule, 8000 + Math.random() * 4000); break; }
      }
    } finally { busy = false; if (dirty.size && S.sync === 'saved') schedule(); S.onChange('sync'); }
  }
  S.save = (...parts) => { write(KEY, S.state); for (const p of parts.length ? parts : PARTS) dirty.add(p); schedule(); };
  S.touchDay = (now, n = 1) => { const k = Engine.dayKey(now); S.state.days[k] = { n: (S.state.days[k]?.n || 0) + n, t: now }; };

  S.connect = async () => {
    if (!window.claude?.use) return;
    try {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
      const id = db && user ? await user.id() : null; if (!id) return;
      col = db.collection('data/users/' + id); S.sync = 'waiting'; S.onChange('sync');
      col.onSnapshot(snap => {
        const remote = Engine.blank();
        for (const d of snap.docs) if (PARTS.includes(d.id)) remote[d.id] = d.id === 'meta' ? { ...d.data() } : (d.data().m || {});
        const before = JSON.stringify(S.state); S.state = Engine.merge(S.state, remote);
        const changed = JSON.stringify(S.state) !== before; if (changed) write(KEY, S.state);
        if (!snap.metadata.fromCache) {
          ready = true; if (S.sync !== 'saved') S.sync = 'saved';
          for (const p of PARTS) { const mine = JSON.stringify(body(p)), theirs = JSON.stringify(p === 'meta' ? remote.meta : { m: remote[p] }); if (canon(mine) !== canon(theirs)) dirty.add(p); else sent[p] = mine; }
          if (dirty.size) schedule();
        }
        S.onChange(changed ? 'state' : 'sync');
      }, () => { S.sync = 'local'; col = null; S.onChange('sync'); });
    } catch { S.sync = 'local'; }
  };
  const canon = t => JSON.stringify(JSON.parse(t), (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.Store = S;
})();

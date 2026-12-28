// Study engine: memory model, mastery, readiness, daily plan, exams, sync merge. No DOM.
(function (root) {
  const DAY = 864e5;
  const HELD = ['A', 'B', 'C', 'D'];
  // Prerequisites first: APIs and data before the tools that use them.
  const PATH = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', '1.6a', '1.6b', '1.4', '2.7', '1.3', '1.1', '1.2', '1.5',
    '2.1', '2.3', '2.2', '2.5', '2.4', '2.6', '3.1', '3.2', '3.3', '3.4', '3.5', '3.6', '4.1', '4.2', '4.3', '4.4', '4.5'];
  const EXAMS = {
    A: { name: 'Exam A', n: 50, mins: 60 }, B: { name: 'Exam B', n: 50, mins: 60 },
    C: { name: 'Exam C', n: 50, mins: 60 }, D: { name: 'Exam D', n: 50, mins: 60 },
    full: { name: 'Full simulation', n: 100, mins: 120 }, sprint: { name: 'Sprint', n: 20, mins: 24 },
    diag: { name: 'Placement test', n: 24, mins: 30 },
  };
  const PASS = 0.8;

  const blank = () => ({ items: {}, lessons: {}, labs: {}, exams: {}, days: {}, meta: { t: 0, examDate: '', minutes: 45, resetAt: 0 } });

  function dayKey(ts) {
    const d = new Date(ts), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function examTs(state) {
    if (!state.meta.examDate) return 0;
    const [y, m, d] = state.meta.examDate.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  }

  // credit: 1 = knew it, 0.5 = guessed right, 0 = wrong
  function grade(prev, credit, now, exam) {
    const p = prev || { n: 0, s: 0, l: 0 };
    let s;
    if (credit === 0) s = 0;
    else if (credit < 1) s = 1;
    else if (!p.s) s = p.l ? 1 : 2;
    else s = Math.min(60, p.s * (1 + 1.4 * Math.min(1, (now - p.t) / (p.s * DAY))));
    let due = credit === 0 ? now + 6e5 : now + s * DAY;
    if (exam && exam > now + DAY && due > exam - DAY) due = exam - DAY;
    return { n: p.n + 1, s, l: p.l + (credit === 0 ? 1 : 0), c: credit, t: now, due };
  }
  function recall(it, now) {
    if (!it || !it.c) return 0;
    return it.c * Math.pow(0.9, Math.max(0, now - it.t) / (Math.max(it.s, 0.5) * DAY));
  }

  const examsOf = (state, kind) => Object.values(state.exams).filter(e => e.kind === kind).sort((a, b) => a.t - b.t);
  const unlocked = (state, q) => q.pool === 'P' || examsOf(state, q.pool).length > 0;

  // Tapping the right piece proves less than writing the line, so a fill-in lab gives full credit only when it was also typed.
  const labCredit = (lab, rec) => !rec ? 0 : lab.kind === 'fill' ? 0.6 * (rec.best || 0) + 0.4 * (rec.typed || 0) : rec.best || 0;

  // First tries at the hidden exams, oldest first. Only these show how you do on questions that you have never seen.
  const firstTries = state => HELD.map(k => examsOf(state, k)[0]).filter(Boolean).sort((a, b) => a.t - b.t);
  function unseenProof(state) {
    const all = firstTries(state), last = all.slice(-2);
    const now = all.length ? all.map(e => `${e.kind} ${Math.round(e.score * 100)}%`).join(', ') : 'none taken';
    if (last.length === 2 && last.every(e => e.score >= PASS)) return { ok: true, now };
    // All hidden exams are used up: two very good simulations, a week or more later, are the next best sign.
    if (all.length === HELD.length) {
      const late = examsOf(state, 'full').filter(e => e.t - all[all.length - 1].t >= 7 * DAY).slice(-2);
      if (late.length === 2 && late.every(e => e.score >= 0.9)) return { ok: true, now: now + ', made up by two simulations at 90%' };
    }
    return { ok: false, now };
  }

  // Unseen questions count as unknown, so mastery can never run ahead of the evidence.
  function mastery(content, state, obj, now) {
    const pool = content.questions.filter(q => q.obj === obj && q.pool === 'P');
    let sum = 0, seen = 0;
    for (const q of pool) { const it = state.items[q.id]; if (it) { seen++; sum += recall(it, now); } }
    const need = Math.ceil(pool.length * 0.8);
    const quiz = pool.length ? Math.min(1, sum / Math.max(need, seen)) : 0;
    const labs = [...content.labs, ...(content.pylabs || [])].filter(l => l.obj === obj);
    if (!labs.length) return quiz;
    const lab = labs.reduce((a, l) => a + labCredit(l, state.labs[l.id]), 0) / labs.length;
    return quiz * 0.85 + lab * 0.15;
  }

  function readiness(content, state, now) {
    const objs = {}, domains = [];
    for (const o of Object.keys(content.OBJ)) objs[o] = mastery(content, state, o, now);
    for (const d of content.DOMAINS) {
      const list = Object.keys(content.OBJ).filter(o => content.OBJ[o][1] === d.n);
      domains.push({ ...d, objs: list, m: list.reduce((a, o) => a + objs[o], 0) / list.length });
    }
    const score = domains.reduce((a, d) => a + d.weight / 100 * d.m, 0);
    const fulls = examsOf(state, 'full');
    const gate = [
      { name: 'Knowledge at 80% or more', ok: score >= PASS, now: Math.round(score * 100) + '%' },
      { name: 'No domain below 70%', ok: domains.slice(1).every(d => d.m >= 0.7), now: Math.round(Math.min(...domains.slice(1).map(d => d.m)) * 100) + '% lowest' },
      { name: 'Your last two hidden exams at 80% on the first try', ...unseenProof(state) },
      { name: 'Latest full simulation at 85%', ok: fulls.length > 0 && fulls[fulls.length - 1].score >= 0.85, now: fulls.length ? Math.round(fulls[fulls.length - 1].score * 100) + '%' : 'not taken' },
    ];
    return { score, domains, objs, gate, ready: gate.every(g => g.ok) };
  }

  const dueItems = (content, state, now) => [...content.questions, ...content.cards]
    .filter(q => state.items[q.id] && state.items[q.id].due <= now)
    .sort((a, b) => recall(state.items[a.id], now) - recall(state.items[b.id], now));

  function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function shuffle(list, rand) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // Practice: what is due, then unseen (easy first), then whatever is weakest in memory.
  // Some objectives have several lessons. An item can name the lesson that teaches it.
  const taught = (content, state, x) => x.lesson ? !!state.lessons[x.lesson] : content.lessons.some(l => l.obj === x.obj && state.lessons[l.id]);
  function pick(content, state, objs, n, now, rand, only = () => true) {
    const rank = q => { const it = state.items[q.id]; if (!it) return 1 + q.level / 10; if (it.due <= now) return recall(it, now); return 2 + recall(it, now); };
    const list = shuffle(content.questions.filter(q => objs.includes(q.obj) && unlocked(state, q) && only(q)), rand);
    return list.sort((a, b) => rank(a) - rank(b)).slice(0, n);
  }
  function weakest(content, state, now, n = 3) {
    const r = readiness(content, state, now);
    const w = Object.fromEntries(content.DOMAINS.map(d => [d.n, d.weight]));
    return Object.keys(r.objs).filter(o => o !== 'F')
      .sort((a, b) => (1 - r.objs[b]) * w[content.OBJ[b][1]] - (1 - r.objs[a]) * w[content.OBJ[a][1]]).slice(0, n);
  }

  function buildExam(content, state, kind, rand) {
    const spec = EXAMS[kind];
    if (HELD.includes(kind)) return shuffle(content.questions.filter(q => q.pool === kind), rand);
    if (kind === 'diag') {
      return Object.keys(content.OBJ).filter(o => o !== 'F').map(o =>
        shuffle(content.questions.filter(q => q.obj === o && q.pool === 'P' && q.level === 2 && q.type !== 'fill'), rand)[0]);
    }
    const out = [];
    // Unseen first, then what was seen longest ago. A variant has new values, so it counts as older than it is.
    const age = q => { const t = state.items[q.id]?.t || 0; return t && q.variant ? t - 14 * DAY : t; };
    for (const d of content.DOMAINS.slice(1)) {
      const want = Math.round(spec.n * d.weight / 100);
      const objs = Object.keys(content.OBJ).filter(o => content.OBJ[o][1] === d.n);
      const piles = shuffle(objs, rand).map(o => shuffle(content.questions.filter(q => q.obj === o && unlocked(state, q)), rand)
        .sort((a, b) => age(a) - age(b)));
      let got = 0;
      while (got < want) for (const p of piles) if (got < want && p.length) { out.push(p.shift()); got++; }
    }
    return shuffle(out, rand);
  }

  // One day's work. Reviews always come first, then new material, then labs and exams.
  function plan(content, state, now) {
    const today = dayKey(now), doneToday = e => e && dayKey(e.t) === today;
    const out = [];
    const mins = state.meta.minutes || 45;
    const left = PATH.filter(id => !state.lessons[id]);
    const exam = examTs(state);
    const days = exam ? Math.max(1, Math.round((exam - now) / DAY)) : 0;
    const due = dueItems(content, state, now).length;
    const cap = Math.max(10, Math.round(mins * 0.7));
    if (due) out.push({ type: 'review', n: Math.min(due, cap), due, mins: Math.ceil(Math.min(due, cap) * 0.6) });

    const learnDays = days ? Math.max(1, days - Math.min(10, Math.floor(days / 3))) : 0;
    let per = Math.max(1, Math.floor(mins / 25));
    const needPer = learnDays ? Math.ceil(left.length / learnDays) : per;
    const doneLessons = PATH.filter(id => doneToday(state.lessons[id]));
    const quota = Math.max(per, Math.min(needPer, 6));
    for (const id of doneLessons) out.push({ type: 'lesson', id, done: true });
    for (const id of left.slice(0, Math.max(0, quota - doneLessons.length))) out.push({ type: 'lesson', id });

    const learned = new Set(PATH.filter(id => state.lessons[id]).map(id => content.lessons.find(l => l.id === id).obj));
    const covered = Object.keys(content.OBJ).filter(o => learned.has(o));
    const thin = covered.filter(o => {
      const pool = content.questions.filter(q => q.obj === o && q.pool === 'P' && taught(content, state, q));
      return pool.some(q => !state.items[q.id]);
    });
    if (thin.length) out.push({ type: 'drill', obj: thin[0], mins: 5 });
    const lab = content.labs.find(l => learned.has(l.obj) && !((state.labs[l.id]?.best || 0) >= 0.8));
    if (lab) out.push({ type: 'lab', id: lab.id, mins: lab.mins });
    else {
      // Every lab is solved by tapping. Now write the lines, a few days after the lab was last open.
      const mem = content.labs.find(l => l.kind === 'fill' && learned.has(l.obj) && !((state.labs[l.id]?.typed || 0) >= 0.8) && now - (state.labs[l.id]?.t || 0) > 2 * DAY);
      if (mem) out.push({ type: 'lab', id: mem.id, mem: true, mins: mem.mins });
    }
    // One Python exercise a day, in the order of the path. The basics open after the Python lesson.
    const pys = content.pylabs || [], open = p => p.obj === 'F' ? !!state.lessons.F3 : learned.has(p.obj);
    const py = pys.find(p => open(p) && !((state.labs[p.id]?.best || 0) >= 1));
    if (py && !pys.some(p => doneToday(state.labs[p.id]))) out.push({ type: 'py', id: py.id, mins: 5 + 3 * (py.stage || 1) });

    if (!left.length) {
      const taken = k => examsOf(state, k).length;
      const examToday = Object.values(state.exams).some(e => e.kind !== 'diag' && e.kind !== 'sprint' && doneToday(e));
      const lastFull = examsOf(state, 'full').slice(-1)[0];
      if (!examToday && !thin.length) {
        // Hidden exams can be used only once. Spend one when it can tell something new.
        const hidden = HELD.find(k => !taken(k)), lastHidden = firstTries(state).slice(-1)[0], since = lastHidden ? now - lastHidden.t : Infinity;
        const proof = unseenProof(state).ok, soon = days > 0 && days <= 10;
        const useNow = !proof ? soon || since > 2 * DAY && readiness(content, state, now).score >= 0.7 : soon && days >= 3 && since > 5 * DAY;
        if (hidden && useNow) out.push({ type: 'exam', kind: hidden });
        else if ((proof || !hidden) && (!lastFull || now - lastFull.t > 3 * DAY)) out.push({ type: 'exam', kind: 'full' });
      }
      if (!thin.length) out.push({ type: 'weak', objs: weakest(content, state, now), mins: 8 });
    }
    return { tasks: out, days, left: left.length, needPer, behind: days > 0 && needPer > per && left.length > 0, per };
  }

  function score(q, a) {
    if (a == null) return false;
    const norm = s => String(s).trim().toLowerCase().replace(/[‘’“”"'`]/g, '').replace(/\s+/g, ' ');
    if (q.type === 'choice') return !!q.opts[a]?.ok;
    if (q.type === 'multi') return a.length > 0 && q.opts.every((o, i) => o.ok === a.includes(i));
    if (q.type === 'order') return a.length === q.steps.length && a.every((s, i) => s === i);
    if (q.type === 'match') return a.length === q.pairs.length && a.every((s, i) => s === i);
    if (q.type === 'fill') return q.answers.some(x => norm(x) === norm(a));
    return false;
  }

  const keepBest = (v, o) => { const x = { ...v, best: Math.max(v.best || 0, o.best || 0) }; if (v.typed != null || o.typed != null) x.typed = Math.max(v.typed || 0, o.typed || 0); return x; };
  // Newest entry wins for each key, so two devices can study offline and both keep their work.
  function merge(a, b) {
    const out = blank();
    const resetAt = Math.max(a.meta?.resetAt || 0, b.meta?.resetAt || 0);
    out.meta = { ...out.meta, ...((a.meta?.t || 0) >= (b.meta?.t || 0) ? a.meta : b.meta), resetAt };
    for (const k of ['items', 'lessons', 'labs', 'exams', 'days']) {
      for (const src of [a[k] || {}, b[k] || {}]) for (const [id, v] of Object.entries(src)) {
        if (!v || v.t <= resetAt) continue;
        const cur = out[k][id];
        if (!cur || v.t > cur.t) out[k][id] = k === 'labs' && cur ? keepBest(v, cur) : v;
        else if (k === 'labs') out[k][id] = keepBest(cur, v);
      }
    }
    return out;
  }

  function streak(state, now) {
    let n = 0, d = new Date(now);
    if (!state.days[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (state.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  root.Engine = { DAY, PATH, EXAMS, PASS, HELD, blank, dayKey, examTs, grade, recall, mastery, readiness, dueItems, rng, shuffle, pick, weakest, buildExam, plan, score, merge, streak, examsOf, unlocked, taught, labCredit, firstTries };
})(typeof window === 'undefined' ? globalThis : window);

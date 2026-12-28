{
const $ = s => document.querySelector(s), view = $('#view'), dock = $('#dock'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const E = Engine, now = () => Date.now(), st = () => Store.state, pct = x => Math.round(x * 100) + '%';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let C = null, V = { name: 'today' }, sample = null, tts = null, speaking = false;
const ic = {
  today: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', learn: '<path d="M5 20V9l7-5v11l7-5"/><circle cx="5" cy="20" r="2"/><circle cx="19" cy="9" r="2"/>',
  practice: '<path d="M4 6l2 2 3-4M4 13l2 2 3-4M4 20l2 2 3-4M13 6h7M13 13h7M13 20h7"/>', progress: '<path d="M4 20V11M10 20V4M16 20v-6M21 20H2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', go: '<path d="M9 5l7 7-7 7"/>', ask: '<path d="M4 5h16v11H11l-5 4v-4H4z"/>',
  say: '<path d="M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>', stop: '<path d="M7 7h10v10H7z"/>',
};
const svg = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic[n]}</svg>`;
const lesson = id => C.lessons.find(l => l.id === id), dom = o => C.OBJ[o][1];
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); };

/* ---------- text rendering ---------- */
const inline = s => esc(s).split(/(`[^`]+`)/).map(p => p.startsWith('`') && p.length > 1 ? `<code>${p.slice(1, -1)}</code>` : p.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')).join('');
function paint(code) {
  return esc(code).split('\n').map(l => {
    const m = l.match(/^(.*?)((?:^|\s)(?:#|!) .*|(?:^|\s)\/\/ .*)?$/); const head = m[1], tail = m[2] || '';
    return head.replace(/(&quot;.*?&quot;|&#39;.*?&#39;)|\b(def|class|return|for|in|if|else|elif|try|except|finally|with|as|import|from|raise|while|not|and|or|True|False|None|true|false|null|resource|provider|variable|data|terraform|async|await|assert|lambda|break|continue|pass)\b/g, (x, s, k) => s ? `<span class="ks">${s}</span>` : `<span class="kk">${k}</span>`) + (tail && `<span class="kc">${tail}</span>`);
  }).join('\n');
}
const codebox = (code, name) => `<div class="codebox"><div class="cap"><span>${esc(name || '')}</span><button data-act="copy">Copy</button></div><pre><code>${paint(code)}</code></pre></div>`;
function md(text) {
  const out = [], lines = text.replace(/\r/g, '').split('\n'); let i = 0;
  const cells = l => l.trim().replace(/^\||\|$/g, '').replace(/`[^`]*`/g, m => m.replace(/\|/g, '\u0001')).split('|').map(c => inline(c.trim().replace(/\u0001/g, '|')));
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith('```')) { const [, ...n] = l.slice(3).split(' '); const b = []; i++; while (i < lines.length && !lines[i].startsWith('```')) b.push(lines[i++]); i++; out.push(codebox(b.join('\n'), n.join(' ') || l.slice(3))); }
    else if (l.startsWith('|')) { const r = []; while (i < lines.length && lines[i].startsWith('|')) { if (!/^\|[\s:|-]+$/.test(lines[i])) r.push(cells(lines[i])); i++; } out.push(`<table><thead><tr>${r[0].map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${r.slice(1).map(x => `<tr>${x.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`); }
    else if (/^[-*] /.test(l)) { const r = []; while (i < lines.length && /^[-*] /.test(lines[i])) r.push(inline(lines[i++].slice(2))); out.push(`<ul>${r.map(x => `<li>${x}</li>`).join('')}</ul>`); }
    else if (/^\d+\. /.test(l)) { const r = []; while (i < lines.length && /^\d+\. /.test(lines[i])) r.push(inline(lines[i++].replace(/^\d+\. /, ''))); out.push(`<ol>${r.map(x => `<li>${x}</li>`).join('')}</ol>`); }
    else if (/^!(trap|tip) /.test(l)) { const tip = l.startsWith('!tip'); out.push(`<div class="note ${tip ? 'tip' : ''}"><b class="k">${tip ? 'Tip' : 'Exam trap'}</b>${inline(l.replace(/^!\w+ /, ''))}</div>`); i++; }
    else if (/^#{1,4} /.test(l)) { out.push(`<h3 style="margin:0 0 8px">${inline(l.replace(/^#+ /, ''))}</h3>`); i++; }
    else if (!l.trim()) i++;
    else { const r = []; while (i < lines.length && lines[i].trim() && !/^(```|\||[-*] |\d+\. |!(trap|tip) |#{1,4} )/.test(lines[i])) r.push(lines[i++]); if (!r.length) r.push(lines[i++]); out.push(`<p>${inline(r.join(' '))}</p>`); }
  }
  return out.join('');
}
const optHtml = t => t.includes('\n') ? `<pre><code>${esc(t.replace(/^`|`$/g, ''))}</code></pre>` : inline(t);

/* ---------- shell ---------- */
const TABS = [['today', 'Today'], ['learn', 'Learn'], ['practice', 'Practice'], ['progress', 'Progress']];
function go(v, keep) {
  if (tts && speaking) tts.stop();
  V = v; draw(); if (!keep) { view.scrollTop = 0; }
  if (TABS.some(t => t[0] === v.name)) { try { history.replaceState(null, '', '#' + v.name); } catch {} }
  Store.write('autocor.view', v.name === 'session' ? null : v);
}
function draw() {
  const tab = TABS.some(t => t[0] === V.name);
  $('#tabs').hidden = !tab; dock.innerHTML = '';
  if (tab) $('#tabs').innerHTML = TABS.map(([n, l]) => `<button data-act="tab" data-v="${n}" ${V.name === n ? 'aria-current="page"' : ''}>${svg(n)}${l}</button>`).join('');
  view.innerHTML = SCREENS[V.name](); AFTER[V.name]?.();
}
const top = (inner, back = 'back') => `<div class="top"><button class="icon" data-act="${back}" aria-label="Back">${svg('back')}</button>${inner}</div>`;
const domainOfTask = t => t.type === 'lesson' ? dom(lesson(t.id).obj) : t.type === 'drill' ? dom(t.obj) : t.type === 'lab' ? C.labs.find(l => l.id === t.id).d : t.type === 'py' ? C.pylabs.find(l => l.id === t.id).d : 0;

/* ---------- today ---------- */
function mapPicture() {
  const next = E.PATH.findIndex(id => !st().lessons[id]); const at = next < 0 ? E.PATH.length - 1 : next;
  const xs = [30, 120, 215, 330], ys = [118, 118, 38, 38];
  const ids = [E.PATH[at - 2], E.PATH[at - 1], E.PATH[at], E.PATH[at + 1]];
  const label = id => id ? (id[0] === 'F' ? 'Start ' + id.slice(1) : id) : '';
  return `<svg class="map" viewBox="0 0 360 150" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Your place on the line">
    <path d="M-400 118H128L208 38H760" fill="none" stroke="currentColor" stroke-width="13" stroke-linejoin="round"/>
    ${ids.map((id, i) => !id ? '' : i === 2 ? `<circle cx="${xs[i]}" cy="${ys[i]}" r="19" fill="var(--c)" stroke="currentColor" stroke-width="8"/><circle cx="${xs[i]}" cy="${ys[i]}" r="6" fill="currentColor"/>` : `<circle cx="${xs[i]}" cy="${ys[i]}" r="10" fill="${i < 2 ? 'currentColor' : 'var(--c)'}" stroke="${i < 2 ? 'var(--c)' : 'currentColor'}" stroke-width="4"/>`).join('')}
    ${ids.map((id, i) => id ? `<text x="${[30, 124, 212, 330][i]}" y="${i < 2 ? 92 : 84}" text-anchor="${['middle', 'end', 'start', 'middle'][i]}" fill="currentColor" font-size="${i === 2 ? 19 : 15}" font-weight="${i === 2 ? 800 : 500}">${label(id)}</text>` : '').join('')}</svg>`;
}
const taskInfo = t => {
  if (t.type === 'review') return [`Review ${plural(t.n, 'question')}`, `Due now${t.due > t.n ? ` (${t.due} in total)` : ''}, about ${t.mins} min`];
  if (t.type === 'lesson') { const l = lesson(t.id); return [l.title, `Lesson ${l.id[0] === 'F' ? '' : l.obj + ', '}${l.mins} min and a drill`]; }
  if (t.type === 'drill') return [`Drill: ${C.OBJ[t.obj][0]}`, `Questions you have not seen, about ${t.mins} min`];
  if (t.type === 'lab') { const l = C.labs.find(x => x.id === t.id); return t.mem ? ['Type from memory: ' + l.title, `The same lab without choices, ${l.mins} min`] : ['Lab: ' + l.title, `Hands-on, ${l.mins} min`]; }
  if (t.type === 'py') { const p = C.pylabs.find(x => x.id === t.id); return ['Python: ' + p.title, `Exercise ${C.pylabs.indexOf(p) + 1} of ${C.pylabs.length}, about ${t.mins} min`]; }
  if (t.type === 'weak') return ['Weak spots', t.objs.map(o => C.OBJ[o][0]).join(', ')];
  return [E.EXAMS[t.kind].name, `${E.EXAMS[t.kind].n} questions, ${E.EXAMS[t.kind].mins} min`];
};
const SCREENS = {}, AFTER = {};
SCREENS.today = () => {
  const n = now(), p = E.plan(C, st(), n), r = E.readiness(C, st(), n), fresh = !Object.keys(st().lessons).length && !Object.keys(st().items).length;
  const act = running(), first = p.tasks.findIndex(t => !t.done), lead = p.tasks[first];
  const nextL = E.PATH.find(id => !st().lessons[id]), d = nextL ? dom(lesson(nextL).obj) : 0;
  const title = nextL ? lesson(nextL).title : r.ready ? 'You are ready. Book the exam.' : 'All stations visited';
  const sub = nextL ? lesson(nextL).why : r.ready ? 'You meet all four conditions. Keep up the reviews until the day.' : 'Now make it stick: reviews, weak spots and full exams.';
  return `<div class="hero c${d}"><div class="wrap">${mapPicture()}
    <p style="margin:0;font-weight:600">${nextL ? 'Next stop' : 'End of the line'}</p><h1>${esc(title)}</h1><p>${esc(sub)}</p>
    ${act ? `<button class="btn" data-act="resume">${act.mode === 'exam' ? 'Continue ' + esc(act.title) : act.title.startsWith('Drill') ? 'Continue your drill' : 'Continue where you stopped'}</button>` : nextL ? `<button class="btn" data-act="lesson" data-id="${nextL}">${fresh ? 'Start the first lesson' : 'Open lesson'}</button>` : `<button class="btn" data-act="task" data-i="${Math.max(0, first)}">${lead ? esc(taskInfo(lead)[0]) : 'Practise weak spots'}</button>`}
  </div></div><div class="wrap" style="padding-top:4px">
  <div class="facts"><button data-act="tab" data-v="progress"><b>${pct(r.score)}</b><span>ready</span></button><button data-act="settings"><b>${p.days || 'Set'}</b><span>${p.days ? (p.days === 1 ? 'day to go' : 'days to go') : 'exam date'}</span></button><div><b>${E.streak(st(), n)}</b><span>day streak</span></div></div>
  ${fresh ? `<h2>New here?</h2><p>Begin with lesson one if this is all new to you. If you have worked with these tools before, take the placement test. It sets your starting scores and shows where to begin.</p><div class="row"><button class="btn alt" data-act="exam" data-k="diag">Placement test</button><button class="btn alt" data-act="settings">Set exam date</button></div>` : ''}
  ${p.behind ? `<div class="note" style="margin-top:16px"><b class="k">You need ${p.needPer} lessons a day</b>${p.left} lessons are left and the exam is in ${plural(p.days, 'day')}. Give it more time each day, or move the date.</div>` : ''}
  <h2>Today's plan</h2>
  ${p.tasks.length ? `<ul class="stops">${p.tasks.map((t, i) => { const [a, b] = taskInfo(t); return `<li class="c${domainOfTask(t)} ${t.done ? 'done' : i === first ? 'next' : ''}"><button data-act="task" data-i="${i}"><span class="dot"></span><span class="t"><b>${esc(a)}</b><span>${t.done ? 'Done today' : esc(b)}</span></span>${svg('go', 'go')}</button></li>`; }).join('')}</ul>` : '<p>Nothing is due. Enjoy the break, or practise a weak spot.</p>'}</div>`;
};

/* ---------- learn: the map ---------- */
SCREENS.learn = () => {
  const n = now(), r = E.readiness(C, st(), n), next = E.PATH.find(id => !st().lessons[id]);
  const done = E.PATH.filter(id => st().lessons[id]).length;
  let html = `<div class="wrap"><h1>The line to CCNP</h1><p>${done} of ${E.PATH.length} stations visited. Each station is a lesson with a drill.</p>`, prev = null;
  C.DOMAINS.forEach((d, i) => {
    const ids = E.PATH.filter(id => dom(lesson(id).obj) === d.n), off = i % 2;
    if (prev != null) html += `<svg class="jog" viewBox="0 0 320 46" preserveAspectRatio="xMinYMid slice" aria-hidden="true"><path d="${off ? 'M13 0V10L37 34V46' : 'M37 0V10L13 34V46'}" fill="none" stroke="var(--l${d.n})" stroke-width="8"/></svg>`;
    html += `<div class="c${d.n}"><div class="lineh" style="padding-left:${off ? 62 : 38}px"><h2>${d.name}</h2><span class="badge">${d.weight ? d.weight + '% of exam' : 'warm-up'}</span></div><ul class="stops ${off ? 'off' : ''}">`;
    html += ids.map(id => { const l = lesson(id), fin = st().lessons[id]; return `<li class="${fin ? 'done' : id === next ? 'next' : ''}"><button data-act="lesson" data-id="${id}"><span class="dot"></span><span class="t"><b>${esc(l.title)}</b><span>${id[0] === 'F' ? '' : l.obj + ' · '}${l.mins} min${fin ? ` · ${pct(r.objs[l.obj])} known` : ''}</span></span>${svg('go', 'go')}</button></li>`; }).join('') + '</ul></div>';
    prev = d.n;
  });
  return html + '</div>';
};

/* ---------- lesson ---------- */
SCREENS.lesson = () => {
  const l = lesson(V.id), s = l.screens[V.i], d = dom(l.obj);
  return `<div class="wrap c${d}">${top(`<div class="prog"><i style="width:${(V.i + 1) / l.screens.length * 100}%"></i></div><span class="cnt">${V.i + 1}/${l.screens.length}</span>${tts ? `<button class="icon" data-act="listen" aria-label="${speaking ? 'Stop' : 'Listen'}">${svg(speaking ? 'stop' : 'say')}</button>` : ''}${sample ? `<button class="icon" data-act="tutor" aria-label="Ask the tutor">${svg('ask')}</button>` : ''}`)}
  <article class="md">${V.i === 0 ? `<p class="sm" style="margin:6px 0 0">${l.id[0] === 'F' ? 'Foundations' : `Objective ${l.obj}`}</p><h1 style="margin-top:2px">${esc(l.title)}</h1><p style="color:var(--soft)">${esc(l.why)}</p>` : ''}<h2 style="margin-top:${V.i ? 8 : 20}px">${esc(s.h)}</h2>${md(s.md)}</article></div>`;
};
AFTER.lesson = () => {
  const l = lesson(V.id), last = V.i === l.screens.length - 1;
  dock.innerHTML = `<div class="row">${V.i ? '<button class="btn alt" style="flex:0 0 96px" data-act="prev">Back</button>' : !st().lessons[l.id] ? '<button class="btn alt" style="flex:0 0 140px" data-act="testout">I know this</button>' : ''}<button class="btn" data-act="next">${last ? 'Finish and drill' : 'Next'}</button></div>`;
};
function finishLesson(l) {
  const n = now(); st().lessons[l.id] = { t: n };
  for (const c of C.cards) if ((c.lesson || l.id) === l.id && c.obj === l.obj && !st().items[c.id]) st().items[c.id] = { n: 0, s: 0, l: 0, c: 0, t: n, due: n + 288e5 };
  Store.touchDay(n); Store.save('lessons', 'items', 'days');
}

/* ---------- question sessions ---------- */
let S = null, tick = 0;
function startSession(o) {
  if (!o.ids.length) return toast('Nothing to practise here yet');
  const rand = E.rng(o.seed ?? (Math.random() * 1e9 | 0));
  S = { i: 0, answers: {}, guess: {}, results: {}, order: {}, vs: {}, ...o };
  for (const id of S.ids) if (C.byId[id].make) S.vs[id] = 1 + Math.floor(rand() * 1e9);
  for (const id of S.ids) { const q = item(id); if (q.opts?.length) S.order[id] = E.shuffle(q.opts.map((_, i) => i), rand); if (q.steps?.length) S.order[id] = E.shuffle(q.steps.map((_, i) => i), rand); if (q.pairs?.length) S.order[id] = E.shuffle(q.pairs.map((_, i) => i), rand); }
  keep(); go({ name: 'session' });
}
// A question with changing values keeps the version of this session, so that a reload shows the same one.
const made = {};
const item = id => { const q = C.byId[id], v = q?.make && S?.vs?.[id]; return v ? made[id + v] ??= q.make(v) : q; };
const slot = s => s.mode === 'exam' ? 'autocor.exam' : 'autocor.active';
const keep = () => { if (S) Store.write(slot(S), S.over ? null : S); };
const running = () => Store.read('autocor.exam') || Store.read('autocor.active');
const isExam = () => S.mode === 'exam';
function endClock() { clearInterval(tick); tick = 0; }
SCREENS.session = () => {
  if (S.over) return isExam() ? examResult() : drillResult();
  const q = item(S.ids[S.i]), done = S.results[q.id] != null;
  const left = isExam() ? Math.max(0, S.end - now()) : 0;
  const head = `<div class="top c${q.d}"><button class="icon" data-act="quit" aria-label="Leave">${svg('close')}</button><div class="prog"><i style="width:${(S.i + (done ? 1 : 0)) / S.ids.length * 100}%"></i></div><span class="cnt" id="clock">${isExam() ? clock(left) : `${S.i + 1}/${S.ids.length}`}</span>${sample && done && !isExam() ? `<button class="icon" data-act="tutor" aria-label="Ask the tutor">${svg('ask')}</button>` : ''}</div>`;
  if (q.front) return `<div class="wrap">${head}<div class="flash"><div>${inline(q.front)}</div>${done || S.shown ? `<div class="back">${inline(q.back)}</div>` : ''}</div></div>`;
  return `<div class="wrap">${head}<p class="sm">${isExam() ? `Question ${S.i + 1} of ${S.ids.length}` : esc(`${q.obj === 'F' ? '' : q.obj + ' '}${C.OBJ[q.obj][0]}`)}</p><div class="stem md">${md(q.stem)}</div>${body(q, done)}${done ? verdict(q) : ''}</div>`;
};
const clock = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function body(q, done) {
  const a = S.answers[q.id], ord = S.order[q.id];
  if (q.type === 'choice' || q.type === 'multi') return ord.map((i, k) => {
    const on = q.type === 'multi' ? (a || []).includes(i) : a === i, o = q.opts[i];
    return `<button class="opt ${q.type === 'multi' ? 'sq' : ''} ${done ? (o.ok ? 'right' : on ? 'wrong' : '') : ''}" data-act="opt" data-i="${i}" aria-pressed="${on}" ${done ? 'disabled' : ''}><span class="m">${done && o.ok ? '✓' : done && on ? '✕' : 'ABCDE'[k]}</span><span>${optHtml(o.t)}</span></button>`;
  }).join('');
  if (q.type === 'fill') return `<input id="fill" class="txt mono" aria-label="Your answer" placeholder="Type your answer" value="${esc(a || '')}" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" ${done ? 'disabled' : ''}>${done ? `<p style="margin-top:12px">Answer: <code>${esc(q.answers[0])}</code></p>` : ''}`;
  if (q.type === 'order') return ord.map(i => { const at = (a || []).indexOf(i); return `<button class="opt ${done ? (at === i ? 'right' : 'wrong') : ''}" data-act="step" data-i="${i}" aria-pressed="${at >= 0}" ${done ? 'disabled' : ''}><span class="m">${done ? i + 1 : at >= 0 ? at + 1 : ''}</span><span>${inline(q.steps[i])}</span></button>`; }).join('') + (done ? '<p class="sm">The numbers show the correct order.</p>' : '<p class="sm">Tap the steps in the right order. Tap again to undo.</p>');
  const m = a || [], cur = q.pairs.findIndex((_, i) => m[i] == null);
  return q.pairs.map((p, i) => `<div class="pair"><div class="a"><span>${inline(p[0])}</span></div><button class="b ${!done && i === cur ? 'on' : ''}" data-act="unpair" data-i="${i}" ${done ? 'disabled' : ''}><span>${done ? `${m[i] === i ? '✓ ' : '✕ '}${inline(p[1])}` : m[i] != null ? inline(q.pairs[m[i]][1]) : i === cur ? 'Pick below' : ''}</span></button></div>`).join('') + (done ? '' : `<div class="chips">${ord.filter(i => !m.includes(i)).map(i => `<button class="chip" data-act="pair" data-i="${i}"><span>${inline(q.pairs[i][1])}</span></button>`).join('')}</div>`);
}
// Where the answer comes from. Every question has an entry in content/sources.txt.
function source(q) {
  const [kind, key, text] = C.src.Q[q.id] || [], page = C.src.K[key]; if (!page) return '';
  const link = `<a href="${esc(page[1])}" target="_blank" rel="noopener">${esc(page[0])}</a>`;
  const say = { q: `${link}“${inline(text)}”`, s: link, t: `<span>Checked by running it${text ? ": " + inline(text) : ""}. Read more:</span>${link}`, l: `<span>Follows from the facts in the question. Read more:</span>${link}`, j: `<span>A judgement call. No official page decides it. Background:</span>${link}` }[kind];
  return `<div class="src"><b>Source</b>${say}</div>`;
}
const verdict = q => { const c = S.results[q.id]; return `<div class="verdict ${c ? 'y' : 'n'}" id="verdict"><b>${c ? 'Correct' : 'Not quite'}</b><p>${inline(q.why)}</p>${source(q)}</div>`; };
const answered = q => { const a = S.answers[q.id]; return q.type === 'fill' ? !!(a || '').trim() : q.type === 'order' ? a?.length === q.steps.length : q.type === 'match' ? q.pairs.every((_, i) => a?.[i] != null) : q.type === 'multi' ? a?.length > 0 : a != null; };
AFTER.session = () => {
  if (S.over) { endClock(); dock.innerHTML = `<div class="row"><button class="btn" data-act="leave">${S.then === 'lesson' ? 'Back to today' : 'Done'}</button></div>`; return; }
  const q = item(S.ids[S.i]), done = S.results[q.id] != null;
  if (isExam()) {
    dock.innerHTML = `<div class="row"><button class="chip" style="flex:none" data-act="guess" aria-pressed="${!!S.guess[q.id]}">I'm guessing</button><button class="btn" data-act="advance">${S.i === S.ids.length - 1 ? 'Finish exam' : answered(q) ? 'Next' : 'Skip'}</button></div>`;
    if (!tick) tick = setInterval(() => { if (!S || S.over) return endClock(); const left = S.end - now(); if (left <= 0) return finishExam(); const c = $('#clock'); if (c) c.textContent = clock(left); }, 500);
  } else if (q.front) dock.innerHTML = S.shown ? '<div class="row"><button class="btn bad" data-act="card" data-c="0">Forgot</button><button class="btn good" data-act="card" data-c="1">Knew it</button></div>' : '<button class="btn" data-act="flip">Show answer</button>';
  else if (!done) dock.innerHTML = `<button class="btn" data-act="check" ${answered(q) ? '' : 'disabled'}>Check</button>`;
  else if (S.results[q.id] && !S.rated) dock.innerHTML = '<div class="row"><button class="btn alt" data-act="rate" data-c="0.5">I guessed</button><button class="btn" data-act="rate" data-c="1">I knew it</button></div>';
  else dock.innerHTML = '<button class="btn" data-act="cont">Continue</button>';
};
function redrawQ() { const y = view.scrollTop; keep(); draw(); view.scrollTop = y; }
function record(id, credit) { const n = now(); st().items[id] = E.grade(st().items[id], credit, n, E.examTs(st())); Store.touchDay(n); Store.save('items', 'days'); }
function advance() {
  S.shown = S.rated = false;
  if (++S.i >= S.ids.length) { S.over = true; if (S.testout) { const ok = S.ids.every(id => S.results[id]); if (ok) finishLesson(lesson(S.testout)); S.passed = ok; } }
  keep(); draw(); view.scrollTop = 0;
}
function finishExam() {
  endClock(); const n = now(), by = {}; let right = 0;
  for (const id of S.ids) {
    const q = item(id), ok = E.score(q, S.answers[id]); S.results[id] = ok ? 1 : 0; if (ok) right++;
    by[q.d] ??= [0, 0]; by[q.d][1]++; if (ok) by[q.d][0]++;
    st().items[id] = E.grade(st().items[id], ok ? (S.guess[id] ? 0.5 : 1) : 0, n, E.examTs(st()));
  }
  S.score = right / S.ids.length; S.by = by; S.over = true;
  st().exams['x' + n] = { kind: S.kind, score: S.score, by, n: S.ids.length, t: n };
  Store.touchDay(n, S.ids.length); Store.save('items', 'exams', 'days'); keep(); go({ name: 'session' });
}
const missed = () => S.ids.filter(id => !S.results[id]);
const missList = () => missed().length ? `<h2>Look at these again</h2>${missed().map(id => { const q = item(id); if (q.front) return `<div class="verdict"><b>${inline(q.front)}</b><p>${inline(q.back)}</p></div>`; const right = q.opts.length ? q.opts.filter(o => o.ok).map(o => optHtml(o.t)).join('<br>') : q.type === 'fill' ? `<code>${esc(q.answers[0])}</code>` : (q.steps.length ? q.steps : q.pairs.map(p => p.join(': '))).map((s, i) => `${q.steps.length ? i + 1 + '. ' : ''}${inline(s)}`).join('<br>'); return `<details class="verdict"><summary style="min-height:44px;font-weight:600">${inline(q.stem.split('\n')[0])}</summary><div class="md" style="margin-top:8px">${md(q.stem.split('\n').slice(1).join('\n'))}<p>${right}</p><p style="color:var(--soft)">${inline(q.why)}</p>${source(q)}</div></details>`; }).join('')}` : '';
function drillResult() {
  const n = S.ids.length, ok = n - missed().length;
  const line = S.testout ? (S.passed ? 'You know this one. The lesson is marked as done.' : 'Not all correct, so the lesson is worth reading.') : ok === n ? 'All correct. These will come back later, just before you would forget them.' : 'The ones you missed come back today.';
  return `<div class="wrap"><h1 style="margin-top:28px">${esc(S.title)}</h1><div class="big">${ok}/${n}</div><p style="margin:12px 0 0">${line}</p>${S.testout && !S.passed ? `<button class="btn alt" style="margin-top:16px" data-act="lesson" data-id="${S.testout}">Read the lesson</button>` : ''}${missList()}</div>`;
}
function examResult() {
  const pass = S.score >= E.PASS;
  const line = S.kind === 'diag' ? 'This is only a starting point. Your scores are set, and Learn shows what is known so far.' : pass ? 'Above the 80% target used in this app.' : 'Below the 80% target used in this app. Cisco does not publish its pass mark.';
  return `<div class="wrap"><h1 style="margin-top:28px">${esc(S.title)}</h1><div class="big">${pct(S.score)}</div><p style="margin:12px 0 20px">${line}</p>${C.DOMAINS.filter(d => S.by[d.n]).map(d => { const [a, b] = S.by[d.n]; return `<div class="c${d.n}" style="margin:0 0 14px"><div class="row sp"><b style="font-weight:600">${d.name}</b><span>${a} of ${b}</span></div><div class="bar"><i style="width:${a / b * 100}%"></i></div></div>`; }).join('')}${missList()}</div>`;
}
const drill = (objs, n, title, extra = {}, only) => startSession({ mode: 'drill', title, ids: E.pick(C, st(), objs, n, now(), Math.random, only).map(q => q.id), ...extra });
function startExam(kind) {
  const spec = E.EXAMS[kind]; const qs = E.buildExam(C, st(), kind, Math.random);
  startSession({ mode: 'exam', kind, title: spec.name, ids: qs.map(q => q.id), end: now() + spec.mins * 6e4 });
}

/* ---------- practice ---------- */
SCREENS.practice = () => {
  const seg = V.seg || 'q', n = now(), r = E.readiness(C, st(), n), due = E.dueItems(C, st(), n).length;
  const head = `<div class="wrap"><h1>Practice</h1><div class="seg">${[['q', 'Questions'], ['l', 'Labs'], ['e', 'Exams']].map(([k, t]) => `<button data-act="seg" data-v="${k}" aria-pressed="${seg === k}">${t}</button>`).join('')}</div>`;
  const row = (act, attrs, a, b, d, right = '') => `<button class="c${d}" data-act="${act}" ${attrs}><span class="badge" style="width:12px;height:36px;padding:0"></span><span class="t"><b>${a}</b><span>${b}</span></span>${right || svg('go', 'go')}</button>`;
  const best = id => st().labs[id] ? `<b style="font-weight:600">${pct(st().labs[id].best)}</b>` : '';
  if (seg === 'q') return head + `<div class="list">${row('review', '', due ? `Review ${due} due` : 'No reviews due', due ? 'Questions and cards you are about to forget' : 'Finish lessons and drills to fill this', 0)}${row('weak', '', 'Weak spots', '10 questions where you would gain most', 0)}${row('cards', '', 'Flashcards', `20 of ${C.cards.length} cards, mixed`, 0)}</div>
    ${C.DOMAINS.map(d => `<div class="c${d.n}"><div class="lineh" style="margin-top:28px"><h2>${d.name}</h2><span class="badge">${pct(r.domains[d.n].m)}</span></div><div class="list">${r.domains[d.n].objs.map(o => `<button data-act="obj" data-id="${o}"><span class="t"><b>${o === 'F' ? '' : o + ' '}${esc(C.OBJ[o][0])}</b><span class="bar" style="display:block;margin-top:7px"><i style="width:${r.objs[o] * 100}%"></i></span></span>${svg('go', 'go')}</button>`).join('')}</div></div>`).join('')}</div>`;
  if (seg === 'l') return head + pyPath(row, best) + `<h2>Complete the file</h2><p>Real files with pieces missing. Tap the pieces first. Come back a few days later and type the lines from memory.</p><div class="list">${C.labs.filter(l => l.kind === 'fill').map(l => row('lab', `data-id="${l.id}"`, esc(l.title), `${l.obj}, ${l.mins} min${st().labs[l.id]?.typed != null ? `, typed ${pct(st().labs[l.id].typed)}` : ''}`, l.d, best(l.id))).join('')}</div>
    <h2>Find the fault</h2><div class="list">${C.labs.filter(l => l.kind === 'debug').map(l => row('lab', `data-id="${l.id}"`, esc(l.title.replace('Find the fault: ', '').replace(/^./, c => c.toUpperCase())), `${l.obj}, one wrong line`, l.d, best(l.id))).join('')}</div>
    <h2>Git yard</h2><p>Type real Git commands and watch the history change.</p><div class="list">${Git.YARD.map(g => row('git', `data-id="${g.id}"`, esc(g.title), 'Objective 2.1', 2, best(g.id))).join('')}</div></div>`;
  const last = k => { const x = E.examsOf(st(), k); return x.length ? `<b style="font-weight:600">${pct(x[x.length - 1].score)}</b>` : ''; };
  return head + `<p>All exams use Cisco's weights: 30, 30, 20 and 20. The clock keeps running, and you cannot go back to a question.</p><div class="list">${row('exam', 'data-k="sprint"', 'Sprint', '20 questions, 24 min', 0, last('sprint'))}${E.HELD.map((k, i) => row('exam', `data-k="${k}"`, 'Exam ' + k, E.examsOf(st(), k).length ? 'Taken. Only the first score counts' : '50 unseen questions, 60 min', i + 1, last(k))).join('')}${row('exam', 'data-k="full"', 'Full simulation', '100 questions, 120 min', 0, last('full'))}${row('exam', 'data-k="diag"', 'Placement test', '24 questions, one per objective', 0, last('diag'))}</div>
    <div class="note tip" style="margin-top:18px"><b class="k">Save Exams A to D</b>Their questions stay hidden until you take them, so the first score is the best sign of how you would do on the real exam. The plan tells you when to use each one. The full simulation mixes in questions you have practised. It trains your stamina, and its score runs higher.</div></div>`;
};
SCREENS.confirm = () => { const s = E.EXAMS[V.k], again = E.HELD.includes(V.k) && E.examsOf(st(), V.k).length; const left = E.PATH.filter(id => !st().lessons[id]).length;
  return `<div class="wrap">${top('')}<h1>${s.name}</h1><p>${s.n} questions in ${s.mins} minutes. You see the results at the end.</p><ul style="padding-left:22px"><li>The clock runs on, even if you close the app.</li><li>You cannot return to an earlier question.</li><li>A wrong answer costs no more than a skipped one, so always answer.</li><li>Use “I'm guessing” to be honest with yourself. It does not change your exam score.</li></ul>${again ? '<div class="note"><b class="k">You have taken this one</b>Only the first score counts towards readiness.</div>' : E.HELD.includes(V.k) && left ? `<div class="note"><b class="k">${plural(left, 'lesson')} still to go</b>You get one first try at this exam. It tells you most after all the lessons.</div>` : ''}</div>`; };
AFTER.confirm = () => { dock.innerHTML = `<button class="btn" data-act="begin" data-k="${V.k}">Start the clock</button>`; };

/* ---------- fill-in and debug labs ---------- */
let L = null;
function openLab(id, mem) { if (mem) { M = null; return go({ name: 'lab', id, mem: true }); } const lab = C.labs.find(l => l.id === id); L = { lab, got: {}, cur: 0, checked: false, tries: 0, opts: lab.slots.map(s => E.shuffle(s.opts, Math.random)) }; go({ name: 'lab', id }); }
const sq = s => String(s ?? '').replace(/—/g, '--').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, '').replace(/'/g, '"');
SCREENS.lab = () => {
  if (V.mem) return memScreen();
  if (!L || L.lab.id !== V.id) { const lab = C.labs.find(l => l.id === V.id); L = { lab, got: {}, cur: 0, checked: false, tries: 0, opts: lab.slots.map(s => E.shuffle(s.opts, Math.random)) }; }
  const { lab } = L; let k = 0;
  const files = lab.files.map(f => lab.kind === 'debug'
    ? `<div class="codebox"><div class="cap"><span>${esc(f.name)}</span></div>${f.lines.map((l, i) => l.code.trim() ? `<button class="tapline ${L.checked ? (l.bug ? 'right' : L.got.line === i ? 'wrong' : '') : ''}" data-act="line" data-i="${i}" ${L.checked ? 'disabled' : ''}>${esc(l.code)}</button>` : '').join('')}</div>`
    : `<div class="codebox"><div class="cap"><span>${esc(f.name || f.lang)}</span></div><pre><code>${f.lines.map(l => l.map(p => typeof p === 'string' ? paint(p) : (s => `<button class="slot ${L.checked ? (ok(s) ? 'right' : 'wrong') : s === L.cur ? 'on' : ''}" data-act="slot" data-i="${s}" aria-label="Blank ${s + 1}">${L.got[s] != null ? esc(L.got[s]) : s + 1}</button>`)(p.slot)).join('')).join('\n')}</code></pre></div>`).join('');
  return `<div class="wrap c${lab.d}">${top(`<span style="flex:1"></span>${sample ? `<button class="icon" data-act="tutor" aria-label="Ask the tutor">${svg('ask')}</button>` : ''}`)}<p class="sm" style="margin:0">Objective ${lab.obj}</p><h1 style="margin-top:2px;font-size:30px">${esc(lab.title)}</h1><p>${inline(lab.intro)}</p>${lab.kind === 'fill' ? labModes(false) : ''}${files}${L.checked ? labVerdict() : ''}</div>`;
};
const ok = i => sq(L.got[i]) === sq(L.lab.slots[i].answer);
const labVerdict = () => { const lab = L.lab; if (lab.kind === 'debug') { const f = lab.files[0].lines, bug = f.find(l => l.bug), right = !!f[L.got.line]?.bug; return `<div class="verdict ${right ? 'y' : 'n'}" id="verdict"><b>${right ? 'Found it' : 'Not that line'}</b><p>${inline(bug.bug)}</p></div>`; }
  const n = lab.slots.length, r = lab.slots.filter((_, i) => ok(i)).length; return `<div class="verdict ${r === n ? 'y' : 'n'}" id="verdict"><b>${r} of ${n} correct</b><p>${r === n ? inline(lab.debrief) : 'Fix the red ones. They are cleared when you try again.'}</p></div>`; };
AFTER.lab = () => {
  if (V.mem) return memDock();
  const { lab } = L; if (lab.kind === 'debug') { dock.innerHTML = L.checked ? '<button class="btn" data-act="back">Done</button>' : ''; return; }
  const all = lab.slots.every((_, i) => L.got[i] != null);
  if (L.checked) { const perfect = lab.slots.every((_, i) => ok(i)); dock.innerHTML = perfect ? '<button class="btn" data-act="back">Done</button>' : '<div class="row"><button class="btn alt" data-act="reveal">Show answers</button><button class="btn" data-act="retry">Fix them</button></div>'; return; }
  const c = L.cur, typed = V.typed;
  dock.innerHTML = `<div class="row sp" style="margin-bottom:8px"><b style="font-weight:600">Blank ${c + 1} of ${lab.slots.length}</b><button class="chip" data-act="typed" aria-pressed="${!!typed}">Type it myself</button></div>${typed ? `<div class="row" style="margin-bottom:10px"><input id="typed" class="txt mono" aria-label="Blank ${c + 1}" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" value="${esc(L.got[c] ?? '')}"><button class="btn alt" style="flex:0 0 76px" data-act="settyped">Set</button></div>` : `<div class="chips">${L.opts[c].map(o => `<button class="chip mono" data-act="put" data-v="${esc(o)}" aria-pressed="${L.got[c] === o}">${esc(o)}</button>`).join('')}</div>`}<button class="btn" data-act="labcheck" ${all ? '' : 'disabled'}>Check the lab</button>`;
  $('.slot.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
};
function saveLab(id, score) { const n = now(), old = st().labs[id]; st().labs[id] = { ...old, best: Math.max(score, old?.best || 0), n: (old?.n || 0) + 1, t: n }; Store.touchDay(n); Store.save('labs', 'days'); }
function put(v) { L.got[L.cur] = v; const n = L.lab.slots.length; for (let k = 1; k <= n; k++) { const j = (L.cur + k) % n; if (L.got[j] == null) { L.cur = j; break; } } redrawLab(); }
function redrawLab() { const y = view.scrollTop, xs = [...view.querySelectorAll('pre')].map(p => p.scrollLeft); draw(); view.scrollTop = y; [...view.querySelectorAll('pre')].forEach((p, i) => p.scrollLeft = xs[i] || 0); $('.slot.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }

/* ---------- type the lines from memory ---------- */
let M = null;
const labModes = mem => `<div class="seg" role="group" aria-label="How to do this lab"><button data-act="labmode" data-v="" aria-pressed="${!mem}">Tap the pieces</button><button data-act="labmode" data-v="1" aria-pressed="${mem}">Type from memory</button></div>`;
const fits = (t, text) => { const n = s => sq(s).replace(/,$/, ''); return [t.answer, ...t.also].some(a => n(a) === n(text)); };
function memScreen() {
  const lab = C.labs.find(l => l.id === V.id); if (!M || M.lab !== lab) M = { lab, i: 0, res: [], text: '', hint: false, shown: false };
  const over = M.i >= lab.typed.length, cur = lab.typed[M.i];
  const files = lab.files.map((f, fi) => `<div class="codebox"><div class="cap"><span>${esc(f.name || f.lang)}</span></div><pre><code>${f.lines.map((parts, li) => {
    const k = lab.typed.findIndex(t => t.file === fi && t.line === li); if (k < 0) return paint(parts.join(''));
    const pad = parts[0].match(/^\s*/)[0], r = M.res[k];
    return pad + (k < M.i || (k === M.i && M.shown) ? `<span class="typedline ${r ? 'right' : 'wrong'}">${esc(lab.typed[k].answer)}</span>` : `<span class="typedline ${k === M.i ? 'on' : ''}">line ${k + 1}</span>`);
  }).join('\n')}</code></pre></div>`).join('');
  const sum = M.res.reduce((a, b) => a + b, 0);
  return `<div class="wrap c${lab.d}">${top(`<span style="flex:1"></span>${sample ? `<button class="icon" data-act="tutor" aria-label="Ask the tutor">${svg('ask')}</button>` : ''}`)}<p class="sm" style="margin:0">Objective ${lab.obj}</p><h1 style="margin-top:2px;font-size:30px">${esc(lab.title)}</h1><p>${inline(lab.intro)}</p>${labModes(true)}${files}${over ? `<div class="verdict ${sum === lab.typed.length ? 'y' : 'n'}" id="verdict"><b>${M.res.filter(x => x === 1).length} of ${lab.typed.length} lines from memory</b><p>${inline(lab.debrief)}</p></div>` : ''}</div>`;
}
function memDock() {
  const { lab } = M, n = lab.typed.length, t = lab.typed[M.i];
  if (!t) { dock.innerHTML = '<div class="row"><button class="btn alt" data-act="memagain">Again</button><button class="btn" data-act="back">Done</button></div>'; return; }
  const goal = `<div class="row sp" style="margin-bottom:4px;align-items:flex-start"><p style="margin:0;font-size:16px;line-height:1.35"><b style="font-weight:600">Line ${M.i + 1} of ${n}.</b> ${inline(t.goal)}</p></div>`;
  if (M.shown) {
    const good = M.res[M.i] > 0;
    dock.innerHTML = `${goal}<div class="memres" id="memres"><b style="color:var(--${good ? 'good' : 'bad'})">${good ? 'Correct' : 'Compare'}</b><code>${esc(t.answer)}</code>${good ? '' : `<span class="sm">You typed</span><code>${esc(M.text) || 'nothing'}</code>`}</div><div class="row">${good || !M.text ? '' : '<button class="btn alt" style="padding:0 8px" data-act="memok">Mine works too</button>'}<button class="btn" data-act="memnext">${M.i === n - 1 ? 'Finish' : 'Next line'}</button></div>`;
  } else dock.innerHTML = `${goal}${M.hint ? `<p class="sm" style="margin:0 0 6px"><code>${esc(t.skeleton)}</code></p>` : ''}<textarea id="mem" class="txt mono" rows="2" aria-label="Line ${M.i + 1}" placeholder="Type the whole line" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="done">${esc(M.text)}</textarea><div class="row" style="margin-top:8px">${M.hint ? '' : '<button class="btn alt" style="flex:0 0 96px" data-act="memhint">Hint</button>'}<button class="btn" data-act="memcheck">Check</button></div>`;
  $('.typedline.on,.typedline:last-of-type')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function memDraw(focus) { const y = view.scrollTop, xs = [...view.querySelectorAll('pre')].map(p => p.scrollLeft); draw(); view.scrollTop = y; [...view.querySelectorAll('pre')].forEach((p, i) => { p.scrollLeft = xs[i] || 0; }); view.querySelectorAll('.typedline')[Math.min(M.i, M.lab.typed.length - 1)]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (focus) $('#mem')?.focus({ preventScroll: true }); }
function saveTyped(id, score) { const n = now(), old = st().labs[id]; st().labs[id] = { best: 0, ...old, typed: Math.max(score, old?.typed || 0), n: (old?.n || 0) + 1, t: n }; Store.touchDay(n); Store.save('labs', 'days'); }

/* ---------- git yard ---------- */
let G = null;
function openGit(id) { const g = Git.YARD.find(x => x.id === id); G = { g, repo: Git.build(g.setup), log: [], won: false, hint: 0 }; go({ name: 'git', id }); }
function graph(r) {
  const lanes = [], x = {}, y = {}, w = 74; r.order.forEach((c, i) => { const n = r.commits[c].lane; if (!lanes.includes(n)) lanes.push(n); x[c] = 40 + i * w; y[c] = 44 + lanes.indexOf(n) * 62; });
  const alive = new Set(); for (const b in r.branches) r.ancestors(r.branches[b]).forEach(c => alive.add(c)); if (r.at) r.ancestors(r.at).forEach(c => alive.add(c));
  const col = n => `var(--l${1 + lanes.indexOf(n) % 4})`, H = 44 + lanes.length * 62;
  const tags = {}; for (const [b, c] of Object.entries(r.branches)) (tags[c] ??= []).push(b === r.head.ref ? b + ' ◂' : b); if (!r.head.ref) (tags[r.at] ??= []).push('HEAD ◂');
  const wid = Math.max(320, 90 + r.order.length * w);
  return `<svg width="${wid}" height="${H}" viewBox="0 0 ${wid} ${H}" role="img" aria-label="Commit graph">${r.order.flatMap(c => r.commits[c].parents.map((p, k) => `<path d="M${x[p]} ${y[p]}${y[p] === y[c] ? '' : `L${x[c] - Math.min(40, x[c] - x[p])} ${y[p]}`}L${x[c]} ${y[c]}" fill="none" stroke="${col(r.commits[k ? p : c].lane)}" stroke-width="6" opacity="${alive.has(c) ? 1 : .25}"/>`)).join('')}${r.order.map(c => `<g opacity="${alive.has(c) ? 1 : .3}"><circle cx="${x[c]}" cy="${y[c]}" r="${c === r.at ? 13 : 9}" fill="var(--bg)" stroke="${col(r.commits[c].lane)}" stroke-width="5"/><text x="${x[c]}" y="${y[c] + 30}" text-anchor="middle" font-size="13" font-family="var(--mono)" fill="currentColor">${c}</text>${tags[c] ? `<text x="${x[c]}" y="${y[c] - 20}" text-anchor="middle" font-size="14" font-weight="600" fill="currentColor">${esc(tags[c].join(', '))}</text>` : ''}</g>`).join('')}</svg>`;
}
SCREENS.git = () => { if (!G || G.g.id !== V.id) { const g = Git.YARD.find(x => x.id === V.id); G = { g, repo: Git.build(g.setup), log: [], won: false, hint: 0 }; } const { g, repo } = G;
  return `<div class="wrap c2">${top(`<span style="flex:1"></span>${G.won ? '' : `<button class="chip" data-act="githint">${G.hint ? 'Show the answer' : 'Hint'}</button>`}<button class="chip" data-act="gitreset">Restart</button>`)}<h1 style="font-size:30px;margin-top:0">${esc(g.title)}</h1><p>${inline(g.text)}</p><div class="graph">${graph(repo)}</div>
  <div class="codebox" style="padding:10px 14px"><p class="sm" style="margin:0 0 6px">Commits on the graph</p>${repo.order.map(c => `<div style="font-size:15px"><code>${c}</code> ${esc(repo.commits[c].msg)}</div>`).join('')}</div>
  <div class="term" id="term">${G.log.length ? G.log.map(l => `<b>$ ${esc(l.cmd)}</b>\n${l.out ? `<span class="${l.ok ? '' : 'e'}">${esc(l.out)}</span>\n` : ''}`).join('') : 'Try: git status'}</div>${G.won ? `<div class="verdict y"><b>Solved</b><p>The repository is in the state you were asked for${G.hint > 1 ? ', with the answer shown' : ''}.</p></div>` : G.hint ? `<div class="note tip"><b class="k">Hint</b>${inline(g.hint)}${G.hint > 1 ? `<br>${(typeof g.solution === 'function' ? g.solution(Git.build(g.setup)) : g.solution).map(c => `<code>${esc(c)}</code>`).join('<br>')}` : ''}</div>` : ''}</div>`; };
AFTER.git = () => { const t = $('#term'); t.scrollTop = t.scrollHeight; const gr = $('.graph'); gr.scrollLeft = gr.scrollWidth;
  const conflict = G.repo.op?.bad?.length, br = Object.keys(G.repo.branches);
  const words = conflict ? ['git add .', 'git commit', 'git merge --abort', ...G.repo.op.bad.map(f => 'edit ' + f + ' '), 'git status'] : ['git merge ', '--squash ', 'git cherry-pick ', 'git revert ', 'git reset ', '--soft ', '--hard ', 'git commit -m "', 'git switch ', '-c ', 'git reflog', 'git log', 'git status', 'HEAD~1', ...br];
  dock.innerHTML = G.won ? '<button class="btn" data-act="back">Done</button>' : `<div class="keys">${words.map(w => `<button data-act="word" data-v="${esc(w)}">${esc(w.trim())}</button>`).join('')}</div><form id="gitform" class="row"><input id="cmd" class="txt mono" aria-label="Git command" placeholder="git …" value="${esc(G.draft || '')}" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="send"><button class="btn" style="flex:0 0 72px">Run</button></form>`; };

/* ---------- python labs ---------- */
const STAGES = ['', 'Basics', 'Small network jobs', 'Exam level'];
const pyDone = p => (st().labs[p.id]?.best || 0) >= 1;
function pyPath(row, best) {
  const next = C.pylabs.find(p => !pyDone(p));
  return `<h2 style="margin-top:0">Python path</h2><p>${plural(C.pylabs.length, 'short exercise')}, from your first variable to exam level. Each one teaches one idea, and the tests run here on your phone.</p>${[1, 2, 3].map(s => { const list = C.pylabs.filter(p => p.stage === s); return `<details class="stage" ${(next || C.pylabs[0]).stage === s ? 'open' : ''}><summary><span class="t">${s}. ${STAGES[s]}</span><span class="sm">${list.filter(pyDone).length} of ${list.length}</span></summary><div class="list">${list.map(p => row('py', `data-id="${p.id}"`, esc(p.title), p === next ? 'Next' : p.obj === 'F' ? 'Foundations' : 'Objective ' + p.obj, p.d, best(p.id))).join('')}</div></details>`; }).join('')}`;
}
// Helpers for the tests of the exercises: raise inside a lambda, and a pretend device that writes down what was done to it.
const HELP = `def _raise(e):\n    raise e\nclass _Device:\n    def __init__(self, sick=False, broken=False, nobackup=False):\n        self.log, self.sick, self.broken, self.nobackup = [], sick, broken, nobackup\n    def backup(self):\n        if self.nobackup:\n            raise OSError("disk full")\n        self.log.append("backup")\n        return "old"\n    def apply(self, config):\n        self.log.append("apply " + config)\n        if self.broken:\n            raise ValueError("invalid input")\n    def healthy(self):\n        return not self.sick\n    def restore(self, saved):\n        self.log.append("restore " + saved)\n`;
const HARNESS = (code, tests) => `import re\ndef _fullmatch(p, s, f=0):\n    m = re.match('(?:' + p + ')$', s)\n    return m if m and m.group(0) == s else None\nre.fullmatch = _fullmatch\nclass OSError(Exception): pass\nclass ConnectionError(OSError): pass\nclass PermissionError(OSError): pass\nclass TimeoutError(OSError): pass\n${code}\n\ndef _raises(exc, f):\n    try:\n        f()\n    except exc:\n        return True\n    except Exception:\n        return False\n    return False\n${HELP}` + tests.map((t, i) => `\ntry:\n    print("@@${i}|%s" % ((${t.expr}) is True))\nexcept Exception as e:\n    print("@@${i}|%s: %s" % (type(e).__name__, e))\n`).join('');
const PYPRE = 9;
let py = null;
// Skulpt has no json module, so the exercises get this one.
const PYJSON = `var $builtinmodule = function () {
  var bad = function (m) { throw new Sk.builtin.ValueError(m); };
  var toPy = function (v) {
    if (v === null) return Sk.builtin.none.none$;
    if (Array.isArray(v)) return new Sk.builtin.list(v.map(toPy));
    if (typeof v === 'object') { var kv = []; Object.keys(v).forEach(function (k) { kv.push(new Sk.builtin.str(k), toPy(v[k])); }); return new Sk.builtin.dict(kv); }
    return Sk.ffi.remapToPy(v);
  };
  var text = function (v) {
    if (v === null || v === undefined) return 'null';
    if (Array.isArray(v)) return '[' + v.map(text).join(', ') + ']';
    if (typeof v === 'object') return '{' + Object.keys(v).map(function (k) { return JSON.stringify(k) + ': ' + text(v[k]); }).join(', ') + '}';
    return JSON.stringify(v);
  };
  return {
    loads: new Sk.builtin.func(function (s) { if (!(s instanceof Sk.builtin.str)) throw new Sk.builtin.TypeError('the JSON object must be str'); var v; try { v = JSON.parse(s.v); } catch (e) { bad('not valid JSON: ' + e.message); } return toPy(v); }),
    dumps: new Sk.builtin.func(function (o) { return new Sk.builtin.str(text(Sk.ffi.remapToJs(o))); }),
  };
};`;
const script = src => new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = r; s.onerror = () => { s.remove(); j(new Error('load')); }; document.head.append(s); });
const loadPy = () => py ??= (async () => { const b = 'https://cdn.jsdelivr.net/npm/skulpt@1.2.0/dist/'; await script(b + 'skulpt.min.js'); await script(b + 'skulpt-stdlib.js'); delete Sk.builtinFiles.files['src/lib/json/__init__.py']; Sk.builtinFiles.files['src/lib/json.js'] = PYJSON; })().catch(e => { py = null; throw e; });
async function runPy(p, code) {
  await loadPy(); await new Promise(r => setTimeout(r, 40)); let out = ''; code = code.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\t/g, '    ').replace(/\u00a0/g, ' ');
  Sk.configure({ output: s => { out += s; }, read: f => { const x = Sk.builtinFiles?.files[f]; if (x === undefined) throw 'File not found: ' + f; return x; }, __future__: Sk.python3, execLimit: 2500 });
  let err = '';
  try { await Sk.misceval.asyncToPromise(() => Sk.importMainWithBody('<stdin>', false, HARNESS(code, p.tests), true)); }
  catch (e) { err = String(e).replace(/on line (\d+)/, (_, n) => 'on line ' + Math.max(1, n - PYPRE)); if (/TimeLimit/.test(err)) err = 'Stopped, because it ran too long. Is there an endless loop?'; }
  const res = p.tests.map((t, i) => { const m = out.match(new RegExp(`^@@${i}\\|(.*)$`, 'm')); return { name: t.name, ok: m?.[1] === 'True', msg: m && m[1] !== 'True' && m[1] !== 'False' ? m[1] : '' }; });
  return { res, err, printed: out.replace(/^@@\d+\|.*\n?/gm, '').trim() };
}
SCREENS.py = () => { const p = C.pylabs.find(x => x.id === V.id), code = Store.read('autocor.py.' + p.id) ?? p.starter, r = V.r;
  return `<div class="wrap c${p.d}">${top(`<span style="flex:1"></span>${sample ? `<button class="icon" data-act="tutor" aria-label="Ask the tutor">${svg('ask')}</button>` : ''}`)}<p class="sm" style="margin:0">Python ${C.pylabs.indexOf(p) + 1} of ${C.pylabs.length}, ${p.obj === 'F' ? 'foundations' : 'objective ' + p.obj}</p><h1 style="font-size:30px;margin-top:2px">${esc(p.title)}</h1><div class="md">${md(p.intro)}</div>
  <div class="keys">${['Tab', ':', '(', ')', '[', ']', '{', '}', '"', '=', '_', '.', ',', '#', '!'].map(k => `<button data-act="key" data-v="${esc(k)}">${esc(k)}</button>`).join('')}</div>
  <textarea id="code" class="txt mono" rows="${Math.max(12, code.split('\n').length + 3)}" wrap="off" aria-label="Your code" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false">${esc(code)}</textarea>
  ${r ? `<div class="verdict ${r.res?.every(x => x.ok) ? 'y' : 'n'}" id="verdict" style="margin-top:14px"><b>${r.busy ? 'Running…' : r.load ? 'Python could not load' : r.res.every(x => x.ok) ? 'All tests pass' : `${r.res.filter(x => x.ok).length} of ${r.res.length} tests pass`}</b>${r.load ? '<p>Check your connection and try again.</p>' : ''}${r.err ? `<p><code>${esc(r.err)}</code></p>` : ''}${r.busy || r.load ? '' : r.res.map(x => `<p style="margin:0 0 4px">${x.ok ? '✓' : '✕'} ${esc(x.name)}${x.msg ? `<br><code>${esc(x.msg)}</code>` : ''}</p>`).join('')}${r.printed ? `<p class="sm" style="margin-top:8px">Printed: ${esc(r.printed)}</p>` : ''}</div>` : ''}
  <p style="margin-top:12px"><button class="chip" data-act="pyreset">Start again</button> <button class="chip" data-act="pyshow">${V.show ? 'Hide' : 'Show'} a solution</button></p>${V.show ? codebox(p.solution, 'One solution') : ''}</div>`; };
AFTER.py = () => { const next = C.pylabs[C.pylabs.findIndex(x => x.id === V.id) + 1], won = V.r?.res?.every(x => x.ok);
  dock.innerHTML = won && next ? `<div class="row"><button class="btn alt" data-act="pyrun">Run again</button><button class="btn" data-act="pynext" data-id="${next.id}">Next exercise</button></div>` : `<button class="btn" data-act="pyrun" ${V.r?.busy ? 'disabled' : ''}>Run the tests</button>`; };

/* ---------- progress ---------- */
SCREENS.progress = () => {
  const n = now(), r = E.readiness(C, st(), n), ex = Object.values(st().exams).filter(e => E.EXAMS[e.kind]).sort((a, b) => b.t - a.t).slice(0, 8), seen = C.questions.filter(q => st().items[q.id]?.n).length;
  const low = E.weakest(C, st(), n, 1)[0];
  return `<div class="wrap"><h1>${r.ready ? 'Ready to book' : r.score < .02 ? 'Your score starts here' : 'Not ready yet'}</h1><div class="row" style="align-items:flex-end;gap:14px"><span class="big">${pct(r.score)}</span><span style="padding-bottom:6px;flex:1">${r.ready ? 'You meet all four conditions below.' : `Biggest gain: <b>${esc(C.OBJ[low][0])}</b>`}</span></div>
  <p class="sm" style="margin-top:12px">Unseen questions count as unknown, and the score falls when you stop reviewing. It is a study guide, not a promise from Cisco.</p>
  <h2>Book when all four are true</h2><ul class="stops">${r.gate.map(g => `<li class="${g.ok ? 'done' : ''}"><div><span class="dot"></span><span class="t"><b style="${g.ok ? '' : 'color:var(--ink)'}">${g.name}</b><span>Now: ${esc(g.now)}</span></span></div></li>`).join('')}</ul>
  <h2>By exam domain</h2>${r.domains.slice(1).map(d => `<div class="c${d.n}" style="margin:0 0 18px"><div class="row sp"><b style="font-weight:600">${d.name}</b><span>${pct(d.m)}</span></div><div class="bar" style="width:${d.weight / 30 * 100}%;height:16px;border-radius:8px"><i style="width:${d.m * 100}%;border-radius:8px"></i></div></div>`).join('')}<p class="sm">The length of each bar is its weight in the exam.</p>
  <h2>So far</h2><div class="facts" style="border-top:1px solid var(--line)"><div><b>${seen}</b><span>of ${C.questions.length} questions</span></div><div><b>${Object.values(st().labs).filter(l => l.best >= .8).length}</b><span>of ${C.labs.length + Git.YARD.length + C.pylabs.length} labs</span></div><div><b>${Object.keys(st().days).length}</b><span>study days</span></div></div>
  ${ex.length ? `<h2>Exams taken</h2><div class="list">${ex.map(e => `<div><span class="t"><b>${E.EXAMS[e.kind].name}</b><span>${new Date(e.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</span></span><b style="font-weight:600">${pct(e.score)}</b></div>`).join('')}</div>` : ''}
  <h2>Settings</h2><div class="list"><button data-act="settings"><span class="t"><b>Exam date and daily time</b><span>${st().meta.examDate ? fmtDate(st().meta.examDate) : 'No date set'}, ${st().meta.minutes} min a day</span></span>${svg('go', 'go')}</button><div><span class="t"><b>Where progress is saved</b><span id="sync">${syncText()}</span></span></div>${window.Site ? Site.rows(svg) : ''}</div></div>`;
};
const fmtDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
const syncText = () => ({ saved: 'In your Claude account and on this device', waiting: 'On this device, waiting to sync', local: 'On this device only' })[Store.sync];
SCREENS.settings = () => { const m = st().meta; return `<div class="wrap">${top('')}<h1>Your plan</h1><p><label for="date"><b style="font-weight:600">Exam date</b></label></p><input id="date" type="date" class="txt" value="${esc(m.examDate)}" min="${E.dayKey(now())}"><p class="sm" style="margin-top:8px">Leave it empty if you have not booked. The lessons are spread so that you finish early enough for reviews and mock exams.</p><h2>Time each day</h2><div class="chips">${[20, 30, 45, 60, 90].map(x => `<button class="chip" data-act="mins" data-v="${x}" aria-pressed="${m.minutes === x}">${x} min</button>`).join('')}</div>
  <p>${paceText()}</p><h2>Start over</h2><p>This removes all progress${window.Site ? ' from this device' : ', on every device'}.</p><button class="btn line" data-act="reset">${V.sure ? 'Tap again to remove everything' : 'Reset progress'}</button></div>`; };
const paceText = () => { const p = E.plan(C, st(), now()); if (!p.left) return 'All lessons are done.'; const per = Math.max(p.per, Math.min(p.needPer, 6)); return `${plural(p.left, 'lesson')} left. At ${plural(per, 'lesson')} a day you finish them in about ${plural(Math.ceil(p.left / per), 'day')}.`; };
AFTER.settings = () => { dock.innerHTML = '<button class="btn" data-act="back">Save</button>'; };

/* ---------- tutor ---------- */
let T = null;
function context() {
  if (V.name === 'lesson') { const l = lesson(V.id); return { key: 'l' + V.id, what: `the lesson "${l.title}"`, text: l.screens.map(s => s.h + '\n' + s.md).join('\n'), chips: ['Explain it more simply', 'Give me a real example', 'Quiz me on this', 'Check my own explanation'] }; }
  if (V.name === 'session') { const q = item(S.ids[Math.min(S.i, S.ids.length - 1)]); return { key: q.id, what: 'this question', text: q.front ? `${q.front}\n${q.back}` : `${q.stem}\nOptions: ${JSON.stringify(q.opts.length ? q.opts : q.steps.length ? q.steps : q.pairs.length ? q.pairs : q.answers)}\nMy answer: ${JSON.stringify(S.answers[q.id] ?? null)} (index into options)\nReference explanation: ${q.why}`, chips: ['Why is my answer wrong?', 'Explain it more simply', 'Ask me a similar question'] }; }
  if (V.name === 'lab' && V.mem) { const t = M.lab.typed[M.i]; return { key: V.id + 'm' + M.i, what: `the lab "${M.lab.title}"`, text: `${M.lab.intro}\nThe student types each missing line from memory.\n${t ? `Goal of the current line: ${t.goal}\nExpected line: ${t.answer}\nThe student has typed: ${M.text || 'nothing yet'}` : 'All lines are done. Expected lines:\n' + M.lab.typed.map(x => x.answer).join('\n')}`, chips: t && !M.shown ? ['Give me a hint', 'Explain what this line does'] : ['Why is mine wrong?', 'Explain what this line does'] }; }
  if (V.name === 'lab') return { key: V.id, what: `the lab "${L.lab.title}"`, text: L.lab.intro + '\n' + L.lab.files.map(f => f.name + '\n' + f.lines.map(l => Array.isArray(l) ? l.map(p => typeof p === 'string' ? p : `[blank ${p.slot + 1}]`).join('') : l.code).join('\n')).join('\n') + '\nMy answers so far: ' + JSON.stringify(L.got), chips: ['Give me a hint', 'Explain what this file does'] };
  const p = C.pylabs.find(x => x.id === V.id); return { key: V.id, what: `the Python exercise "${p.title}"`, text: `${p.intro}\nMy code:\n${Store.read('autocor.py.' + p.id) ?? p.starter}\nTests: ${p.tests.map(t => t.expr).join('\n')}`, chips: ['Give me a hint', 'What is wrong with my code?'] };
}
function openTutor() { const c = context(); if (!T || T.key !== c.key) T = { ...c, log: [] }; else Object.assign(T, c); drawTutor(); }
function drawTutor() {
  sheet.hidden = false;
  sheet.innerHTML = `<div class="in" role="dialog" aria-modal="true" aria-label="Tutor"><div class="row sp"><h3>Ask Claude about ${esc(T.what)}</h3><button class="icon" data-act="closesheet" aria-label="Close">${svg('close')}</button></div><div class="log" id="log">${T.log.map(m => m.role === 'user' ? `<div class="me">${esc(m.content)}</div>` : `<div class="ai md">${md(m.content)}</div>`).join('')}${T.log.length ? '' : `<div class="chips">${T.chips.map(c => `<button class="chip" data-act="say" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>`}${T.err ? `<div class="note">${esc(T.err)}</div>` : ''}</div><form id="askform" class="row" style="padding-top:8px"><textarea id="ask" class="txt" rows="1" aria-label="Your question" placeholder="${T.teach ? 'Explain it in your own words' : 'Ask anything'}"></textarea><button class="btn" style="flex:0 0 78px" ${T.busy ? 'disabled' : ''}>Send</button></form><p class="sm" style="margin:8px 0 0">Claude can be wrong. If it disagrees with a lesson, check the official docs.</p></div>`;
  const l = $('#log'); l.scrollTop = l.scrollHeight; $('#ask').value = T.draft || '';
}
async function say(text) {
  if (!sample || T.busy || !text.trim()) return; const me = T;
  if (text === 'Check my own explanation') { T.teach = true; T.log.push({ role: 'assistant', content: 'Good idea. Explain the main point of this lesson in your own words, as if to a new colleague. I will tell you what is right, what is missing and what is wrong.' }); return drawTutor(); }
  T.log.push({ role: 'user', content: text }); T.busy = true; T.err = ''; T.draft = ''; const reply = { role: 'assistant', content: 'Thinking…' }; T.log.push(reply); drawTutor();
  const intro = `You are a patient, precise tutor for the Cisco 350-901 AUTOCOR v2.0 exam (CCNP Automation). The student is using a phone, so answer in under 150 words unless a code sample needs more. Use plain English and simple Markdown (no headings). If you ask a quiz question, ask one at a time and wait for the answer. If you are not sure about a command or parameter, say so and do not invent it. For a hint, do not give the whole answer. If the student explains something, say what is right, what is missing and what is wrong.\n\nThe student is looking at ${T.what}:\n---\n${T.text.slice(0, 9000)}\n---`;
  const hist = me.log.slice(0, -1).filter(m => m.content), first = hist.findIndex(m => m.role === 'user');
  const msgs = [{ role: 'user', content: intro + (first > 0 ? `\n\nYou asked the student: ${hist[0].content}` : '') + `\n\nStudent: ${hist[first].content}` }, ...hist.slice(first + 1)];
  for (let i = 1; i < msgs.length;) if (msgs[i].role === msgs[i - 1].role) { msgs[i - 1].content += '\n\n' + msgs[i].content; msgs.splice(i, 1); } else i++;
  try {
    const r = await sample(msgs, { cache: false, modelTier: 'default', onText: ({ text }) => { reply.content = text; const el = [...sheet.querySelectorAll('.ai')].pop(); if (T === me && el) { el.innerHTML = md(text); } } });
    reply.content = r.text;
  } catch (e) {
    if (e?.text) reply.content = e.text; else me.log.pop();
    me.err = e?.code === 'rate_limited' ? 'Too many questions at once. Wait a minute and try again.' : e?.code === 'not_granted' ? 'The tutor needs your permission to ask Claude.' : 'The answer did not arrive. Try again.';
  }
  me.busy = false; if (T === me && !sheet.hidden) { T.draft = $('#ask')?.value || ''; drawTutor(); }
}
function listen() {
  if (speaking) return tts.stop();
  const s = lesson(V.id).screens[V.i];
  const plain = s.md.replace(/```[\s\S]*?```/g, 'See the example on the screen.').replace(/^\|(.*)\|$/gm, (_, r) => r.split('|').map(x => x.trim()).filter(Boolean).join(': ') + '.').replace(/^!(trap|tip) /gm, (_, k) => k === 'trap' ? 'Exam trap. ' : 'Tip. ').replace(/^(- |\d+\. )/gm, '').replace(/[`*]/g, '');
  const lines = [s.h + '.', ...plain.split('\n').map(x => x.trim()).filter(Boolean)].map(t => ({ text: t.slice(0, 1900) }));
  tts.speak(lines, { language: 'en' }).catch(e => { if (e?.code === 'rate_limited') toast('Too much audio for now. Try again later.'); });
}

/* ---------- actions ---------- */
const home = () => go({ name: V.from || 'today', seg: V.fromSeg });
const from = () => ({ from: TABS.some(t => t[0] === V.name) ? V.name : V.from, fromSeg: V.name === 'practice' ? V.seg : V.fromSeg });
let origin = {};
const open = (name, o = {}) => go({ name, ...from(), ...o });
const A = {
  tab: d => go({ name: d.v }), seg: d => go({ name: 'practice', seg: d.v }), back: () => { L = L && L.checked ? null : L; if (M && M.i >= M.lab.typed.length) M = null; home(); },
  lesson: d => { const at = Store.read('autocor.at.' + d.id) || 0; if (S?.over) S = null; open('lesson', { id: d.id, i: Math.min(at, lesson(d.id).screens.length - 1) }); },
  prev: () => { V.i--; Store.write('autocor.at.' + V.id, V.i); go(V); },
  next: () => { const l = lesson(V.id); if (V.i < l.screens.length - 1) { V.i++; Store.write('autocor.at.' + V.id, V.i); return go(V); }
    finishLesson(l); Store.write('autocor.at.' + V.id, null); origin = { from: 'today' }; drill([l.obj], 6, 'Drill: ' + l.title, { then: 'lesson' }, q => !q.lesson || q.lesson === l.id); },
  testout: () => { const l = lesson(V.id); origin = from(); drill([l.obj], 6, 'Test: ' + l.title, { testout: l.id }, q => !q.lesson || q.lesson === l.id); },
  listen, tutor: openTutor, closesheet: () => { T.draft = $('#ask').value; sheet.hidden = true; }, say: d => say(d.v),
  task: d => { const t = E.plan(C, st(), now()).tasks[+d.i]; if (!t) return A.weak(); if (t.type === 'review') return A.review(); if (t.type === 'lesson') return A.lesson({ id: t.id }); origin = from(); if (t.type === 'drill') return drill([t.obj], 8, 'Drill: ' + C.OBJ[t.obj][0], {}, q => E.taught(C, st(), q)); if (t.type === 'lab') { const f = from(); openLab(t.id, t.mem); Object.assign(V, f); return; } if (t.type === 'py') return A.py({ id: t.id }); if (t.type === 'weak') return A.weak(); A.exam({ k: t.kind }); },
  review: () => { origin = from(); const mins = st().meta.minutes; const q = E.dueItems(C, st(), now()).slice(0, Math.max(10, Math.round(mins * .7))); q.length ? startSession({ mode: 'drill', title: 'Review', ids: q.map(x => x.id) }) : toast('No reviews are due'); },
  weak: () => { origin = from(); drill(E.weakest(C, st(), now()), 10, 'Weak spots'); }, obj: d => { origin = from(); drill([d.id], 10, C.OBJ[d.id][0]); },
  cards: () => { origin = from(); const n = now(); startSession({ mode: 'drill', title: 'Flashcards', ids: E.shuffle(C.cards, Math.random).sort((a, b) => (st().items[a.id]?.due || 0) - (st().items[b.id]?.due || 0)).slice(0, 20).map(c => c.id) }); },
  exam: d => Store.read('autocor.exam') ? A.resume() : open('confirm', { k: d.k }), begin: d => { origin = { from: V.from, fromSeg: V.fromSeg }; startExam(d.k); },
  resume: () => { S = running(); if (!S) return draw(); if (S.ids.some(id => !item(id))) { Store.write(slot(S), null); S = null; return draw(); } origin = { from: 'today' }; if (isExam() && now() > S.end) return finishExam(); go({ name: 'session' }); },
  quit: () => { endClock(); keep(); S = null; V.name = 'x'; go({ name: origin.from || 'today', seg: origin.fromSeg }); toast('Saved. Continue from Today.'); },
  leave: () => { S = null; go({ name: origin.from || 'today', seg: origin.fromSeg }); },
  opt: d => { const q = item(S.ids[S.i]), i = +d.i; if (q.type === 'multi') { const a = S.answers[q.id] || []; S.answers[q.id] = a.includes(i) ? a.filter(x => x !== i) : [...a, i]; } else S.answers[q.id] = i; redrawQ(); },
  step: d => { const id = S.ids[S.i], a = S.answers[id] || [], i = +d.i; S.answers[id] = a.includes(i) ? a.filter(x => x !== i) : [...a, i]; redrawQ(); },
  pair: d => { const q = item(S.ids[S.i]), a = [...(S.answers[q.id] || [])]; const at = q.pairs.findIndex((_, i) => a[i] == null); a[at] = +d.i; S.answers[q.id] = a; redrawQ(); },
  unpair: d => { const id = S.ids[S.i], a = [...(S.answers[id] || [])]; if (a[+d.i] == null) return; a[+d.i] = null; S.answers[id] = a; redrawQ(); },
  check: () => { const q = item(S.ids[S.i]); const r = E.score(q, S.answers[q.id]); S.results[q.id] = r ? 1 : 0; S.before = st().items[q.id]; if (!r) S.rated = true; record(q.id, r ? 1 : 0); redrawQ(); $('#verdict')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); },
  rate: d => { const id = S.ids[S.i]; if (+d.c < 1) { st().items[id] = E.grade(S.before, .5, now(), E.examTs(st())); Store.save('items'); } advance(); }, cont: () => advance(),
  flip: () => { S.shown = true; redrawQ(); }, card: d => { const id = S.ids[S.i]; S.results[id] = +d.c; record(id, +d.c); advance(); },
  guess: () => { const id = S.ids[S.i]; S.guess[id] = !S.guess[id]; redrawQ(); }, advance: () => { if (S.i === S.ids.length - 1) return finishExam(); S.i++; keep(); draw(); view.scrollTop = 0; },
  lab: d => { const f = from(); openLab(d.id); Object.assign(V, f); Store.write('autocor.view', V); }, slot: d => { if (L.checked) return; L.cur = +d.i; redrawLab(); }, put: d => put(d.v), typed: () => { V.typed = !V.typed; redrawLab(); if (V.typed) $('#typed').focus(); }, settyped: () => { const v = $('#typed').value.trim(); if (v) put(v); },
  labcheck: () => { L.checked = true; const n = L.lab.slots.length, r = L.lab.slots.filter((_, i) => ok(i)).length; saveLab(L.lab.id, L.shown ? 0.3 : L.tries ? Math.min(.8, r / n) : r / n); L.tries++; redrawLab(); $('#verdict').scrollIntoView({ block: 'nearest' }); },
  retry: () => { L.lab.slots.forEach((_, i) => { if (!ok(i)) delete L.got[i]; }); L.cur = L.lab.slots.findIndex((_, i) => L.got[i] == null); L.checked = false; redrawLab(); }, reveal: () => { L.shown = true; L.lab.slots.forEach((s, i) => { L.got[i] = s.answer; }); redrawLab(); $('#verdict').scrollIntoView({ block: 'nearest' }); },
  line: d => { L.got.line = +d.i; L.checked = true; saveLab(L.lab.id, L.lab.files[0].lines[+d.i].bug ? 1 : 0.2); redrawLab(); $('#verdict').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); },
  git: d => { const f = from(); openGit(d.id); Object.assign(V, f); Store.write('autocor.view', V); }, gitreset: () => { G = null; draw(); }, githint: () => { G.hint = Math.min(2, G.hint + 1); G.draft = $('#cmd').value; draw(); view.scrollTop = view.scrollHeight; }, word: d => { const c = $('#cmd'); const sp = c.value && !/[\s"]$/.test(c.value) ? ' ' : ''; c.value = /^(git|edit) /.test(d.v) ? d.v : c.value + sp + d.v; G.draft = c.value; },
  labmode: d => { const f = { from: V.from, fromSeg: V.fromSeg }; if (!!d.v === !!V.mem) return; openLab(V.id, !!d.v); Object.assign(V, f); Store.write('autocor.view', V); },
  memhint: () => { M.hint = true; memDraw(true); },
  memcheck: () => { M.text = $('#mem').value.trim(); M.res[M.i] = fits(M.lab.typed[M.i], M.text) ? (M.hint ? .5 : 1) : 0; M.shown = true; memDraw(); },
  memok: () => { M.res[M.i] = M.hint ? .5 : 1; A.memnext(); },
  memnext: () => { M.i++; M.text = ''; M.hint = M.shown = false; if (M.i === M.lab.typed.length) saveTyped(M.lab.id, M.res.reduce((a, b) => a + b, 0) / M.i); memDraw(true); if (M.i === M.lab.typed.length) $('#verdict').scrollIntoView({ block: 'nearest' }); },
  memagain: () => { M = null; go(V); },
  pynext: d => go({ name: 'py', id: d.id, from: V.from, fromSeg: V.fromSeg }),
  py: d => open('py', { id: d.id }), key: d => { const t = $('#code'), s = t.selectionStart, v = d.v === 'Tab' ? '    ' : d.v; t.setRangeText(v, s, t.selectionEnd, 'end'); t.focus(); t.dispatchEvent(new Event('input', { bubbles: true })); }, pyreset: () => { Store.write('autocor.py.' + V.id, null); V.r = null; redrawPy(); }, pyshow: () => { V.show = !V.show; V.peek = true; redrawPy(); },
  pyrun: async () => { const p = C.pylabs.find(x => x.id === V.id), me = V; V.r = { busy: true }; redrawPy(); let r; try { r = await runPy(p, Store.read('autocor.py.' + p.id) ?? p.starter); saveLab(p.id, r.res.every(x => x.ok) ? (me.peek ? .5 : 1) : r.res.filter(x => x.ok).length / r.res.length * .5); } catch { r = { load: true }; } if (V === me) { V.r = r; redrawPy(); $('#verdict')?.scrollIntoView({ block: 'nearest' }); } },
  settings: () => open('settings'), mins: d => { st().meta = { ...st().meta, minutes: +d.v, t: now() }; Store.save('meta'); redrawPy(); },
  reset: () => { if (!V.sure) { V.sure = true; return redrawPy(); } const n = now(); Store.state = E.blank(); Store.state.meta = { ...Store.state.meta, t: n, resetAt: n }; S = null; Store.write('autocor.active', null); Store.write('autocor.exam', null); C.lessons.forEach(l => Store.write('autocor.at.' + l.id, null)); C.pylabs.forEach(p => Store.write('autocor.py.' + p.id, null)); Store.save(); go({ name: 'today' }); toast('Progress removed'); },
  copy: (d, b) => { const t = b.closest('.codebox').querySelector('code').textContent; navigator.clipboard?.writeText(t).then(() => { b.textContent = 'Copied'; }, () => toast('Copy is not allowed here')); },
};
const redrawPy = () => { const y = view.scrollTop, x = $('#code')?.scrollLeft; draw(); view.scrollTop = y; if (x) $('#code').scrollLeft = x; };
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) { e.preventDefault(); A[b.dataset.act](b.dataset, b); } else if (e.target === sheet) A.closesheet(); });
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'askform') say($('#ask').value); if (e.target.id === 'gitform') { const c = $('#cmd').value.trim().replace(/[“”]/g, '"').replace(/[‘’]/g, "'"); if (!c) return; const x = G.repo.run(c); G.log.push({ cmd: c, ...x }); G.draft = ''; if (!G.won && x.ok && G.g.goal(G.repo)) { G.won = true; saveLab(G.g.id, G.hint > 1 ? .5 : 1); } const y = view.scrollTop; draw(); view.scrollTop = G.won ? view.scrollHeight : y; if (!G.won) $('#cmd').focus({ preventScroll: true }); } });
document.addEventListener('input', e => { const t = e.target;
  if (t.id === 'fill') { S.answers[S.ids[S.i]] = t.value; keep(); const b = dock.querySelector('[data-act=check]'); if (b) b.disabled = !t.value.trim(); const n = dock.querySelector('[data-act=advance]'); if (n && S.i < S.ids.length - 1) n.textContent = t.value.trim() ? 'Next' : 'Skip'; }
  if (t.id === 'code') Store.write('autocor.py.' + V.id, t.value);
  if (t.id === 'mem') M.text = t.value; if (t.id === 'cmd') G.draft = t.value; if (t.id === 'ask') T.draft = t.value;
  if (t.id === 'date') { st().meta = { ...st().meta, examDate: t.value, t: now() }; Store.save('meta'); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'fill') { e.preventDefault(); e.target.blur(); dock.querySelector('[data-act=check],[data-act=advance]')?.click(); } if (e.key === 'Enter' && e.target.id === 'mem') { e.preventDefault(); A.memcheck(); } if (e.key === 'Enter' && e.target.id === 'typed') { e.preventDefault(); A.settyped(); } if (e.key === 'Escape' && !sheet.hidden) A.closesheet(); });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.some(t => t[0] === h) && V.name !== h && V.name !== 'session') go({ name: h }); });

/* ---------- boot ---------- */
async function boot() {
  const get = async f => { const r = await fetch('content/' + f); if (!r.ok) throw new Error(f); return r.text(); };
  try {
    const [l, q, c, b, p, m, s] = await Promise.all([Promise.all([0, 1, 2, 3, 4].map(i => get(`lessons-${i}.txt`))), Promise.all([1, 2, 3, 4, 5].map(i => get(`q-${i}.txt`))), get('cards.txt'), get('labs.txt'), get('pylabs.txt'), get('typed.txt'), get('sources.txt')]);
    C = { OBJ: Parse.OBJ, DOMAINS: Parse.DOMAINS, lessons: l.flatMap(Parse.lessons), questions: [...q.flatMap(Parse.questions), ...Variants.all(Parse.OBJ)], cards: Parse.cards(c), labs: Parse.typed(m, Parse.labs(b)), pylabs: Parse.pylabs(p), src: JSON.parse(s) };
    C.byId = Object.fromEntries([...C.questions, ...C.cards].map(x => [x.id, x]));
  } catch { view.innerHTML = '<div class="wrap"><h1>The lessons did not load</h1><p>Check your connection, then open the app again.</p></div>'; return; }
  Store.onChange = kind => { if (kind === 'state' && TABS.some(t => t[0] === V.name)) redrawPy(); else if ($('#sync')) $('#sync').textContent = syncText(); };
  const h = location.hash.slice(1), old = Store.read('autocor.view'), act = running();
  let v = TABS.some(t => t[0] === h) ? { name: h } : { name: 'today' };
  if (!act && old && SCREENS[old.name] && !['session', 'confirm'].includes(old.name) && (!old.id || [...C.lessons, ...C.labs, ...C.pylabs, ...Git.YARD].some(x => x.id === old.id))) v = { ...old, r: null, sure: false };
  if (act && act.mode === 'exam' && act.ids.every(id => C.byId[id]) && !act.over) { go({ name: 'today' }); A.resume(); } else go(v);
  Store.connect();
  if (window.claude?.use) {
    claude.use('sample').then(s => { sample = s; if (s && ['lesson', 'lab', 'py'].includes(V.name)) redrawPy(); });
    claude.use('tts').then(t => { tts = t; if (!t) return; t.onState(({ state }) => { speaking = state === 'speaking'; if (V.name === 'lesson') redrawPy(); }); if (V.name === 'lesson') redrawPy(); });
  }
  window.claude?.hot?.snapshot?.(() => ({ v: 1 }));
}
boot();
}

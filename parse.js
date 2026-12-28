// Turns the plain-text files in content/ into data. No DOM here, so the tests can load it in Node.
(function (root) {
  const OBJ = {
    'F': ['Foundations', 0], 
    '1.1': ['Ansible solutions', 1], '1.2': ['Terraform solutions', 1], '1.3': ['RESTCONF with YANG', 1],
    '1.4': ['Python solutions', 1], '1.5': ['Choosing an approach', 1], '1.6': ['Consuming REST APIs', 1],
    '2.1': ['Git operations', 2], '2.2': ['Diagnosing CI/CD failures', 2], '2.3': ['Building a CI/CD pipeline', 2],
    '2.4': ['Simulation with CML', 2], '2.5': ['Docker Compose files', 2], '2.6': ['Source of truth', 2], '2.7': ['YANG to YAML and JSON', 2],
    '3.1': ['Model-driven telemetry', 3], '3.2': ['Logging strategy', 3], '3.3': ['Diagnosing from logs', 3],
    '3.4': ['Validation with pyATS', 3], '3.5': ['CA-signed certificates', 3], '3.6': ['Secure coding', 3],
    '4.1': ['AI-assisted coding', 4], '4.2': ['AI security risks', 4], '4.3': ['MCP servers with FastMCP', 4],
    '4.4': ['Conversational agents', 4], '4.5': ['Judging AI advice', 4],
  };
  const DOMAINS = [
    { n: 0, name: 'Foundations', weight: 0 },
    { n: 1, name: 'Network Automation', weight: 30 },
    { n: 2, name: 'Infrastructure as Code', weight: 30 },
    { n: 3, name: 'Operations', weight: 20 },
    { n: 4, name: 'AI in Automation', weight: 20 },
  ];

  function lessons(text) {
    return text.split(/^@@ /m).slice(1).map(chunk => {
      const lines = chunk.split('\n');
      const [id, obj, title, mins] = lines[0].split('|').map(s => s.trim());
      const why = lines[1].replace(/^~ /, '');
      const screens = [];
      let fence = false;
      for (const l of lines.slice(2)) {
        if (l.startsWith('```')) fence = !fence;
        if (!fence && l.startsWith('# ')) screens.push({ h: l.slice(2), md: '' });
        else if (screens.length) screens[screens.length - 1].md += l + '\n';
      }
      return { id, obj, title, mins: +mins, why, screens };
    });
  }

  function questions(text) {
    return text.split(/^\? /m).slice(1).map(chunk => {
      const lines = chunk.replace(/\s+$/, '').split('\n');
      const [id, level, lesson] = lines[0].split(' ');
      const [obj, num] = id.split('-');
      const q = { id, obj, lesson, level: +level, d: OBJ[obj][1], stem: '', type: 'choice', opts: [], steps: [], pairs: [], answers: [], why: '' };
      q.pool = +num >= 200 ? 'D' : +num >= 100 ? 'C' : +num >= 70 ? 'B' : +num >= 50 ? 'A' : 'P';
      let fence = false, part = 'stem';
      for (const l of lines.slice(1)) {
        if (l.startsWith('```')) fence = !fence;
        if (fence || l.startsWith('```')) { q.stem += l + '\n'; continue; }
        if (l.startsWith('@ ')) { const [k, w] = l.slice(2).split(' | '); q.src = { k: k.replace(/ \|$/, '').trim(), q: (w || '').trim() }; continue; }
        if (part === 'why') { q.why += '\n' + l; continue; }
        if (l.startsWith('! ')) { q.why = l.slice(2); part = 'why'; }
        else if (/^[+-] /.test(l)) { q.opts.push({ t: l.slice(2).replace(/\\n/g, '\n'), ok: l[0] === '+' }); part = 'body'; }
        else if (/^# /.test(l)) { q.steps.push(l.slice(2)); q.type = 'order'; part = 'body'; }
        else if (/^= /.test(l)) { q.answers = l.slice(2).split(' | ').map(s => s.trim()); q.type = 'fill'; part = 'body'; }
        else if (l.includes(' => ')) { q.pairs.push(l.split(' => ').map(s => s.trim())); q.type = 'match'; part = 'body'; }
        else q.stem += l + '\n';
      }
      q.stem = q.stem.trim();
      if (q.type === 'choice' && q.opts.filter(o => o.ok).length > 1) q.type = 'multi';
      return q;
    });
  }

  function cards(text) {
    return text.trim().split('\n').map(l => {
      const [obj, front, back, lesson] = l.split(' | ');
      return { id: 'c:' + obj + ':' + front.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40), obj, lesson, d: OBJ[obj][1], front, back };
    });
  }

  const SLOT = /\{\{((?:(?!\}\}(?!\})).)*?~~.*?)\}\}(?!\})/g;
  function labs(text) {
    return text.split(/^@@ /m).slice(1).map(chunk => {
      const lines = chunk.split('\n');
      const [id, obj, title, mins, kind] = lines[0].split('|').map(s => s.trim());
      const lab = { id, obj, d: OBJ[obj][1], title, mins: +mins, kind: kind || 'fill', intro: '', files: [], slots: [], debrief: '' };
      let file = null;
      for (const l of lines.slice(1)) {
        if (l.startsWith('```')) {
          if (file) { lab.files.push(file); file = null; }
          else { const [lang, ...name] = l.slice(3).split(' '); file = { lang, name: name.join(' '), lines: [] }; }
        } else if (file) {
          if (lab.kind === 'debug') {
            const [code, bug] = l.split(' @@ ');
            file.lines.push({ code, bug });
          } else {
            const parts = []; let last = 0;
            for (const m of l.matchAll(SLOT)) {
              parts.push(l.slice(last, m.index));
              const o = m[1].split('~~');
              parts.push({ slot: lab.slots.length }); lab.slots.push({ answer: o[0], opts: o });
              last = m.index + m[0].length;
            }
            parts.push(l.slice(last));
            file.lines.push(parts);
          }
        } else if (l.startsWith('> ')) lab.debrief += l.slice(2) + ' ';
        else if (l.trim()) lab.intro += l + ' ';
      }
      return lab;
    });
  }

  // For the mode where you type whole lines: the goal of each line that has a blank, in order, and other correct ways to write it.
  function typed(text, labs) {
    for (const chunk of text.split(/^@@ /m).slice(1)) {
      const [id, ...rows] = chunk.trim().split('\n'), lab = labs.find(l => l.id === id.trim()); let k = 0;
      lab.typed = [];
      lab.files.forEach((f, fi) => f.lines.forEach((parts, li) => {
        if (parts.length < 2) return;
        const [goal, ...also] = rows[k++].split(' || ').map(s => s.trim());
        const text = (slot) => parts.map(p => typeof p === 'string' ? p : slot(p.slot)).join('');
        lab.typed.push({ file: fi, line: li, goal, answer: text(s => lab.slots[s].answer).trim(), skeleton: text(() => '____').trim(), also });
      }));
      if (k !== rows.length) throw new Error('typed ' + id);
    }
    return labs;
  }

  function pylabs(text) {
    return text.split(/^@@ /m).slice(1).map(chunk => {
      const [head, starter, solution, tests] = chunk.split(/^--- (?:starter|solution|tests)\n/m);
      const [first, ...rest] = head.split('\n');
      const [id, obj, title, level, stage] = first.split('|').map(s => s.trim());
      return {
        id, obj, d: OBJ[obj][1], title, level, stage: +stage, intro: rest.join('\n').trim(), starter: starter.trimEnd(), solution: solution.trimEnd(),
        tests: tests.trim().split('\n').map(l => { const i = l.indexOf(' :: '); return { name: l.slice(0, i), expr: l.slice(i + 4) }; }),
      };
    });
  }

  root.Parse = { OBJ, DOMAINS, lessons, questions, cards, labs, typed, pylabs };
})(typeof window === 'undefined' ? globalThis : window);

// A small Git model: enough of the real behaviour to practise objective 2.1. Files are compared whole.
(function (root) {
  const clone = o => JSON.parse(JSON.stringify(o));
  const same = (a, b) => { const k = new Set([...Object.keys(a), ...Object.keys(b)]); return [...k].every(x => a[x] === b[x]); };

  class Repo {
    constructor() { this.commits = {}; this.order = []; this.branches = {}; this.head = { ref: 'main' }; this.index = {}; this.work = {}; this.reflog = []; this.op = null; }
    get at() { return this.head.ref ? this.branches[this.head.ref] : this.head.id; }
    tree(id) { return id ? this.commits[id].files : {}; }
    make(msg, files, parents) {
      let h = 2166136261; for (const c of msg + JSON.stringify(files) + parents.join() + this.order.length) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      const id = (h >>> 0).toString(16).padStart(8, '0').slice(0, 7);
      this.commits[id] = { id, msg, files: clone(files), parents, lane: this.head.ref || 'detached' }; this.order.push(id); return id;
    }
    move(id, why) { if (this.head.ref) this.branches[this.head.ref] = id; else this.head.id = id; this.reflog.unshift({ id, why }); }
    commit(msg, files, extra = []) { const id = this.make(msg, files, [this.at, ...extra].filter(Boolean)); this.move(id, 'commit: ' + msg); return id; }
    ref(r) {
      if (!r) throw 'fatal: a commit or branch name is needed';
      let m = r.match(/^HEAD@\{(\d+)\}$/); if (m) { const e = this.reflog[+m[1]]; if (!e) throw `fatal: log for 'HEAD' only has ${this.reflog.length} entries`; return e.id; }
      m = r.match(/^(.+?)((?:~\d*|\^)*)$/);
      let id = m[1] === 'HEAD' || m[1] === '@' ? this.at : Object.hasOwn(this.branches, m[1]) ? this.branches[m[1]] : this.order.find(c => m[1].length >= 4 && c.startsWith(m[1]));
      if (!id) throw `fatal: bad revision '${r}'`;
      for (const s of m[2].match(/~\d*|\^/g) || []) for (let i = 0; i < (s === '^' || s === '~' ? 1 : +s.slice(1)); i++) { id = this.commits[id].parents[0]; if (!id) throw `fatal: bad revision '${r}'`; }
      return id;
    }
    ancestors(id) { const s = new Set(), q = [id]; while (q.length) { const c = q.pop(); if (c && !s.has(c)) { s.add(c); q.push(...this.commits[c].parents); } } return s; }
    base(a, b) { const s = this.ancestors(a); const q = [b], seen = new Set(); while (q.length) { const c = q.shift(); if (s.has(c)) return c; if (!seen.has(c)) { seen.add(c); q.push(...this.commits[c].parents); } } return null; }
    clean() { return same(this.index, this.tree(this.at)) && same(this.work, this.index); }
    three(base, ours, theirs, label) {
      const out = {}, bad = [];
      for (const f of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
        const [b, o, t] = [base[f], ours[f], theirs[f]];
        let v; if (o === t || t === b) v = o; else if (o === b) v = t; else { bad.push(f); v = `<<<<<<< HEAD\n${o ?? ''}\n=======\n${t ?? ''}\n>>>>>>> ${label}`; }
        if (v !== undefined) out[f] = v;
      }
      return { out, bad };
    }
    apply(res, done, op) {
      this.work = clone(res.out);
      if (res.bad.length) {
        this.index = { ...clone(res.out) }; for (const f of res.bad) this.index[f] = undefined;
        this.op = { ...op, bad: [...res.bad] };
        return res.bad.map(f => `CONFLICT (content): Merge conflict in ${f}`).join('\n') + (op.type === 'merge' || op.type === 'squash' ? '\nAutomatic merge failed; fix conflicts and then commit the result.' : '\nerror: could not apply the change. Fix the conflict, then continue.');
      }
      this.index = clone(res.out); return done();
    }
    needClean(what) { if (this.op) throw `error: you have an unfinished ${this.op.type}. Commit it or use --abort.`; if (!this.clean()) throw `error: your local changes would be overwritten by ${what}. Commit or discard them first.`; }
    log() {
      const seen = this.ancestors(this.at);
      return [...this.order].reverse().filter(c => seen.has(c)).map(c => {
        const tags = Object.keys(this.branches).filter(b => this.branches[b] === c).map(b => b === this.head.ref ? 'HEAD -> ' + b : b);
        if (!this.head.ref && this.at === c) tags.unshift('HEAD');
        return `${c}${tags.length ? ' (' + tags.join(', ') + ')' : ''} ${this.commits[c].msg}`;
      }).join('\n');
    }
    status() {
      const h = this.tree(this.at), l = [this.head.ref ? 'On branch ' + this.head.ref : 'HEAD detached at ' + this.at];
      const names = o => [...new Set(Object.keys(o))];
      const staged = names({ ...h, ...this.index }).filter(f => this.index[f] !== h[f] && !(this.op?.bad || []).includes(f));
      const dirty = names({ ...this.work, ...this.index }).filter(f => this.work[f] !== this.index[f] && !(this.op?.bad || []).includes(f));
      if (this.op?.bad.length) l.push('Unmerged paths:', ...this.op.bad.map(f => '  both modified: ' + f));
      if (staged.length) l.push('Changes to be committed:', ...staged.map(f => '  ' + f));
      if (dirty.length) l.push('Changes not staged for commit:', ...dirty.map(f => '  ' + f));
      if (l.length === 1) l.push('nothing to commit, working tree clean');
      return l.join('\n');
    }
    run(line) { try { return { out: this.exec(line.trim()) || '', ok: true }; } catch (e) { if (typeof e !== 'string') throw e; return { out: e, ok: false }; } }
    exec(line) {
      const w = (line.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(s => s.replace(/^(["'])(.*)\1$/, '$2')).map(s => s.replace(/^[—–]/, '--'));
      if (w[0] === 'edit') { if (w.length < 3) throw 'Use: edit <file> <new content>'; this.work[w[1]] = w.slice(2).join(' '); return `saved ${w[1]}`; }
      if (w[0] === 'cat') { if (!(w[1] in this.work)) throw `cat: ${w[1]}: No such file`; return this.work[w[1]]; }
      if (w[0] !== 'git') throw `${w[0] || ''}: command not found. Start with git.`;
      const cmd = w[1], a = w.slice(2), flags = a.filter(x => x.startsWith('-') && x !== '--'), args = a.filter(x => !x.startsWith('-'));
      const has = (...f) => f.some(x => flags.includes(x));
      const headTree = () => this.tree(this.at);
      switch (cmd) {
        case 'status': return this.status();
        case 'log': return this.log();
        case 'reflog': return this.reflog.map((e, i) => `${e.id} HEAD@{${i}}: ${e.why}`).join('\n');
        case 'diff': { const o = Object.keys(this.work).filter(f => this.work[f] !== this.index[f]); return o.map(f => `${f}\n- ${this.index[f] ?? ''}\n+ ${this.work[f]}`).join('\n'); }
        case 'branch': {
          if (!args.length) return Object.keys(this.branches).map(b => (b === this.head.ref ? '* ' : '  ') + b).join('\n');
          if (has('-d', '-D')) { if (args[0] === this.head.ref) throw `error: cannot delete branch '${args[0]}' that you are on`; if (!this.branches[args[0]]) throw `error: branch '${args[0]}' not found`; if (has('-d') && !this.ancestors(this.at).has(this.branches[args[0]])) throw `error: the branch '${args[0]}' is not fully merged`; delete this.branches[args[0]]; return `Deleted branch ${args[0]}`; }
          if (this.branches[args[0]]) throw `fatal: a branch named '${args[0]}' already exists`;
          this.branches[args[0]] = args[1] ? this.ref(args[1]) : this.at; return '';
        }
        case 'restore': case 'checkout': case 'switch': {
          if (cmd === 'restore' || a.includes('--')) {
            if (has('--staged')) { for (const f of args) { if (headTree()[f] === undefined) delete this.index[f]; else this.index[f] = headTree()[f]; } return ''; }
            if (!args.length) throw 'fatal: you must specify a path';
            for (const f of args) { if (this.index[f] === undefined) throw `error: pathspec '${f}' did not match any file`; this.work[f] = this.index[f]; } return '';
          }
          if (has('-b', '-c')) {
            const [n, from] = args; if (!n) throw 'fatal: a branch name is needed'; if (this.branches[n]) throw `fatal: a branch named '${n}' already exists`;
            if (from) { this.needClean('checkout'); }
            const id = from ? this.ref(from) : this.at; this.branches[n] = id; this.head = { ref: n }; if (from) { this.work = clone(this.tree(id)); this.index = clone(this.tree(id)); } this.reflog.unshift({ id, why: 'checkout: moving to ' + n }); return `Switched to a new branch '${n}'`;
          }
          const t = args[0]; if (!t) throw 'fatal: where do you want to go?';
          if (cmd === 'checkout' && !this.branches[t] && this.index[t] !== undefined) { this.work[t] = this.index[t]; return 'Updated 1 path from the index'; }
          const id = this.ref(t);
          if (cmd === 'switch' && !this.branches[t] && !has('--detach')) throw `fatal: a branch is expected, got commit '${t}'`;
          this.needClean('checkout');
          this.head = this.branches[t] ? { ref: t } : { ref: null, id }; this.work = clone(this.tree(id)); this.index = clone(this.tree(id));
          this.reflog.unshift({ id, why: 'checkout: moving to ' + t });
          return this.head.ref ? `Switched to branch '${t}'` : `You are in 'detached HEAD' state at ${id}`;
        }
        case 'add': {
          const fs = args.includes('.') || has('-A') ? Object.keys(this.work) : args; if (!fs.length) throw 'Nothing specified, nothing added.';
          for (const f of fs) { if (this.work[f] === undefined) throw `fatal: pathspec '${f}' did not match any files`; if (this.work[f].includes('<<<<<<<')) throw `${f} still has conflict markers. Edit it first.`; this.index[f] = this.work[f]; if (this.op) this.op.bad = this.op.bad.filter(x => x !== f); }
          return '';
        }
        case 'commit': {
          const mi = a.findIndex(x => /^-a?m$/.test(x)); let msg = mi >= 0 ? a[mi + 1] : null;
          if (has('-am', '-a')) for (const f of Object.keys(this.index)) if (this.work[f] !== undefined) this.index[f] = this.work[f];
          if (this.op?.bad.length) throw 'error: committing is not possible because you have unmerged files.';
          if (has('--amend')) { const c = this.commits[this.at]; const id = this.make(msg || c.msg, this.index, c.parents); this.move(id, 'commit (amend): ' + (msg || c.msg)); return `[${this.head.ref || 'detached'} ${id}] ${msg || c.msg}`; }
          if (!msg) msg = this.op?.msg || this.squashMsg; if (!msg) throw 'Aborting commit: use -m "message".';
          if (!(this.op?.type === 'merge') && same(this.index, headTree())) throw 'nothing to commit, working tree clean';
          const id = this.commit(msg, this.index, this.op?.type === 'merge' ? [this.op.other] : []); this.op = null; this.squashMsg = null;
          return `[${this.head.ref || 'detached HEAD'} ${id}] ${msg}`;
        }
        case 'merge': {
          if (has('--abort')) { if (this.op?.type !== 'merge') throw 'fatal: there is no merge to abort (MERGE_HEAD missing).'; this.op = null; this.index = clone(headTree()); this.work = clone(headTree()); return ''; }
          const other = this.ref(args[0]); this.needClean('merge');
          if (this.ancestors(this.at).has(other)) return 'Already up to date.';
          const base = this.base(this.at, other);
          if (has('--squash')) {
            const r = this.three(this.tree(base), headTree(), this.tree(other), args[0]);
            const m = `Squashed commit of ${args[0]}`; return this.apply(r, () => { this.squashMsg = m; return 'Squash commit -- not updating HEAD\nAutomatic merge went well; stopped before committing as requested'; }, { type: 'squash', msg: m });
          }
          if (base === this.at && !has('--no-ff')) { this.move(other, `merge ${args[0]}: Fast-forward`); this.work = clone(this.tree(other)); this.index = clone(this.tree(other)); return 'Fast-forward'; }
          if (has('--ff-only')) throw 'fatal: Not possible to fast-forward, aborting.';
          const msg = `Merge branch '${args[0]}'`;
          return this.apply(this.three(this.tree(base), headTree(), this.tree(other), args[0]), () => { this.commit(msg, this.index, [other]); return "Merge made by the 'ort' strategy."; }, { type: 'merge', other, msg });
        }
        case 'cherry-pick': case 'revert': {
          const mi = a.indexOf('-m'); const names = a.filter((x, i) => !x.startsWith('-') && (mi < 0 || i !== mi + 1));
          if (has('--abort')) { this.op = null; this.index = clone(headTree()); this.work = clone(headTree()); return ''; }
          if (has('--continue')) { if (!this.op) throw `error: no ${cmd} in progress`; return this.exec('git commit'); }
          const id = this.ref(names[0]); const c = this.commits[id]; this.needClean(cmd);
          if (c.parents.length > 1 && mi < 0) throw `error: commit ${id} is a merge but no -m option was given.`;
          const parent = c.parents[mi >= 0 ? +a[mi + 1] - 1 : 0];
          const pick = cmd === 'cherry-pick'; const msg = pick ? c.msg : `Revert "${c.msg}"`;
          const r = this.three(pick ? this.tree(parent) : c.files, headTree(), pick ? c.files : this.tree(parent), id);
          return this.apply(r, () => { if (same(r.out, headTree())) return 'The change is already here, so there is nothing to commit.'; const n = this.commit(msg, this.index); return `[${this.head.ref || 'detached HEAD'} ${n}] ${msg}`; }, { type: cmd, msg });
        }
        case 'reset': {
          const mode = has('--hard') ? 'hard' : has('--soft') ? 'soft' : 'mixed';
          if (args[0] && args[0] !== 'HEAD' && this.work[args[0]] !== undefined && !this.branches[args[0]]) { this.index[args[0]] = headTree()[args[0]]; return ''; }
          const id = this.ref(args[0] || 'HEAD'); this.move(id, 'reset: moving to ' + (args[0] || 'HEAD')); this.op = null; this.squashMsg = null;
          if (mode !== 'soft') this.index = clone(this.tree(id)); if (mode === 'hard') this.work = clone(this.tree(id));
          return mode === 'hard' ? `HEAD is now at ${id} ${this.commits[id].msg}` : '';
        }
        case 'push': return has('--force', '-f') ? '' : 'Everything up-to-date';
        case undefined: throw 'usage: git <command>';
        default: throw `git: '${cmd}' is not part of this practice yard. Try: merge, cherry-pick, reset, checkout, revert.`;
      }
    }
  }
  function build(steps) { const r = new Repo(); for (const s of steps) { const x = r.run(s); if (!x.ok) throw new Error(s + ': ' + x.out); } r.reflog = r.reflog.slice(0, 12); return r; }
  const msgs = (r, b) => { const s = r.ancestors(r.branches[b]); return r.order.filter(c => s.has(c)).map(c => r.commits[c].msg); };
  const tip = (r, b) => r.commits[r.branches[b]];
  const idOf = (r, msg) => r.order.find(c => r.commits[c].msg === msg);

  const BASE = ['edit vlans.yml vlan-10', 'git add .', 'git commit -m "Base VLANs"'];
  const YARD = [
    { id: 'G1', title: 'Squash a messy branch', text: 'Branch `feature` has three small commits. Bring them into `main` as **one** commit with a single parent.',
      setup: [...BASE, 'git switch -c feature', 'edit voice.yml v1', 'git add .', 'git commit -m "wip"', 'edit voice.yml v2', 'git commit -am "typo"', 'edit voice.yml v3', 'git commit -am "done"', 'git switch main'],
      goal: r => r.clean() && tip(r, 'main').files['voice.yml'] === 'v3' && tip(r, 'main').parents.length === 1 && !msgs(r, 'main').includes('wip'),
      solution: ['git merge --squash feature', 'git commit -m "Add voice VLAN"'], hint: 'Squash stages the changes. One more command records them.' },
    { id: 'G2', title: 'Take only the fix', text: 'Branch `develop` has a security fix called "Fix ACL" between two unfinished features. You are on `release`. Bring over **only the fix**.',
      setup: [...BASE, 'git branch release', 'git switch -c develop', 'edit bgp.yml draft', 'git add .', 'git commit -m "Start BGP"', 'edit acl.yml deny-any', 'git add .', 'git commit -m "Fix ACL"', 'edit qos.yml draft', 'git add .', 'git commit -m "Start QoS"', 'git switch release'],
      goal: r => tip(r, 'release').files['acl.yml'] === 'deny-any' && !tip(r, 'release').files['bgp.yml'] && !tip(r, 'release').files['qos.yml'],
      solution: r => ['git cherry-pick ' + idOf(r, 'Fix ACL')], hint: 'Find the hash in the graph and use cherry-pick.' },
    { id: 'G3', title: 'Undo on a shared branch', text: '"Open firewall" broke production. Your colleagues have already pulled `main`, and there is a good commit after it. Undo it **without rewriting history**.',
      setup: [...BASE, 'edit fw.yml closed', 'git add .', 'git commit -m "Add firewall"', 'edit fw.yml open', 'git commit -am "Open firewall"', 'edit ntp.yml ok', 'git add .', 'git commit -m "Add NTP"'],
      goal: r => tip(r, 'main').files['fw.yml'] === 'closed' && tip(r, 'main').files['ntp.yml'] === 'ok' && msgs(r, 'main').includes('Open firewall') && r.clean(),
      solution: r => ['git revert ' + idOf(r, 'Open firewall')], hint: 'Revert adds a new commit that does the opposite.' },
    { id: 'G4', title: 'Undo, but keep the work', text: 'You committed "Add OSPF" too early on your private branch. Remove the **commit** but keep the change **staged**.',
      setup: [...BASE, 'git switch -c mine', 'edit ospf.yml area-0', 'git add .', 'git commit -m "Add OSPF"'],
      goal: r => tip(r, 'mine').msg === 'Base VLANs' && r.index['ospf.yml'] === 'area-0' && r.work['ospf.yml'] === 'area-0',
      solution: ['git reset --soft HEAD~1'], hint: 'One of the three reset modes leaves the index alone.' },
    { id: 'G5', title: 'Resolve a conflict', text: 'Merge `feature` into `main`. Both changed `mtu.yml`. The correct final value is `9000`. Finish the merge.',
      setup: ['edit mtu.yml 1500', 'git add .', 'git commit -m "Default MTU"', 'git switch -c feature', 'edit mtu.yml 9000', 'git commit -am "Jumbo frames"', 'git switch main', 'edit mtu.yml 1400', 'git commit -am "Tunnel MTU"'],
      goal: r => !r.op && r.clean() && tip(r, 'main').files['mtu.yml'] === '9000' && tip(r, 'main').parents.length === 2,
      solution: ['git merge feature', 'edit mtu.yml 9000', 'git add mtu.yml', 'git commit'], hint: 'Merge, then `edit mtu.yml 9000`, then add and commit.' },
    { id: 'G6', title: 'Rescue lost commits', text: 'Somebody ran `git reset --hard` and the commit "Add telemetry" has disappeared from `main`. Bring it back.',
      setup: [...BASE, 'edit mdt.yml sub-101', 'git add .', 'git commit -m "Add telemetry"', 'git reset --hard HEAD~1'],
      goal: r => msgs(r, 'main').includes('Add telemetry') && r.clean(),
      solution: ['git reflog', 'git reset --hard HEAD@{1}'], hint: 'The reflog remembers every place HEAD has been.' },
    { id: 'G7', title: 'Leave detached HEAD safely', text: 'You checked out an old commit and committed a fix there. It belongs to no branch. Keep it on a new branch called `hotfix`.',
      setup: [...BASE, 'edit a.yml 1', 'git add .', 'git commit -m "Next change"', 'git checkout HEAD~1', 'edit fix.yml ok', 'git add .', 'git commit -m "Emergency fix"'],
      goal: r => !!r.branches.hotfix && msgs(r, 'hotfix').includes('Emergency fix'),
      solution: ['git switch -c hotfix'], hint: 'Create a branch from where you are now.' },
  ];
  root.Git = { Repo, build, YARD };
})(typeof window === 'undefined' ? globalThis : window);

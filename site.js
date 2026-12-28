// Runs only on the standalone site (GitHub Pages). It supplies what the Claude artifact gets from its host:
// read-aloud through the phone's own voice, backup and restore of progress, and offline use.
(function () {
  const speech = window.speechSynthesis;
  let notify = () => {}, run = 0;
  const tts = speech && {
    onState(f) { notify = f; f({ state: 'idle' }); },
    async speak(lines, { language }) {
      const mine = ++run; speech.cancel(); notify({ state: 'speaking' });
      lines.forEach((l, i) => {
        const u = new SpeechSynthesisUtterance(l.text); u.lang = language === 'en' ? 'en-US' : language;
        u.onerror = () => { if (mine === run) this.stop(); };
        if (i === lines.length - 1) u.onend = () => { if (mine === run) this.stop(); };
        speech.speak(u);
      });
    },
    stop() { run++; speech.cancel(); notify({ state: 'idle' }); },
  };
  // No database and no tutor here: the app hides the tutor and keeps progress in localStorage.
  window.claude = { use: async name => (name === 'tts' && tts) || null };

  const toast = t => { const e = document.querySelector('#toast'); e.textContent = t; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), 3500); };
  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json', hidden: true, id: 'restorefile' });
  document.body.append(picker);

  async function backup() {
    const name = `autocor-progress-${Engine.dayKey(Date.now())}.json`;
    const file = new File([JSON.stringify({ app: 'autocor', v: 1, state: Store.state })], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  const plain = x => x && typeof x === 'object' && !Array.isArray(x);
  picker.onchange = async () => {
    const f = picker.files[0]; picker.value = ''; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app !== 'autocor' || d.v !== 1 || !plain(d.state) || !['items', 'lessons', 'labs', 'exams', 'days', 'meta'].every(k => plain(d.state[k]))) throw 0;
      Store.state = Engine.merge(Store.state, d.state); Store.save();
    } catch { return toast('That file is not a progress backup'); }
    Store.onChange('state'); toast('Progress restored');
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-site]'); if (b) b.dataset.site === 'backup' ? backup() : picker.click(); });

  window.Site = {
    rows: svg => `<button data-site="backup"><span class="t"><b>Back up progress</b><span>Save a file you can move to another device</span></span>${svg('go', 'go')}</button><button data-site="restore"><span class="t"><b>Restore progress</b><span>Adds a backup to what is on this device</span></span>${svg('go', 'go')}</button>`,
  };
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

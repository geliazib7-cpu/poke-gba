(function () {
  const $ = (s) => document.querySelector(s);
  let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600); }
  const name = (n) => n.replace(/\.(gba|zip|7z)$/i, '');
  function openDB(n, store) {
    return new Promise((res, rej) => {
      const r = indexedDB.open(n, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(store)) r.result.createObjectStore(store, store === 'games' ? { keyPath: 'id' } : undefined); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  const run = (db, store, mode, fn) => new Promise((res, rej) => { const t = db.transaction(store, mode); const rq = fn(t.objectStore(store)); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); });
  let gdb, sdb, games = [], M = null, cur = 1, run_ = false, saveTimer = null;
  const files = { 1: null, 2: null }; // .sav importados
  const speeds = [1, 2, 3];

  async function init() {
    $('#home').onclick = () => { location.href = 'index.html'; };
    if (!window.crossOriginIsolated) $('#msg').textContent = 'Aviso: esta ventana no está aislada; el modo cable podría no arrancar.';
    gdb = await openDB('poke-gba', 'games'); sdb = await openDB('poke-gba-link', 'sav');
    games = (await run(gdb, 'games', 'readonly', (s) => s.getAll())) || [];
    games = games.filter((g) => /\.gba$/i.test(g.name)).sort((a, b) => (b.last || 0) - (a.last || 0));
    for (const k of [1, 2]) {
      const sel = $('#g' + k);
      sel.innerHTML = games.map((g) => `<option value="${g.id}">${name(g.name).replace(/</g, '&lt;')}</option>`).join('');
      if (games[k - 1]) sel.value = games[k - 1].id; else if (games[0]) sel.value = games[0].id;
      $('#s' + k).onchange = (e) => { const f = e.target.files[0]; files[k] = f || null; $('#n' + k).textContent = f ? f.name : ''; };
    }
    if (!games.length) { $('#msg').textContent = 'Primero abre tus juegos .gba en la pantalla principal (con «Abrir juego») para que aparezcan aquí.'; $('#go').disabled = true; }
    $('#go').onclick = start;
  }

  async function loadMgba() {
    if (M) return M;
    const mod = await import('./link/mgba.wrapper.js');
    M = await mod.default({ canvas: $('#lk-canvas') });
    await M.FSInit();
    return M;
  }

  const P = { 1: { rom: '/data/games/link1.gba', sav: '/data/saves/link1.sav' }, 2: { rom: '/data/games/link2.gba', sav: '/data/saves/link2.sav' } };
  const ids = { 1: null, 2: null };

  async function start() {
    $('#go').disabled = true; $('#msg').textContent = 'Preparando…';
    try {
      const m = await loadMgba();
      for (const k of [1, 2]) {
        const id = $('#g' + k).value; ids[k] = id;
        const rec = games.find((g) => g.id === id);
        const rom = new Uint8Array(await rec.blob.arrayBuffer());
        try { m.FS.unlink(P[k].rom); } catch (e) { /* nada */ }
        try { m.FS.unlink(P[k].sav); } catch (e) { /* nada */ }
        m.FS.writeFile(P[k].rom, rom);
        let sav = null;
        if (files[k]) sav = new Uint8Array(await files[k].arrayBuffer());
        else sav = await run(sdb, 'sav', 'readonly', (s) => s.get('sav-' + id + '-' + k)).catch(() => null);
        if (sav && sav.length) m.FS.writeFile(P[k].sav, sav instanceof Uint8Array ? sav : new Uint8Array(sav));
      }
      const ok = m.linkLocalStartSession({ player1: { romPath: P[1].rom, savePath: P[1].sav }, player2: { romPath: P[2].rom, savePath: P[2].sav } });
      if (!ok) throw new Error('El cable no pudo arrancar (revisa que sean .gba válidos).');
      $('#lk-setup').hidden = true; $('#lk-stage').hidden = false; run_ = true;
      setActive(1); setSpeed(1);
      saveTimer = setInterval(persist, 8000);
    } catch (e) {
      $('#msg').textContent = 'No se pudo: ' + (e && e.message || e); $('#go').disabled = false;
    }
  }

  function readSav(k) { try { return M.FS.readFile(P[k].sav); } catch (e) { return null; } }
  async function persist() {
    if (!M || !run_) return;
    for (const k of [1, 2]) { const b = readSav(k); if (b && b.length) await run(sdb, 'sav', 'readwrite', (s) => s.put(new Uint8Array(b), 'sav-' + ids[k] + '-' + k)).catch(() => {}); }
  }
  function setActive(k) { cur = k; try { M.linkLocalSetActivePlayer(k); } catch (e) { /* nada */ } $('#who').textContent = 'Jugador ' + k + ' · ' + name((games.find((g) => g.id === ids[k]) || { name: '' }).name); }
  function setSpeed(n) { try { M.setFastForwardMultiplier(n); } catch (e) { /* nada */ } document.querySelectorAll('.spd button').forEach((b) => b.classList.toggle('on', +b.dataset.s === n)); }
  function dl(k) { const b = readSav(k); if (!b) { toast('Ese juego todavía no tiene guardado.'); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b])); a.download = 'Jugador' + k + '-' + name((games.find((g) => g.id === ids[k]) || { name: 'juego' }).name) + '.sav'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  async function exit() { clearInterval(saveTimer); await persist(); try { M.linkLocalStopSession(); } catch (e) { /* nada */ } run_ = false; location.href = 'index.html'; }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'lk-sw') setActive(cur === 1 ? 2 : 1);
    else if (b.id === 'lk-back') exit();
    else if (b.id === 'lk-d1') dl(1); else if (b.id === 'lk-d2') dl(2);
    else if (b.id === 'lk-padtoggle') $('#lk-stage #pad').classList.toggle('off');
    else if (b.closest('.spd') && run_) setSpeed(+b.dataset.s);
  });
  const KEYS = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', x: 'A', X: 'A', z: 'B', Z: 'B', a: 'L', A: 'L', s: 'R', S: 'R', Enter: 'Start', Shift: 'Select' };
  document.addEventListener('keydown', (e) => {
    if (!run_) return;
    if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); setActive(cur === 1 ? 2 : 1); return; }
    if (e.key === 'Tab') { e.preventDefault(); const i = speeds.indexOf(+(document.querySelector('.spd .on') || { dataset: { s: 1 } }).dataset.s); setSpeed(speeds[(i + 1) % 3]); return; }
    const n = KEYS[e.key]; if (n && !e.repeat) { e.preventDefault(); try { M.buttonPress(n); } catch (er) { /* nada */ } }
  });
  document.addEventListener('keyup', (e) => { if (!run_) return; const n = KEYS[e.key]; if (n) { try { M.buttonUnpress(n); } catch (er) { /* nada */ } } });
  document.querySelectorAll('#lk-stage #pad button').forEach((b) => {
    const n = b.dataset.n;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); try { M.buttonPress(n); } catch (er) { /* nada */ } });
    const up = () => { try { M.buttonUnpress(n); } catch (er) { /* nada */ } };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  });
  window.addEventListener('beforeunload', () => { try { persist(); } catch (e) { /* nada */ } });
  init();
  window.__lk = { start, get M() { return M; } };
})();

(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  let toastT = 0;
  function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600); }

  /* ---- juegos recientes (se guardan en este equipo) ---- */
  function db() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('poke-gba', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function tx(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => { const t = d.transaction('games', mode); const out = fn(t.objectStore('games')); t.oncomplete = () => res(out.result); t.onerror = () => rej(t.error); });
  }
  const all = () => tx('readonly', (s) => s.getAll());
  const get = (id) => tx('readonly', (s) => s.get(id));
  const put = (r) => tx('readwrite', (s) => s.put(r));
  const del = (id) => tx('readwrite', (s) => s.delete(id));

  async function renderRecent() {
    const list = (await all().catch(() => [])).sort((a, b) => b.last - a.last);
    const box = $('#recent'); box.innerHTML = ''; $('#empty').hidden = list.length > 0;
    list.forEach((g) => {
      const el = document.createElement('div'); el.className = 'game';
      const mb = (g.blob.size / 1048576).toFixed(1);
      el.innerHTML = '<div class="n"></div><div class="s">' + mb + ' MB</div><button title="Quitar de la lista" aria-label="Quitar">🗑</button>';
      el.querySelector('.n').textContent = g.name.replace(/\.(gba|zip|7z)$/i, '');
      el.addEventListener('click', (ev) => { if (ev.target.tagName === 'BUTTON') return; launch(g.id); });
      el.querySelector('button').addEventListener('click', async () => { if (confirm('¿Quitar este juego de la lista? (tu archivo original no se borra)')) { await del(g.id); renderRecent(); } });
      box.appendChild(el);
    });
  }

  /* ---- arranque del emulador (EmulatorJS + mGBA) ---- */
  // Para cambiar de juego se recarga la ventana: el emulador queda limpio.
  async function launch(id) { try { sessionStorage.setItem('pg-launch', id); } catch (e) { /* nada */ } location.reload(); }

  async function startEmulator(rec) {
    $('#home').hidden = true; $('#stage').hidden = false;
    const file = new File([rec.blob], rec.name, { type: 'application/octet-stream' });
    window.EJS_player = '#game';
    window.EJS_core = 'gba';
    window.EJS_gameUrl = file;
    window.EJS_gameName = rec.name.replace(/\.(gba|zip|7z)$/i, '');
    window.EJS_pathtodata = 'emu/';
    window.EJS_startOnLoaded = true;
    window.EJS_threads = false;
    window.EJS_language = 'es-ES';
    window.EJS_color = '#8b5cf6';
    window.EJS_volume = 0.8;
    window.EJS_defaultOptions = { 'save-state-location': 'browser' };
    const s = document.createElement('script'); s.src = 'emu/loader.js';
    s.onerror = () => toast('No pude cargar el emulador.');
    document.body.appendChild(s);
    rec.last = Date.now(); put(rec).catch(() => {});
  }

  async function openFile(f) {
    if (!f) return;
    if (!/\.(gba|zip|7z)$/i.test(f.name)) { toast('Ese archivo no parece ser un juego de GBA (.gba).'); return; }
    const id = f.name + '|' + f.size;
    await put({ id, name: f.name, blob: f, last: Date.now() });
    launch(id);
  }
  $('#file').addEventListener('change', (ev) => { const f = ev.target.files[0]; ev.target.value = ''; openFile(f); });
  document.addEventListener('dragover', (ev) => { ev.preventDefault(); document.body.classList.add('dragging'); });
  document.addEventListener('dragleave', () => document.body.classList.remove('dragging'));
  document.addEventListener('drop', (ev) => { ev.preventDefault(); document.body.classList.remove('dragging'); const f = ev.dataTransfer.files[0]; if ($('#stage').hidden) openFile(f); });
  $('#back').addEventListener('click', () => { try { sessionStorage.removeItem('pg-launch'); } catch (e) { /* nada */ } location.reload(); });
  document.addEventListener('keydown', (ev) => {
    if ((ev.key === 'f' || ev.key === 'F') && !$('#stage').hidden && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
      ev.preventDefault();
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
    }
  });

  (async function init() {
    let id = null; try { id = sessionStorage.getItem('pg-launch'); sessionStorage.removeItem('pg-launch'); } catch (e) { /* nada */ }
    if (id) { const rec = await get(id).catch(() => null); if (rec) { startEmulator(rec); return; } }
    renderRecent();
  })();
})();

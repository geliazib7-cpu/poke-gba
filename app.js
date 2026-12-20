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

  let pickCoverFor = null;
  $('#cover').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; ev.target.value = '';
    if (!f || !pickCoverFor || !/^image\//.test(f.type)) { if (f) toast('Elige una imagen (JPG o PNG).'); return; }
    pickCoverFor.cover = f; await put(pickCoverFor); pickCoverFor = null; renderRecent(); toast('Portada guardada');
  });
  async function renderRecent() {
    const list = (await all().catch(() => [])).sort((a, b) => b.last - a.last);
    const box = $('#recent'); box.innerHTML = ''; $('#empty').hidden = list.length > 0;
    list.forEach((g) => {
      const el = document.createElement('div'); el.className = 'game';
      const mb = (g.blob.size / 1048576).toFixed(1);
      const img = g.cover || g.thumb;
      el.innerHTML = (img ? '<img class="cv" alt="">' : '<div class="cv none">🎮</div>') + '<div class="n"></div><div class="s">' + mb + ' MB</div><button class="pic" title="Elegir portada" aria-label="Portada">🖼</button><button class="rm" title="Quitar de la lista" aria-label="Quitar">🗑</button>';
      if (img) { const im = el.querySelector('img.cv'); const u = URL.createObjectURL(img); im.src = u; im.onload = () => URL.revokeObjectURL(u); }
      el.querySelector('.n').textContent = g.name.replace(/\.(gba|zip|7z)$/i, '');
      el.addEventListener('click', (ev) => { if (ev.target.tagName === 'BUTTON') return; launch(g.id); });
      el.querySelector('button.pic').addEventListener('click', () => { pickCoverFor = g; $('#cover').click(); });
      el.querySelector('button.rm').addEventListener('click', async () => { if (confirm('¿Quitar este juego de la lista? (tu archivo original no se borra)')) { await del(g.id); renderRecent(); } });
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
    curRec = rec;
    setTimeout(captureThumb, 25000);
    setInterval(captureThumb, 90000);
  }
  let curRec = null;
  // Guarda una captura del juego como miniatura para la lista de recientes
  function captureThumb() {
    return new Promise((resolve) => {
      const e = window.EJS_emulator; if (!e || !curRec || !e.started) { resolve(); return; }
      let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
      setTimeout(fin, 1500);
      try {
        e.screenshot((blob) => { if (blob && blob.size > 500) { curRec.thumb = blob; put(curRec).then(fin, fin); } else fin(); });
      } catch (err) { fin(); }
    });
  }
  window.__pgCapture = captureThumb;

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
  $('#back').addEventListener('click', async () => { await captureThumb(); try { sessionStorage.removeItem('pg-launch'); } catch (e) { /* nada */ } location.reload(); });
  // Si estás escribiendo (por ejemplo un código de trucos), las teclas no deben activar atajos
  function typing(ev) { const t = ev.target; return !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable); }
  document.addEventListener('keydown', (ev) => {
    if (typing(ev)) return;
    if ((ev.key === 'f' || ev.key === 'F') && !$('#stage').hidden && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
      ev.preventDefault();
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
    }
  });

  /* ---- botones en pantalla (ratón o dedo) y velocidad ---- */
  function gm() { return window.EJS_emulator && window.EJS_emulator.gameManager; }
  function press(k, v) { const g = gm(); if (g) { try { g.simulateInput(0, k, v); } catch (e) { /* nada */ } } }
  document.querySelectorAll('#pad button').forEach((b) => {
    const k = parseInt(b.dataset.k, 10);
    const up = () => { if (b.classList.contains('down')) { b.classList.remove('down'); press(k, 0); } };
    b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch (e) { /* nada */ } b.classList.add('down'); press(k, 1); });
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (ev) => ev.preventDefault());
  });
  let padOn = true; try { padOn = localStorage.getItem('pg-pad') !== '0'; } catch (e) { /* nada */ }
  const applyPad = () => { $('#pad').classList.toggle('off', !padOn); };
  applyPad();
  $('#padtoggle').addEventListener('click', () => { padOn = !padOn; try { localStorage.setItem('pg-pad', padOn ? '1' : '0'); } catch (e) { /* nada */ } applyPad(); });

  let speed = 1;
  function setSpeed(n) {
    const e = window.EJS_emulator, g = gm(); if (!e || !g) { toast('Espera a que cargue el juego'); return; }
    speed = n;
    try {
      if (n <= 1) { e.isFastForward = false; g.toggleFastForward(0); }
      else { g.toggleFastForward(0); g.setFastForwardRatio(n); setTimeout(() => { e.isFastForward = true; g.toggleFastForward(1); }, 20); }
    } catch (err) { console.error(err); }
    document.querySelectorAll('.spd button').forEach((b) => b.classList.toggle('on', parseInt(b.dataset.s, 10) === n));
    toast('Velocidad ' + n + '×');
  }
  document.querySelectorAll('.spd button').forEach((b) => b.addEventListener('click', () => setSpeed(parseInt(b.dataset.s, 10))));
  document.addEventListener('keydown', (ev) => {
    if (typing(ev)) return;
    if (ev.key === 'Tab' && !$('#stage').hidden) { ev.preventDefault(); setSpeed(speed >= 3 ? 1 : speed + 1); }
  });

  /* ---- mis trucos: lista propia (encender / apagar / editar / borrar) sobre los trucos del emulador ---- */
  let chEdit = -1;
  const chE = () => window.EJS_emulator;
  function chApply() { const e = chE(); if (!e) return; try { e.updateCheatUI(); e.saveSettings(); } catch (err) { console.error(err); } }
  function chRender() {
    const e = chE(); const box = $('#ch-list'); box.innerHTML = '';
    if (!e || !e.cheats) { box.textContent = 'Espera a que cargue el juego.'; return; }
    if (!e.cheats.length) { box.innerHTML = '<p class="hint">Todavía no tienes trucos. Agrega uno abajo.</p>'; }
    e.cheats.forEach((c, i) => {
      const row = document.createElement('div'); row.className = 'ch-row';
      row.innerHTML = '<input type="checkbox"><div class="tx"><b></b><code></code></div><button class="ed" title="Editar">✏</button><button class="rm" title="Borrar">🗑</button>';
      row.querySelector('input').checked = !!c.checked;
      row.querySelector('b').textContent = c.desc; row.querySelector('code').textContent = c.code;
      row.querySelector('input').addEventListener('change', (ev) => { c.checked = ev.target.checked; chApply(); toast(c.checked ? 'Truco encendido: ' + c.desc : 'Truco apagado: ' + c.desc); });
      row.querySelector('.ed').addEventListener('click', () => { chEdit = i; $('#ch-name').value = c.desc; $('#ch-code').value = c.code.replace(/\+/g, '\n'); $('#ch-save').textContent = 'Guardar cambios'; $('#ch-cancel').hidden = false; });
      row.querySelector('.rm').addEventListener('click', () => { if (!confirm('¿Borrar el truco «' + c.desc + '»?')) return; c.checked = false; chApply(); e.cheats.splice(i, 1); chApply(); chReset(); chRender(); });
      box.appendChild(row);
    });
  }
  function chReset() { chEdit = -1; $('#ch-name').value = ''; $('#ch-code').value = ''; $('#ch-save').textContent = 'Agregar'; $('#ch-cancel').hidden = true; }
  $('#cheatbtn').addEventListener('click', () => { $('#ch-panel').hidden = false; chReset(); chRender(); });
  $('#ch-close').addEventListener('click', () => { $('#ch-panel').hidden = true; });
  $('#ch-cancel').addEventListener('click', chReset);
  $('#ch-off').addEventListener('click', () => { const e = chE(); if (!e) return; e.cheats.forEach((c) => { c.checked = false; }); chApply(); chRender(); toast('Todos los trucos apagados'); });
  $('#ch-save').addEventListener('click', () => {
    const e = chE(); if (!e) return;
    const name = $('#ch-name').value.trim(); const code = $('#ch-code').value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join('+');
    if (!name || !code) { toast('Escribe el nombre y el código.'); return; }
    if (chEdit >= 0 && e.cheats[chEdit]) { const c = e.cheats[chEdit]; c.desc = name; c.code = code; }
    else e.cheats.push({ desc: name, code, checked: false });
    chApply(); chReset(); chRender();
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('#ch-panel').hidden) $('#ch-panel').hidden = true; });

  (async function init() {
    let id = null; try { id = sessionStorage.getItem('pg-launch'); sessionStorage.removeItem('pg-launch'); } catch (e) { /* nada */ }
    if (id) { const rec = await get(id).catch(() => null); if (rec) { startEmulator(rec); return; } }
    renderRecent();
  })();
})();

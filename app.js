(() => {
  const VAULT_KEY = 'forge_encrypted_vault_v1';
  const DB_NAME = 'forge-preview-db';
  const STORE_NAME = 'files';

  const DEFAULT_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>FORGE Pulse</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <header class="topbar">
      <span class="badge">LIVE DEVICE</span>
      <span id="clock" class="mono">09:41</span>
    </header>
    <section class="hero">
      <div class="ring"></div>
      <h1>FORGE<br/>MOBILE</h1>
      <p>Compiled from pure HTML, CSS &amp; JavaScript into a native signed Android APK.</p>
      <button id="pingBtn" class="btn">TEST INTERACTION</button>
      <div id="status" class="status mono">READY // 0 TAPS</div>
    </section>
  </main>
  <script src="app.js"></script>
</body>
</html>`;

  const DEFAULT_CSS = `:root { --bg: #f3f5f8; --ink: #121418; --blue: #0057ff; --orange: #ff5500; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--bg); color: var(--ink); min-height: 100vh;
  display: flex; padding: env(safe-area-inset-top) 20px env(safe-area-inset-bottom);
}
.shell { width: 100%; display: flex; flex-direction: column; justify-content: space-between; padding: 24px 0; }
.topbar { display: flex; justify-content: space-between; align-items: center; }
.badge { background: var(--ink); color: #fff; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; padding: 6px 10px; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #555e6d; }
.hero { display: flex; flex-direction: column; gap: 18px; }
.ring { width: 48px; height: 48px; border: 4px solid var(--blue); border-top-color: var(--orange); border-radius: 50%; animation: spin 3s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
h1 { font-size: 42px; line-height: 0.96; letter-spacing: -0.03em; font-weight: 800; }
p { font-size: 15px; line-height: 1.5; color: #4b5463; }
.btn { margin-top: 8px; background: var(--blue); color: #fff; border: none; padding: 16px 20px; font-size: 13px; font-weight: 700; letter-spacing: 0.08em; cursor: pointer; }
.btn:active { transform: scale(0.97); background: var(--orange); }
.status { padding-top: 8px; border-top: 1px solid #d7dce4; }`;

  const DEFAULT_JS = `let taps = 0;
const btn = document.getElementById('pingBtn');
const status = document.getElementById('status');
const clock = document.getElementById('clock');
function updateClock() { clock.textContent = new Date().toTimeString().slice(0, 5); }
updateClock();
setInterval(updateClock, 15000);
btn.addEventListener('click', () => {
  taps += 1;
  status.textContent = 'NATIVE SIGNAL // ' + taps + (taps === 1 ? ' TAP' : ' TAPS');
});`;

  const state = { repo: '', token: '', files: new Map(), activeFile: 'index.html', dirty: false, iconPngBytes: null, building: false, syncTimer: null, swReady: false };
  const els = {
    authGate: document.getElementById('authGate'), setupForm: document.getElementById('setupForm'), unlockForm: document.getElementById('unlockForm'),
    repoInput: document.getElementById('repoInput'), tokenInput: document.getElementById('tokenInput'), setupPassInput: document.getElementById('setupPassInput'),
    unlockPassInput: document.getElementById('unlockPassInput'), resetVaultBtn: document.getElementById('resetVaultBtn'), authError: document.getElementById('authError'),
    appShell: document.getElementById('appShell'), repoBadge: document.getElementById('repoBadge'), logoutBtn: document.getElementById('logoutBtn'),
    dropzone: document.getElementById('dropzone'), projectUploadInput: document.getElementById('projectUploadInput'), loadDemoBtn: document.getElementById('loadDemoBtn'),
    newFileBtn: document.getElementById('newFileBtn'), fileList: document.getElementById('fileList'), iconPreviewImg: document.getElementById('iconPreviewImg'),
    uploadIconBtn: document.getElementById('uploadIconBtn'), iconUploadInput: document.getElementById('iconUploadInput'), iconBgInput: document.getElementById('iconBgInput'),
    appNameInput: document.getElementById('appNameInput'), appIdInput: document.getElementById('appIdInput'), versionNameInput: document.getElementById('versionNameInput'),
    versionCodeInput: document.getElementById('versionCodeInput'), orientationInput: document.getElementById('orientationInput'), activeFileName: document.getElementById('activeFileName'),
    dirtyDot: document.getElementById('dirtyDot'), editorStats: document.getElementById('editorStats'), liveSyncCheck: document.getElementById('liveSyncCheck'),
    lineNumbers: document.getElementById('lineNumbers'), codeEditor: document.getElementById('codeEditor'), saveFileBtn: document.getElementById('saveFileBtn'),
    buildApkBtn: document.getElementById('buildApkBtn'), buildPercent: document.getElementById('buildPercent'), progressFill: document.getElementById('progressFill'),
    buildTerminal: document.getElementById('buildTerminal'), artifactCard: document.getElementById('artifactCard'), artifactQr: document.getElementById('artifactQr'),
    artifactName: document.getElementById('artifactName'), artifactSize: document.getElementById('artifactSize'), artifactPkg: document.getElementById('artifactPkg'),
    downloadApkBtn: document.getElementById('downloadApkBtn'), deviceChassis: document.getElementById('deviceChassis'), rotateDeviceBtn: document.getElementById('rotateDeviceBtn'),
    reloadPreviewBtn: document.getElementById('reloadPreviewBtn'), previewIframe: document.getElementById('previewIframe'), emuClock: document.getElementById('emuClock'),
    toast: document.getElementById('toast')
  };

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function showToast(msg, type = 'info') {
    els.toast.textContent = msg;
    els.toast.className = `toast ${type}`;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => els.toast.classList.add('hidden'), 3600);
  }

  async function deriveKey(password, salt) {
    const km = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function toB64(u8) { let b = ''; for (let i = 0; i < u8.length; i++) b += String.fromCharCode(u8[i]); return btoa(b); }
  function fromB64(b64) { const b = atob(b64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

  async function saveVault(repo, token, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ repo, token }))));
    localStorage.setItem(VAULT_KEY, JSON.stringify({ salt: toB64(salt), iv: toB64(iv), data: toB64(cipher) }));
  }

  async function unlockVault(password) {
    const raw = JSON.parse(localStorage.getItem(VAULT_KEY) || 'null');
    if (!raw) throw new Error('Vault empty');
    const key = await deriveKey(password, fromB64(raw.salt));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(raw.iv) }, key, fromB64(raw.data));
    return JSON.parse(dec.decode(plain));
  }

  async function ghApi(path, opts = {}) {
    const res = await fetch(`https://api.github.com${path}`, {
      ...opts,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${state.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) }
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `GitHub API error ${res.status}`);
    return data;
  }

  function renderAuthMode() {
    els.authError.classList.add('hidden');
    els.authGate.classList.remove('hidden');
    els.appShell.classList.add('hidden');
    if (localStorage.getItem(VAULT_KEY)) {
      els.setupForm.classList.add('hidden');
      els.unlockForm.classList.remove('hidden');
    } else {
      els.setupForm.classList.remove('hidden');
      els.unlockForm.classList.add('hidden');
    }
  }

  els.setupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.authError.classList.add('hidden');
    const repo = els.repoInput.value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    const token = els.tokenInput.value.trim();
    const pass = els.setupPassInput.value;
    try {
      state.repo = repo; state.token = token;
      await ghApi(`/repos/${repo}`);
      await saveVault(repo, token, pass);
      els.tokenInput.value = ''; els.setupPassInput.value = '';
      enterStudio();
    } catch (err) {
      els.authError.textContent = `Connection failed: ${err.message}`;
      els.authError.classList.remove('hidden');
    }
  });

  els.unlockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.authError.classList.add('hidden');
    try {
      const creds = await unlockVault(els.unlockPassInput.value);
      state.repo = creds.repo; state.token = creds.token;
      els.unlockPassInput.value = '';
      enterStudio();
    } catch {
      els.authError.textContent = 'Incorrect password';
      els.authError.classList.remove('hidden');
    }
  });

  els.resetVaultBtn.addEventListener('click', () => { localStorage.removeItem(VAULT_KEY); renderAuthMode(); });
  els.logoutBtn.addEventListener('click', () => { state.token = ''; renderAuthMode(); });

  async function enterStudio() {
    els.authGate.classList.add('hidden');
    els.appShell.classList.remove('hidden');
    els.repoBadge.textContent = state.repo;
    await initServiceWorker();
    if (state.files.size === 0) loadDemoProject();
    refreshIconPreview();
  }

  async function initServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    try { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready; state.swReady = true; } catch {}
  }

  async function syncFilesToPreviewDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME); };
      req.onsuccess = () => {
        const tx = req.result.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.clear();
        for (const [p, bytes] of state.files.entries()) store.put(bytes.slice().buffer, p);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function reloadEmulator() {
    await syncFilesToPreviewDB();
    if (state.swReady && navigator.serviceWorker.controller) {
      els.previewIframe.removeAttribute('srcdoc');
      els.previewIframe.src = `./__preview__/index.html?t=${Date.now()}`;
    } else {
      const htmlBytes = state.files.get('index.html');
      if (htmlBytes) els.previewIframe.srcdoc = dec.decode(htmlBytes);
    }
  }

  function isEditable(p) { return /\.(html?|css|m?js|json|svg|txt|md|xml)$/i.test(p); }

  function loadDemoProject() {
    state.files.clear();
    state.files.set('index.html', enc.encode(DEFAULT_HTML));
    state.files.set('styles.css', enc.encode(DEFAULT_CSS));
    state.files.set('app.js', enc.encode(DEFAULT_JS));
    renderFileList();
    openFile('index.html');
    reloadEmulator();
  }

  function renderFileList() {
    els.fileList.innerHTML = '';
    const paths = Array.from(state.files.keys()).sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b)));
    for (const p of paths) {
      const row = document.createElement('div');
      row.className = `file-item${p === state.activeFile ? ' active' : ''}`;
      const label = document.createElement('span');
      label.textContent = p; label.style.overflow = 'hidden'; label.style.textOverflow = 'ellipsis';
      row.appendChild(label);
      if (p !== 'index.html') {
        const del = document.createElement('button');
        del.className = 'file-item-del'; del.textContent = '×';
        del.onclick = (e) => {
          e.stopPropagation(); state.files.delete(p);
          if (state.activeFile === p) openFile('index.html'); else renderFileList();
          reloadEmulator();
        };
        row.appendChild(del);
      }
      row.onclick = () => openFile(p);
      els.fileList.appendChild(row);
    }
  }

  function openFile(p) {
    if (state.dirty && state.activeFile && state.files.has(state.activeFile)) commitEditorToMemory();
    const bytes = state.files.get(p);
    if (!bytes) return;
    state.activeFile = p; els.activeFileName.textContent = p; setDirty(false);
    if (!isEditable(p)) { els.codeEditor.value = `// Binary asset (${bytes.length} bytes)`; els.codeEditor.disabled = true; }
    else { els.codeEditor.disabled = false; els.codeEditor.value = dec.decode(bytes); }
    updateLineNumbers(); renderFileList();
  }

  function setDirty(v) { state.dirty = v; els.dirtyDot.classList.toggle('hidden', !v); }
  function commitEditorToMemory() { if (state.activeFile && !els.codeEditor.disabled) { state.files.set(state.activeFile, enc.encode(els.codeEditor.value)); setDirty(false); } }
  function updateLineNumbers() {
    const lines = els.codeEditor.value.split('\n').length;
    let out = ''; for (let i = 1; i <= lines; i++) out += i + '\n';
    els.lineNumbers.textContent = out;
    els.editorStats.textContent = `${lines} lines · ${els.codeEditor.value.length} chars`;
  }

  els.codeEditor.addEventListener('scroll', () => { els.lineNumbers.scrollTop = els.codeEditor.scrollTop; });
  els.codeEditor.addEventListener('input', () => {
    setDirty(true); updateLineNumbers();
    if (els.liveSyncCheck.checked) { clearTimeout(state.syncTimer); state.syncTimer = setTimeout(() => { commitEditorToMemory(); reloadEmulator(); }, 400); }
  });
  els.codeEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault(); const s = els.codeEditor.selectionStart, end = els.codeEditor.selectionEnd;
      els.codeEditor.value = els.codeEditor.value.slice(0, s) + '  ' + els.codeEditor.value.slice(end);
      els.codeEditor.selectionStart = els.codeEditor.selectionEnd = s + 2;
      els.codeEditor.dispatchEvent(new Event('input'));
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault(); commitEditorToMemory(); reloadEmulator(); showToast('Preview synced', 'success');
    }
  });

  els.saveFileBtn.addEventListener('click', () => { commitEditorToMemory(); reloadEmulator(); showToast('Preview synced', 'success'); });
  els.newFileBtn.addEventListener('click', () => {
    const name = prompt('File path (e.g. script.js or css/app.css):');
    if (!name) return;
    const clean = name.trim().replace(/^\/+/, '');
    if (!clean) return;
    state.files.set(clean, enc.encode('')); renderFileList(); openFile(clean);
  });
  els.loadDemoBtn.addEventListener('click', () => { loadDemoProject(); showToast('Demo loaded', 'success'); });

  els.dropzone.addEventListener('click', () => els.projectUploadInput.click());
  els.dropzone.addEventListener('dragover', (e) => { e.preventDefault(); els.dropzone.classList.add('dragover'); });
  els.dropzone.addEventListener('dragleave', () => els.dropzone.classList.remove('dragover'));
  els.dropzone.addEventListener('drop', (e) => { e.preventDefault(); els.dropzone.classList.remove('dragover'); if (e.dataTransfer.files.length) handleUpload(e.dataTransfer.files); });
  els.projectUploadInput.addEventListener('change', (e) => { if (e.target.files.length) handleUpload(e.target.files); e.target.value = ''; });

  const BLOCKED_EXT = /\.(sh|bash|py|exe|msi|bat|cmd|apk|aab|dmg|iso|deb|rpm|php|rb|pl|cpp|c|java|kt)$/i;

  async function handleUpload(fileList) {
    const list = Array.from(fileList || []);
    if (!list.length) return;
    try {
      if (list.length === 1) {
        const file = list[0];
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.zip')) {
          const zip = await JSZip.loadAsync(file);
          const temp = new Map();
          for (const [rel, entry] of Object.entries(zip.files)) {
            if (entry.dir || rel.includes('__MACOSX/') || rel.endsWith('.DS_Store')) continue;
            temp.set(rel.replace(/^\/+/, ''), await entry.async('uint8array'));
          }
          if (!temp.has('index.html')) {
            const roots = new Set(Array.from(temp.keys()).map((k) => k.split('/')[0]));
            if (roots.size === 1) {
              const prefix = Array.from(roots)[0] + '/';
              if (temp.has(prefix + 'index.html')) {
                const hoisted = new Map();
                for (const [k, v] of temp.entries()) hoisted.set(k.slice(prefix.length), v);
                temp.clear(); for (const [k, v] of hoisted.entries()) temp.set(k, v);
              }
            }
          }
          if (!temp.has('index.html')) {
            const singleHtml = Array.from(temp.keys()).find((k) => /^[^/]+\.html?$/i.test(k));
            if (singleHtml) {
              temp.set('index.html', temp.get(singleHtml));
              temp.delete(singleHtml);
            }
          }
          if (!temp.has('index.html')) throw new Error('ZIP archive must contain an HTML file');
          state.files = temp;
          state.dirty = false; renderFileList(); openFile('index.html'); await reloadEmulator();
          showToast(`ZIP loaded: ${file.name} (${state.files.size} files)`, 'success');
          return;
        }

        if (BLOCKED_EXT.test(lower)) {
          throw new Error(`Format "${file.name.split('.').pop()}" cannot be compiled into an Android APK. Upload HTML or ZIP.`);
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        const looksHtml = lower.endsWith('.html') || lower.endsWith('.htm') ||
          (lower.endsWith('.txt') && /^\s*(<!doctype\s+html|<html[\s>])/i.test(dec.decode(bytes.slice(0, 512))));

        if (looksHtml) {
          state.files.clear();
          state.files.set('index.html', bytes);
          state.dirty = false; renderFileList(); openFile('index.html'); await reloadEmulator();
          showToast(`HTML project loaded: ${file.name}`, 'success');
          return;
        }

        state.files.set(file.name, bytes);
        renderFileList(); openFile(file.name); await reloadEmulator();
        showToast(`Added "${file.name}" to current project`, 'success');
        return;
      }

      // Multiple files selected at once
      for (const f of list) {
        if (BLOCKED_EXT.test(f.name)) throw new Error(`Unsupported file "${f.name}" for web APK`);
      }
      const hasHtml = list.some((f) => /\.html?$/i.test(f.name));
      if (hasHtml) state.files.clear();
      let htmlRenamed = false;
      for (const f of list) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        if (hasHtml && !list.some((x) => x.name.toLowerCase() === 'index.html') && !htmlRenamed && /\.html?$/i.test(f.name)) {
          state.files.set('index.html', bytes);
          htmlRenamed = true;
        } else {
          state.files.set(f.name, bytes);
        }
      }
      state.dirty = false; renderFileList(); openFile(state.files.has('index.html') ? 'index.html' : Array.from(state.files.keys())[0]);
      await reloadEmulator();
      showToast(`Loaded ${list.length} files into project`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function refreshIconPreview() {
    if (state.iconPngBytes) {
      els.iconPreviewImg.src = URL.createObjectURL(new Blob([state.iconPngBytes], { type: 'image/png' }));
    } else {
      const letter = (els.appNameInput.value || 'F').trim().charAt(0).toUpperCase() || 'F';
      const bg = els.iconBgInput.value || '#121418';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 512 512"><rect width="512" height="512" fill="${bg}"/><rect x="44" y="44" width="424" height="424" fill="none" stroke="#0057FF" stroke-width="14"/><rect x="44" y="44" width="90" height="20" fill="#FF5500"/><text x="256" y="316" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="220" fill="#FFFFFF">${letter}</text></svg>`;
      els.iconPreviewImg.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    }
  }
  els.appNameInput.addEventListener('input', refreshIconPreview);
  els.iconBgInput.addEventListener('input', refreshIconPreview);
  els.uploadIconBtn.addEventListener('click', () => els.iconUploadInput.click());
  els.iconUploadInput.addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const img = new Image(), url = URL.createObjectURL(file);
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 512;
      const ctx = canvas.getContext('2d'), scale = Math.max(512 / img.width, 512 / img.height);
      const w = img.width * scale, h = img.height * scale;
      ctx.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      state.iconPngBytes = new Uint8Array(await blob.arrayBuffer()); URL.revokeObjectURL(url);
      refreshIconPreview(); showToast('Icon updated', 'success');
    } catch { showToast('Could not read icon image', 'error'); }
    e.target.value = '';
  });

  setInterval(() => { els.emuClock.textContent = new Date().toTimeString().slice(0, 5); }, 15000);
  els.emuClock.textContent = new Date().toTimeString().slice(0, 5);
  els.reloadPreviewBtn.addEventListener('click', reloadEmulator);
  els.rotateDeviceBtn.addEventListener('click', () => els.deviceChassis.classList.toggle('landscape'));

  const STAGES = ['UPLOAD', 'SETUP', 'CAPACITOR', 'GRADLE', 'SIGN', 'PUBLISH', 'READY'];
  function setPipelineStage(stage, pct, failed = false) {
    els.progressFill.style.width = `${pct}%`; els.buildPercent.textContent = failed ? 'FAILED' : `${pct}%`;
    const activeIdx = STAGES.indexOf(stage);
    document.querySelectorAll('.pipe-step').forEach((el) => {
      const idx = STAGES.indexOf(el.dataset.stage);
      el.classList.remove('active', 'done', 'error');
      if (failed && idx === activeIdx) el.classList.add('error');
      else if (stage === 'READY' || (activeIdx > -1 && idx < activeIdx)) el.classList.add('done');
      else if (idx === activeIdx) el.classList.add('active');
    });
  }
  function logLine(text, cls = '') {
    const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = text;
    els.buildTerminal.appendChild(d); els.buildTerminal.scrollTop = els.buildTerminal.scrollHeight;
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1]); r.onerror = reject; r.readAsDataURL(blob);
    });
  }
  function mapStepToStage(stepName) {
    const n = (stepName || '').toLowerCase();
    if (n.includes('validate') || n.includes('bundle')) return ['UPLOAD', 20];
    if (n.includes('node') || n.includes('java') || n.includes('cache')) return ['SETUP', 35];
    if (n.includes('capacitor') || n.includes('icon')) return ['CAPACITOR', 50];
    if (n.includes('gradle')) return ['GRADLE', 70];
    if (n.includes('sign')) return ['SIGN', 86];
    if (n.includes('publish') || n.includes('artifact')) return ['PUBLISH', 95];
    return ['SETUP', 30];
  }

  els.buildApkBtn.addEventListener('click', async () => {
    if (state.building) return;
    if (window.innerWidth <= 1120) document.querySelector('.mobile-tab[data-pane="paneEditor"]')?.click();
    const appId = els.appIdInput.value.trim();
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(appId)) { showToast('Invalid Package ID (use e.g. com.forge.myapp)', 'error'); return; }
    try {
      commitEditorToMemory(); state.building = true; els.buildApkBtn.disabled = true; els.buildApkBtn.textContent = 'BUILDING...';
      els.artifactCard.classList.add('hidden'); els.buildTerminal.innerHTML = '';
      const jobId = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      const meta = {
        appName: els.appNameInput.value.trim() || 'FORGE App', appId,
        versionName: els.versionNameInput.value.trim() || '1.0.0',
        versionCode: Number(els.versionCodeInput.value) || 1,
        orientation: els.orientationInput.value, iconBg: els.iconBgInput.value
      };
      setPipelineStage('UPLOAD', 8);
      logLine(`==> [UPLOAD] Packing ${state.files.size} workspace files into bundle.zip...`, 'log-line-stage');
      const zip = new JSZip();
      for (const [p, bytes] of state.files.entries()) zip.file(`www/${p}`, bytes);
      zip.file('meta.json', JSON.stringify(meta, null, 2));
      if (state.iconPngBytes) zip.file('icon.png', state.iconPngBytes);
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const b64 = await blobToBase64(zipBlob);
      logLine(`==> [UPLOAD] Sending bundle (${(zipBlob.size / 1024).toFixed(1)} KB) to private build queue...`, 'log-line-stage');
      await ghApi(`/repos/${state.repo}/contents/builds/${jobId}/bundle.zip`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `FORGE job ${jobId}`, content: b64, branch: 'build-queue' })
      });
      setPipelineStage('UPLOAD', 16);
      logLine('==> [DISPATCH] Triggering GitHub Actions Android SDK 34 runner...', 'log-line-stage');
      await ghApi(`/repos/${state.repo}/actions/workflows/build-apk.yml/dispatches`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main', inputs: { job_id: jobId, app_name: meta.appName } })
      });
      let run = null;
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        const runsData = await ghApi(`/repos/${state.repo}/actions/runs?event=workflow_dispatch&per_page=10`);
        run = (runsData.workflow_runs || []).find((r) => (r.name || '').includes(jobId));
        if (run) break;
      }
      if (!run) throw new Error('Workflow run did not start in time. Check GitHub Actions tab.');
      logLine(`==> [RUNNER] Build started (#${run.run_number})`, 'log-line-stage');
      const seenSteps = new Set();
      while (true) {
        await new Promise((r) => setTimeout(r, 3200));
        const runStatus = await ghApi(`/repos/${state.repo}/actions/runs/${run.id}`);
        const jobsData = await ghApi(`/repos/${state.repo}/actions/runs/${run.id}/jobs`);
        const job = (jobsData.jobs || [])[0];
        if (job && job.steps) {
          for (const st of job.steps) {
            const key = `${st.number}:${st.status}`;
            if (!seenSteps.has(key) && (st.status === 'in_progress' || st.status === 'completed')) {
              seenSteps.add(key);
              if (st.status === 'in_progress') {
                const [stage, pct] = mapStepToStage(st.name); setPipelineStage(stage, pct);
                logLine(`==> [${stage}] ${st.name}...`, 'log-line-stage');
              } else if (st.conclusion === 'failure') {
                logLine(`ERROR: Step "${st.name}" failed!`, 'log-line-err');
              }
            }
          }
        }
        if (runStatus.status === 'completed') {
          if (runStatus.conclusion !== 'success') throw new Error(`Build failed (${runStatus.conclusion}). Logs: ${runStatus.html_url}`);
          break;
        }
      }
      const release = await ghApi(`/repos/${state.repo}/releases/tags/apk-${jobId}`);
      const asset = (release.assets || [])[0];
      if (!asset) throw new Error('APK asset missing in release');
      setPipelineStage('READY', 100);
      logLine(`==> [READY] Signed APK published: ${asset.name} (${(asset.size / (1024 * 1024)).toFixed(2)} MB)`, 'log-line-stage');
      els.artifactName.textContent = asset.name;
      els.artifactSize.textContent = `${(asset.size / (1024 * 1024)).toFixed(2)} MB · v${meta.versionName}`;
      els.artifactPkg.textContent = meta.appId;
      els.downloadApkBtn.href = asset.browser_download_url;
      const qr = qrcode(0, 'M'); qr.addData(asset.browser_download_url); qr.make();
      els.artifactQr.innerHTML = qr.createSvgTag(4, 0);
      els.artifactCard.classList.remove('hidden');
      showToast('Signed APK ready for download!', 'success');
    } catch (err) {
      logLine(`ERROR: ${err.message}`, 'log-line-err');
      setPipelineStage('GRADLE', Number(els.progressFill.style.width.replace('%', '')) || 20, true);
      showToast(err.message, 'error');
    } finally {
      state.building = false; els.buildApkBtn.disabled = false; els.buildApkBtn.textContent = 'BUILD APK';
    }
  });

  document.querySelectorAll('.mobile-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mobile-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.pane;
      for (const id of ['paneConfig', 'paneEditor', 'paneEmulator']) {
        document.getElementById(id).classList.toggle('mobile-hidden', id !== target);
      }
    });
  });

  renderAuthMode();
})();

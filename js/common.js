/**
 * PCM 2.1 — código compartilhado por login.html, home.html e index.html
 */
const PCM_VERSION = '2.1.12'; // mudar também em todos os "?v=" das páginas

// ─── Tema claro / escuro (aplicado antes de a página aparecer) ───────────────
function toggleTheme(){
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try{ localStorage.setItem('pcm_theme', t); }catch(e){}
}
if(typeof document !== 'undefined'){
  let t = null;
  try{ t = localStorage.getItem('pcm_theme'); }catch(e){}
  document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
}

// Barra "validade em dia" do painel de destaque (index e home)
function renderHeroProgress(expired, warning, ok){
  const total = expired + warning + ok;
  const pct = total ? Math.floor((warning + ok) / total * 100) : 0;
  const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  document.getElementById('hero-pct').textContent = total ? pct + '%' : '—';
  const bar = document.getElementById('hero-bar');
  bar.style.width = pct + '%';
  bar.classList.toggle('full', pct === 100);
  document.getElementById('hero-hint').textContent =
      !total ? 'Nenhum item com validade informada.'
    : !expired && !warning ? 'Tudo em dia: nenhum item vencido ou perto de vencer.'
    : pl(expired, 'vencido', 'vencidos') + ' · ' + pl(warning, 'vence', 'vencem') + ' em até 60 dias';
}

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCU_2HPubm_C7o3QrsGLvLKsh2FaZZFOXo",
  authDomain: "pcm-2-0.firebaseapp.com",
  projectId: "pcm-2-0",
  storageBucket: "pcm-2-0.firebasestorage.app",
  messagingSenderId: "541983140468",
  appId: "1:541983140468:web:8ff0c46c73ecb5e8823f21"
};

// ─── Login (vale só para a aba atual; ao fechá-la, é preciso entrar de novo) ──
// Chamar e aguardar antes de usar o login em qualquer página.
async function initAuth(){
  if(!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
  const auth = firebase.auth();
  const user = await new Promise(res => { const off = auth.onAuthStateChanged(u => { off(); res(u); }); });
  // Login gravado no computador por versões anteriores à 2.1.12: descarta
  const daAba = sessionStorage.getItem(`firebase:authUser:${FIREBASE_CONFIG.apiKey}:[DEFAULT]`);
  if(user && !daAba) await auth.signOut();
  else if(user && idleExpired()) await endIdle(auth); // ex.: aba restaurada pelo navegador
  await auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
  watchIdle(auth);
  // "Sair" em uma aba encerra também as outras
  window.addEventListener('storage', e => { if(e.key === 'pcm_logout') auth.signOut(); });
  return auth;
}

// ─── Encerramento por inatividade (contado por aba) ──────────────────────────
const IDLE_MS = 30 * 60 * 1000;
function idleExpired(){ return Date.now() - Number(sessionStorage.getItem('pcm_last') || 0) > IDLE_MS; }
async function endIdle(auth){
  document.documentElement.classList.remove('auth-ok'); // oculta a tela na hora
  sessionStorage.clear();
  sessionStorage.setItem('pcm_motivo', 'inativo'); // aviso exibido no login
  await auth.signOut(); // a própria página volta para o login
}
function watchIdle(auth){
  let last = 0;
  const check = () => {
    if(!auth.currentUser || !idleExpired()) return false;
    endIdle(auth).catch(e => { console.error('Inatividade:', e); location.href = 'login.html'; });
    return true;
  };
  const touch = () => {
    if(Date.now() - last < 5000 || check()) return; // vencida: o clique não renova a sessão
    last = Date.now();
    sessionStorage.setItem('pcm_last', last);
  };
  touch();
  ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach(ev =>
    window.addEventListener(ev, touch, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', check);
  setInterval(check, 15000);
}

if(typeof window !== 'undefined' && window.addEventListener){
  // Botão Voltar: não reaproveita a página guardada em memória, verifica o login de novo
  window.addEventListener('pageshow', e => { if(e.persisted) location.reload(); });
}

const DATA_COL = 'pcm_data';

// Tabelas de cada workspace (chave final = base + '_' + id do workspace)
const WS_TABLES = [
  'lismat_v2', 'lismat_v2_mangueiras', 'lismat_v2_config', 'lismat_v2_cont_sub',
  'lismat_v2_sobressalentes', 'lismat_v2_consumiveis', 'lismat_v2_ferrmanual', 'lismat_v2_quimicos',
];

// ─── Texto ───────────────────────────────────────────────────────────────────
function esc(s){
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Cópia do registro pronta para ser inserida em HTML. Nunca salvar o resultado.
function escObj(o){
  if(!o) return o;
  const out = {};
  for(const k of Object.keys(o)) out[k] = typeof o[k] === 'string' ? esc(o[k]) : o[k];
  if('id' in o) out.id = Number(o.id) || 0; // o id vai para dentro de onclick
  return out;
}

// ─── Datas (sempre no fuso local) ────────────────────────────────────────────
function parseLocalDate(s){
  let y, m, d, p;
  s = String(s ?? '').trim();
  // Data em número de série do Excel (ex.: 46448 = 02/03/2027), de 2000 a 2099
  if(/^\d{5}([.,]\d+)?$/.test(s)){
    const n = parseInt(s, 10);
    return n >= 36526 && n <= 73050 ? new Date(1899, 11, 30 + n) : null;
  }
  if((p = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)))        [, y, m, d] = p;
  else if((p = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s))) [, d, m, y] = p;
  else return null;
  const dt = new Date(+y, +m - 1, +d);
  return dt.getMonth() === +m - 1 && dt.getDate() === +d ? dt : null;
}
function calcDaysFrom(s){
  const d = parseLocalDate(s);
  if(!d) return null;
  const t = new Date(); t.setHours(0,0,0,0);
  return Math.round((d - t) / 86400000);
}
function localISO(d = new Date()){
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// AAAA-MM-DD quando a data é reconhecida; senão devolve o texto original
function normalizeDate(val){
  const d = parseLocalDate(val);
  return d ? localISO(d) : (val||'');
}
// Padroniza as datas já gravadas: o campo de data do formulário só aceita AAAA-MM-DD
function normalizeDates(list){
  list.forEach(r => ['validadeEND','validadeLing','venc','validade'].forEach(f => { if(r?.[f]) r[f] = normalizeDate(r[f]); }));
  return list;
}

// ─── Situação do item (cards, filtros, menu e home usam a mesma regra) ───────
const saiuDeBordo = it => !!(it.desembarcado || it.transbordado);
const temLingada  = it => !!it.validadeLing && it.semValidadeLing !== true;
// Dias até o primeiro vencimento entre END e lingada; null quando não há data
function diasSituacao(it){
  const dias = [it.semValidade === true ? null : calcDaysFrom(it.validadeEND), temLingada(it) ? calcDaysFrom(it.validadeLing) : null].filter(d => d !== null);
  return dias.length ? Math.min(...dias) : null;
}

// ─── IDs numéricos que não se repetem entre usuários nem após exclusões ──────
let _lastId = 0;
function newId(){
  _lastId = Math.max(_lastId + 1, Date.now() * 1000 + Math.floor(Math.random() * 1000));
  return _lastId;
}

// ─── CSV ─────────────────────────────────────────────────────────────────────
// Retorna as linhas de dados (sem instruções "; ...", cabeçalho e linhas vazias).
function parseCSV(text){
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/).find(l => l.trim() && !/^;\s/.test(l)) || '';
  const sep = first.includes(';') ? ';' : ',';
  const rows = _csvRows(text, sep, true) || _csvRows(text, sep, false);
  const filled = rows.filter(r => r.some(c => c));
  return { header: filled[0] || [], rows: filled.slice(1) };
}
function _csvRows(text, sep, quotes){
  const rows = [];
  let i = 0;
  while(i < text.length){
    if(/^;[ \t]/.test(text.substr(i, 2))){ // linha de instrução
      const e = text.indexOf('\n', i);
      if(e < 0) break;
      i = e + 1; continue;
    }
    const row = [];
    for(;;){
      let val = '';
      if(quotes && text[i] === '"'){
        i++;
        for(;;){
          if(i >= text.length) return null; // aspas sem fechamento: tratar como texto
          if(text[i] === '"'){
            if(text[i+1] === '"'){ val += '"'; i += 2; continue; }
            i++; break;
          }
          val += text[i++];
        }
      }
      while(i < text.length && text[i] !== sep && text[i] !== '\n') val += text[i++];
      row.push(val.trim());
      if(text[i] === sep){ i++; continue; }
      i++; break;
    }
    rows.push(row);
  }
  return rows;
}
// O Excel em português costuma salvar CSV em Windows-1252
function decodeText(buffer){
  try{ return new TextDecoder('utf-8', {fatal:true}).decode(buffer); }
  catch(e){ return new TextDecoder('windows-1252').decode(buffer); }
}

// ─── Mesclagem de três vias ──────────────────────────────────────────────────
const _isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const _clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));

function deepEq(a, b){
  if(a === b) return true;
  if(Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x,i) => deepEq(x, b[i]));
  if(_isObj(a) && _isObj(b)){
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => k in b && deepEq(a[k], b[k]));
  }
  return false;
}

// Aplica sobre "remote" apenas o que mudou de "base" para "local".
// Em conflito no mesmo campo, vale o valor local.
function merge3(base, local, remote){
  if(deepEq(local, base))  return remote;
  if(deepEq(remote, base) || deepEq(local, remote)) return local;
  if(Array.isArray(local) && Array.isArray(remote)){
    const index = list => {
      const m = new Map(), seen = {};
      (Array.isArray(list) ? list : []).forEach(x => {
        const k = _isObj(x) ? 'i' + x.id : 'v' + x;
        seen[k] = (seen[k] || 0) + 1;
        m.set(k + '#' + seen[k], x); // ids repetidos em dados antigos não se perdem
      });
      return m;
    };
    return [..._mergeMaps(index(base), index(local), index(remote)).values()];
  }
  if(_isObj(local) && _isObj(remote)){
    const map = o => new Map(Object.entries(_isObj(o) ? o : {}));
    return Object.fromEntries(_mergeMaps(map(base), map(local), map(remote)));
  }
  return local;
}
function _mergeMaps(b, l, r){
  const out = new Map();
  for(const [k, rv] of r){
    if(l.has(k)) out.set(k, merge3(b.get(k), l.get(k), rv));
    else if(!b.has(k)) out.set(k, rv);      // incluído por outra pessoa
  }                                          // senão: excluído aqui
  for(const [k, lv] of l){
    if(r.has(k)) continue;
    if(!b.has(k) || !deepEq(lv, b.get(k))) out.set(k, lv); // incluído ou alterado aqui
  }
  return out;
}

// Formulário: aplica só os campos que o usuário realmente mudou desde que abriu
function mergeEdit(current, original, edited){
  const out = {...current};
  for(const k of Object.keys(edited)) if(edited[k] !== (original[k] ?? '')) out[k] = edited[k];
  return out;
}

// ─── IndexedDB (cache local) ─────────────────────────────────────────────────
const IDB = (() => {
  const STORE = 'kv';
  let db = null;
  function open(){
    return new Promise(res => {
      try{
        const req = indexedDB.open('LISMAT_IDB', 1);
        req.onupgradeneeded = e => {
          if(!e.target.result.objectStoreNames.contains(STORE)) e.target.result.createObjectStore(STORE);
        };
        req.onsuccess = e => { db = e.target.result; res(); };
        req.onerror = req.onblocked = () => res();
      }catch(e){ res(); }
    });
  }
  function get(key){
    if(!db) return Promise.resolve(null);
    return new Promise(res => {
      const req = db.transaction(STORE,'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => res(req.result ?? null);
      req.onerror   = () => res(null);
    });
  }
  function _write(fn){
    if(!db) return Promise.resolve();
    return new Promise(res => {
      const tx = db.transaction(STORE,'readwrite');
      fn(tx.objectStore(STORE));
      tx.oncomplete = tx.onerror = tx.onabort = () => res();
    });
  }
  return { open, get, set: (k,v) => _write(s => s.put(v,k)), del: k => _write(s => s.delete(k)) };
})();

// ─── Sincronização com o Firestore ───────────────────────────────────────────
// - Falha de leitura nunca é tratada como "não há dados".
// - Toda gravação é uma transação que mescla com o que está na nuvem.
// - O que não foi enviado fica marcado como pendente e é reenviado depois.
const DIRTY = 'pcm_dirty_'; // valor: '1' (mesclar) ou 'replace' (restauração de backup)

const Sync = (() => {
  const st = {};
  let db = null, canWrite = false, onChange = () => {}, onStatus = () => {};

  const encode = v => Array.isArray(v) ? { _arr: v } : { ...v };
  const decode = d => '_arr' in d ? d._arr : d;
  const isEmpty = v => v == null || (Array.isArray(v) ? !v.length : !Object.keys(v).length);
  const ref = key => db.collection(DATA_COL).doc(key);

  function persist(key){
    const s = st[key];
    try{ localStorage.setItem(key, JSON.stringify(s.local)); }
    catch(e){ try{ localStorage.removeItem(key); }catch(_){} } // sem espaço: vale a cópia do IDB
    try{
      if(s.dirty) localStorage.setItem(DIRTY + key, s.replace ? 'replace' : '1');
      else localStorage.removeItem(DIRTY + key);
    }catch(e){}
    IDB.set(key, s.local);
    IDB.set('base:' + key, s.base);
  }

  // Carrega a cópia local. Retorna null se este computador nunca viu a tabela.
  async function load(key){
    let local = null, flag = null;
    try{ local = JSON.parse(localStorage.getItem(key)); }catch(e){}
    try{ flag = localStorage.getItem(DIRTY + key); }catch(e){}
    if(local === null) local = await IDB.get(key);
    const base = await IDB.get('base:' + key);
    st[key] = {
      local, base: flag ? base : _clone(local), dirty: !!flag, replace: flag === 'replace',
      known: base !== null, ready: false, busy: false, ver: 0, stash: undefined, error: null, timer: null,
    };
    return _clone(local);
  }

  function start(opts){
    ({ db, canWrite, onChange, onStatus } = opts);
    Object.keys(st).forEach(listen);
    window.addEventListener('online',  () => { Object.keys(st).forEach(k => flush(k)); report(); });
    window.addEventListener('offline', report);
    setInterval(() => Object.keys(st).forEach(k => { if(st[k].error !== 'permission-denied') flush(k); }), 15000);
    report();
  }

  function listen(key){
    const s = st[key];
    ref(key).onSnapshot({ includeMetadataChanges: true }, snap => {
      if(snap.metadata.fromCache) return; // sem confirmação do servidor
      const remote = snap.exists ? decode(snap.data()) : null;
      if(s.busy) s.stash = { remote }; else receive(key, remote);
    }, err => {
      s.error = err.code || 'unknown';
      report();
      if(s.error !== 'permission-denied') setTimeout(() => listen(key), 15000);
    });
  }

  function receive(key, remote){
    const s = st[key], before = s.local;
    s.ready = true; s.error = null;
    if(remote === null){
      // Tabela confirmada como inexistente: envia a cópia local só se nunca esteve na nuvem
      if(!s.dirty && !s.known && !isEmpty(s.local) && canWrite) s.dirty = true;
    } else {
      s.known = true;
      if(!s.dirty) s.local = remote;
      else if(!s.replace) s.local = merge3(s.base, s.local, remote);
      s.base = remote;
      if(s.dirty && deepEq(s.local, remote)) s.dirty = s.replace = false;
      persist(key);
    }
    if(!deepEq(before, s.local)) onChange(key, _clone(s.local));
    if(s.dirty) flush(key);
    report();
  }

  function save(key, val, replace = false){
    const s = st[key];
    if(!canWrite || !s) return false;
    s.local = _clone(val); s.dirty = true; s.ver++; s.error = null;
    if(replace) s.replace = true;
    persist(key);
    clearTimeout(s.timer);
    s.timer = setTimeout(() => flush(key), 500);
    report();
    return true;
  }

  async function flush(key){
    const s = st[key];
    if(!db || !canWrite || !s.dirty || s.busy) return;
    s.busy = true;
    const { local: sent, base, ver, replace } = s;
    try{
      const merged = await db.runTransaction(async tx => {
        const snap = await tx.get(ref(key));
        const remote = snap.exists ? decode(snap.data()) : null;
        const m = (replace || remote === null) ? sent : merge3(base, sent, remote);
        if(remote === null || !deepEq(m, remote)) tx.set(ref(key), encode(m));
        return _clone(m);
      });
      const before = s.local;
      if(s.ver === ver){ s.local = merged; s.dirty = false; }
      else if(replace || !s.replace) s.local = merge3(sent, s.local, merged); // houve edição durante o envio
      if(replace || s.ver === ver) s.replace = false; // senão: backup restaurado durante o envio
      s.base = merged; s.known = true; s.error = null;
      persist(key);
      if(!deepEq(before, s.local)) onChange(key, _clone(s.local));
    }catch(e){
      console.warn('Sync:', key, e);
      s.error = e.code || 'unknown';
    }
    s.busy = false;
    if(s.stash){ const { remote } = s.stash; s.stash = undefined; receive(key, remote); }
    else if(s.dirty && !s.error) flush(key);
    report();
  }

  function report(){
    const all = Object.values(st);
    onStatus({
      pending: all.filter(s => s.dirty).length,
      ready:   all.every(s => s.ready),
      denied:  all.some(s => s.error === 'permission-denied'),
      failed:  all.some(s => s.error && s.error !== 'permission-denied'),
      online:  navigator.onLine !== false,
    });
  }

  return { load, start, save, flush, hasPending: () => Object.values(st).some(s => s.dirty) };
})();

if(typeof module !== 'undefined') module.exports = { esc, escObj, parseLocalDate, calcDaysFrom, localISO, normalizeDate, normalizeDates, saiuDeBordo, diasSituacao, newId, parseCSV, decodeText, merge3, mergeEdit, deepEq, Sync, IDB };

const test = require('node:test');
const assert = require('node:assert/strict');

// Ambiente mínimo do navegador
const store = {};
global.localStorage = { getItem: k => store[k] ?? null, setItem: (k,v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
global.window = { addEventListener(){} };
const realInterval = setInterval;
global.setInterval = (...a) => realInterval(...a).unref();
const P = require('../js/common.js');
const wait = ms => new Promise(r => setTimeout(r, ms));

// Firestore simulado
function fakeDb(docs){
  const subs = {}, copy = x => JSON.parse(JSON.stringify(x));
  const db = { fail: false, writes: 0, docs,
    snap: k => ({ exists: k in docs, data: () => copy(docs[k]), metadata: { fromCache: false } }),
    emit: k => (subs[k] || []).forEach(f => f(db.snap(k))),
    collection: () => ({ doc: k => ({ k, onSnapshot(_o, ok){
      (subs[k] ||= []).push(ok);
      setTimeout(() => ok(db.fail ? { exists: false, metadata: { fromCache: true } } : db.snap(k)), 0);
    }})}),
    async runTransaction(fn){
      if(db.fail) throw Object.assign(new Error('offline'), { code: 'unavailable' });
      const w = [];
      const r = await fn({ get: async ref => db.snap(ref.k), set: (ref, v) => w.push([ref.k, v]) });
      w.forEach(([k, v]) => { docs[k] = copy(v); db.writes++; setTimeout(() => db.emit(k), 0); });
      return r;
    } };
  return db;
}
async function open(key, db, canWrite = true){
  const app = { status: null, val: await P.Sync.load(key) };
  P.Sync.start({ db, canWrite, onChange: (k, v) => { if(k === key) app.val = v; }, onStatus: s => { app.status = s; } });
  await wait(20);
  return app;
}

test('datas: hoje = 0, ontem = -1, inválida = null', () => {
  const d = new Date();
  assert.equal(P.calcDaysFrom(P.localISO(d)), 0);
  d.setDate(d.getDate() - 1);
  assert.equal(P.calcDaysFrom(P.localISO(d)), -1);
  assert.equal(P.localISO(P.parseLocalDate('05/06/2026')), '2026-06-05');
  assert.equal(P.parseLocalDate('31/02/2026'), null);
  assert.equal(P.calcDaysFrom(''), null);
});

test('datas em número de série do Excel são convertidas', () => {
  assert.equal(P.normalizeDate('46448'), '2027-03-02');
  assert.equal(P.normalizeDate(46420), '2027-02-02');
  assert.equal(P.normalizeDate('45292.5'), '2024-01-01');
  assert.equal(P.normalizeDate('12345'), '12345');
  assert.deepEqual(P.normalizeDates([{ id: 1, validadeEND: '46448', ns: '46448', venc: '' }]),
    [{ id: 1, validadeEND: '2027-03-02', ns: '46448', venc: '' }]);
});

test('situação usa o primeiro vencimento entre END e lingada', () => {
  const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return P.localISO(x); };
  assert.equal(P.diasSituacao({ validadeEND: d(67), validadeLing: d(39) }), 39);
  assert.equal(P.diasSituacao({ validadeEND: d(10), validadeLing: d(39) }), 10);
  assert.equal(P.diasSituacao({ semValidade: true, validadeEND: d(-5), validadeLing: d(39) }), 39);
  assert.equal(P.diasSituacao({ validadeEND: d(67), semValidadeLing: true, validadeLing: d(1) }), 67);
  assert.equal(P.diasSituacao({ semValidade: true }), null);
  assert.equal(P.saiuDeBordo({ transbordado: true }), true);
});

test('escape cobre aspas e não aceita id em texto', () => {
  assert.deepEqual(P.escObj({ id: '1);alert(1', d: `1/2" <b>'` }), { id: 0, d: '1/2&quot; &lt;b&gt;&#39;' });
});

test('newId não repete', () => {
  const ids = Array.from({ length: 5000 }, P.newId);
  assert.equal(new Set(ids).size, 5000);
  assert.ok(ids.every(Number.isSafeInteger));
});

test('CSV: instruções, aspas, separador interno e polegadas', () => {
  const { header, rows } = P.parseCSV('\uFEFF; INSTRUÇÕES:\r\n; - use ;\r\nA;B;C\r\n"x;y";"diz ""oi""";1/2"\r\n;só B;\r\n;;\r\n');
  assert.deepEqual(header, ['A','B','C']);
  assert.deepEqual(rows, [['x;y','diz "oi"','1/2"'], ['','só B','']]);
});

test('CSV: aspas sem fechamento não engolem o arquivo; Windows-1252', () => {
  assert.equal(P.parseCSV('A;B\n"x;1\ny;2').rows.length, 2);
  assert.equal(P.decodeText(Uint8Array.from([0x44,0xE7,0xE3,0x6F]).buffer), 'Dção');
});

test('merge3: junta edições, inclusões e exclusões de duas pessoas', () => {
  const base   = [{id:1,a:1,b:1},{id:2,a:1},{id:3,a:1}];
  const local  = [{id:1,a:2,b:1},{id:3,a:1},{id:4,a:1}];
  const remote = [{id:1,a:1,b:9},{id:2,a:1},{id:3,a:1},{id:5,a:1}];
  assert.deepEqual(P.merge3(base, local, remote), [{id:1,a:2,b:9},{id:3,a:1},{id:5,a:1},{id:4,a:1}]);
  assert.deepEqual(P.merge3({7:[1,2]}, {7:[1,2,3]}, {7:[2],8:[9]}), {7:[2,3],8:[9]});
  assert.equal(P.merge3([{id:1},{id:1}], [{id:1},{id:1},{id:2}], [{id:1},{id:1},{id:3}]).length, 4);
});

test('mergeEdit preserva campos alterados por outra pessoa', () => {
  assert.deepEqual(P.mergeEdit({id:1,ns:'novo',qtd:'1'}, {id:1,ns:'velho',qtd:'1'}, {id:1,ns:'velho',qtd:'5'}), {id:1,ns:'novo',qtd:'5'});
});

test('Sync: falha de leitura não sobrescreve a nuvem e o pendente é enviado depois', async () => {
  store.k1 = JSON.stringify([{id:1,v:'antigo'}]);
  const db = fakeDb({ k1: { _arr: [{id:1,v:'nuvem'},{id:2,v:'x'}] } });
  db.fail = true;
  const app = await open('k1', db);
  assert.equal(db.writes, 0);
  P.Sync.save('k1', [...app.val, {id:3,v:'offline'}]);
  await wait(600);
  assert.equal(db.writes, 0);
  assert.equal(app.status.pending, 1);
  assert.equal(store.pcm_dirty_k1, '1');
  db.fail = false; db.emit('k1');
  await wait(100);
  const esperado = [{id:1,v:'nuvem'},{id:2,v:'x'},{id:3,v:'offline'}];
  assert.deepEqual(db.docs.k1._arr, esperado);
  assert.deepEqual(app.val, esperado);
  assert.equal(app.status.pending, 0);
  assert.equal(store.pcm_dirty_k1, undefined);
});

test('Sync: edição durante o envio não se perde', async () => {
  const db = fakeDb({ k2: { _arr: [] } });
  await open('k2', db);
  P.Sync.save('k2', [{id:1}]);
  const f = P.Sync.flush('k2');
  P.Sync.save('k2', [{id:1},{id:2}]);
  await f; await wait(700);
  assert.deepEqual(db.docs.k2._arr, [{id:1},{id:2}]);
});

test('Sync: restauração substitui tudo', async () => {
  const db = fakeDb({ k3: { _arr: [{id:1},{id:2}] } });
  await open('k3', db);
  P.Sync.save('k3', [{id:9}], true);
  db.docs.k3._arr.push({id:5}); db.emit('k3');
  await wait(700);
  assert.deepEqual(db.docs.k3._arr, [{id:9}]);
});

test('Sync: perfil de consulta nunca grava', async () => {
  store.k4 = JSON.stringify([{id:1}]);
  const db = fakeDb({});
  await open('k4', db, false);
  assert.equal(P.Sync.save('k4', []), false);
  await wait(600);
  assert.equal(db.writes, 0);
});

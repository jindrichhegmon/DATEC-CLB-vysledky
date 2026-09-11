import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHandler } from '../src/api.mjs';
import { VERSION } from '../src/config.mjs';
import { mockDb } from './mock-db.mjs';

const B = 'https://datec-clb-vysledky.netlify.app';
const call = (handle, path, headers = {}, method = 'GET') => handle(new Request(B + path, { method, headers })).then(async r => [r.status, await r.json()]);

test('health + verze shodná v config, package.json a index.html', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.equal(pkg.version, VERSION);
  assert.match(html, new RegExp('const APP_VERSION = "' + VERSION.replace(/\./g, '\\.') + '"'));
  assert.doesNotMatch(html, /hook\.eu2\.make\.com/, 'frontend už nevolá Make');
  const [s, j] = await call(createHandler({ db: mockDb(), appKey: '' }), '/api/health');
  assert.equal(s, 200); assert.equal(j.verze, VERSION); assert.equal(j.chraneno, false);
});

test('vysledky: 13 měsíců + Celkem za rok, pojišťovny, zdroje', async () => {
  const db = mockDb();
  const [s, j] = await call(createHandler({ db, appKey: '' }), '/api/vysledky');
  assert.equal(s, 200); assert.equal(j.ok, true);
  assert.equal(j.rows.datec.length, 14); assert.equal(j.rows.clb.length, 14);
  const celkem = j.rows.datec.at(-1); assert.equal(celkem.obdobi, 'Celkem'); assert.equal(celkem.soucet, null);
  const rok = String(j.rok); const vRoce = j.rows.datec.filter(r => r.obdobi.startsWith(rok));
  assert.equal(Math.round(celkem.naklady), Math.round(vRoce.reduce((a, r) => a + r.naklady, 0)));
  assert.equal(Math.round(celkem.rozdil), Math.round(celkem.vynosy - celkem.naklady));
  assert.equal(j.poj.length, 3); assert.equal(j.poj[1].pracoviste, 'Ambulance léčby bolesti', 'oprava překlepu z Medistaru');
  assert.match(j.zdroje.datec, /Helios004 · TabDenik/); assert.match(j.zdroje.clb, /Helios005/); assert.match(j.zdroje.poj, /SOFT-CLB-POJISTOVNY/); assert.match(j.zdroje.celkem, /Helios004 \+ Helios005/);
  assert.deepEqual(j.chyby, []);
  const q = db.calls.filter(c => /TabDenik/.test(c.sqlText));
  assert.deepEqual(q.map(c => c.conn), ['datec', 'clb']); assert.equal(q[0].params.mesicu, 12);
  assert.match(q[0].sqlText, /Stav = 0/);
  assert.equal(db.calls.find(c => /SOFT-CLB-POJISTOVNY/.test(c.sqlText)).conn, 'clb1');
});

test('výpadek CLB1 nezastaví HELIOS data; výpadek HELIOSu → 500', async () => {
  const [s, j] = await call(createHandler({ db: mockDb({ fail: c => c === 'clb1' }), appKey: '' }), '/api/vysledky');
  assert.equal(s, 200); assert.equal(j.rows.datec.length, 14); assert.deepEqual(j.poj, []); assert.match(j.chyby[0], /Pojišťovny \(CLB1\)/);
  const [s2, j2] = await call(createHandler({ db: mockDb({ fail: c => c === 'clb' }), appKey: '' }), '/api/vysledky');
  assert.equal(s2, 500); assert.match(j2.error, /SQL Server je nedostupný/);
});

test('API_KEY: hlavička i cookie, odmítnutí s délkami', async () => {
  const h = createHandler({ db: mockDb(), appKey: 'tajne' });
  assert.equal((await call(h, '/api/vysledky'))[0], 401);
  assert.equal((await call(h, '/api/vysledky', { 'x-app-key': 'tajne' }))[0], 200);
  assert.equal((await call(h, '/api/vysledky', { cookie: 'vysledky_key=tajne' }))[0], 200);
  const [s, j] = await call(h, '/api/vysledky', { 'x-app-key': 'spatny' }); assert.equal(s, 401); assert.equal(j.klicDelka, 5);
  assert.equal((await call(h, '/api/nic', { 'x-app-key': 'tajne' }))[0], 404);
});

test('jhn-apps zdroj: dotazy jdou přes sql-dotaz se správnou databází', async () => {
  const { createJhnAppsDb } = await import('../src/db-jhnapps.mjs');
  const calls = [];
  const fetchImpl = async (url, opts) => { const body = JSON.parse(opts.body); calls.push(body); return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, result: { pocet: 0, zobrazeno: 0, radky: [] } }) }; };
  const db = createJhnAppsDb({ url: 'https://x.example', apiKey: 'k', timeoutMs: 1000, db: { datec: 'helios004', clb: 'helios005', clb1: 'clb1' } }, fetchImpl);
  await call(createHandler({ db, appKey: '' }), '/api/vysledky');
  assert.deepEqual(calls.map(c => c.databaze).sort(), ['clb1', 'helios004', 'helios004', 'helios005']);
  assert.match(calls.find(c => /TabDenik/.test(c.sql)).sql, /DATEDIFF\(MONTH, 0, GETDATE\(\)\) - 12/);
});

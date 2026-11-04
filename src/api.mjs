/**
 * HTTP vrstva (Netlify Functions v2: Request → Response), oddělená od Netlify kvůli testům.
 *
 *   GET /api/health     → { ok, cas, verze, chraneno, zdroj }
 *   GET /api/vysledky   → { ok, generated, rok, rows: { datec, clb }, poj, zdroje, chyby }
 *   GET /api/diag       → { ok, zdroj, spojeni }
 *
 * Volitelný API_KEY: je-li nastaven, musí volání nést klíč v hlavičce x-app-key nebo cookie `vysledky_key`.
 * (Web je navíc chráněn heslem Netlify.)
 */
import { timingSafeEqual } from 'node:crypto';
import * as data from './data.mjs';
import { VERSION } from './config.mjs';

export const KEY_COOKIE = 'vysledky_key';
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export function cookieValue(req, name) {
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    if (part.slice(0, i).trim() === name) { try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return part.slice(i + 1).trim(); } }
  }
  return '';
}
const givenKey = (req) => (req.headers.get('x-app-key') || cookieValue(req, KEY_COOKIE) || '').trim();
function keyOk(req, expected) {
  if (!expected) return true;
  const given = givenKey(req);
  if (!given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createHandler({ db, appKey = '', pristup = null }) {
  return async function handle(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '');
    const method = req.method.toUpperCase();

    if (path === '/api/health') return json({ ok: true, cas: new Date().toISOString(), verze: VERSION, chraneno: !!pristup || !!appKey, zdroj: db.zdroj || null });
    if (method !== 'GET') return json({ ok: false, error: 'Povolena je jen metoda GET.' }, 405);
    if (pristup) { // produkce: přístup jen se vstupenkou z DATEC Portálu (src/portal-vstup.mjs)
      const p = await pristup(req);
      if (!p.ok) return json({ ok: false, error: p.error, portal: true }, p.status);
    } else if (!keyOk(req, appKey)) {
      const g = givenKey(req);
      return json({ ok: false, error: g ? `Přístupový klíč nebyl přijat (zadáno ${g.length} znaků, na serveru je API_KEY o ${appKey.length} znacích).` : 'Chybí přístupový klíč.', klicDelka: appKey.length, zadanoDelka: g.length }, 401);
    }
    try {
      if (path === '/api/vysledky') return json({ ok: true, ...(await data.prehled(db)) });
      if (path === '/api/diag') return json({ ok: true, verze: VERSION, cas: new Date().toISOString(), zdroj: db.zdroj || null, spojeni: typeof db.diag === 'function' ? await db.diag() : {} });
      return json({ ok: false, error: 'Neznámá cesta.' }, 404);
    } catch (e) {
      const status = e.status || 500;
      const msg = e.originalError?.message || e.message || String(e);
      const pretty = status >= 500 && e.code !== 'EJHNAPPS' && /ETIMEOUT|ESOCKET|ECONNREFUSED|Failed to connect|ELOGIN/i.test(msg + (e.code || ''))
        ? 'SQL Server je nedostupný: ' + msg : msg;
      if (status >= 500) console.error('[vysledky]', method, path, msg);
      return json({ ok: false, error: pretty }, status);
    }
  };
}

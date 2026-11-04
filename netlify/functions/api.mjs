// Netlify Function v2 – obsluhuje /api/* (viz src/api.mjs)
import { createHandler } from '../../src/api.mjs';
import { db as directDb } from '../../src/db.mjs';
import { createJhnAppsDb } from '../../src/db-jhnapps.mjs';
import { env } from '../../src/config.mjs';
import { overPortal } from '../../src/portal-vstup.mjs';

const AUD = (env('PORTAL_AUD') || 'datec-clb-vysledky.netlify.app').toLowerCase(); // adresa agendy v DATEC Portálu

/* Zdroj dat: je-li nastaveno JHN_APPS_URL, jdou SQL dotazy přes server jhn-apps (VPS s pevnou IP);
   jinak přímé připojení k SQL Serveru (SQL_*). API_KEY = přístupový klíč dashboardu (alias APP_KEY). */
let jhnDb = null;
function pickDb() {
  if (!env('JHN_APPS_URL')) return directDb;
  if (!jhnDb) jhnDb = createJhnAppsDb();
  return jhnDb;
}
export default async (req) => {
  let db;
  try { db = pickDb(); }
  catch (e) { return new Response(JSON.stringify({ ok: false, error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }); }
  return createHandler({ db, pristup: (r) => overPortal(r, AUD) })(req); // data jen se vstupenkou z DATEC Portálu
};
export const config = { path: ['/api', '/api/*'] };

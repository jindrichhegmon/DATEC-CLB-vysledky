/**
 * Připojení k SQL Serveru – jeden sdílený pool na každé pojmenované spojení (v teplé instanci funkce zůstává).
 *
 *   datec … HELIOS DATEC-Consulting a.s. (saldokonto TabSaldo, účetní deník TabDenik)
 *   clb   … HELIOS Centrum pro léčbu bolesti
 *   clb1  … databáze CLB1 (jen tabulka trvalých příkazů dbo.Salda_TrvalePrikazy)
 *
 * Každé spojení má vlastní proměnné <PREFIX>_SERVER/_PORT/_DATABASE/_USER/_PASSWORD;
 * když chybí, použije se společné SQL_SERVER / SQL_PORT / SQL_USER / SQL_PASSWORD.
 * Parametry dotazů vždy přes @nazev – hodnoty se nikdy nelepí do textu dotazu.
 */
import sql from 'mssql';
import { CONNECTIONS, databaseName, env } from './config.mjs';

const bool = (k, d) => { const v = env(k); return v === '' ? d : /^(1|true|yes|ano)$/i.test(v); };

export function dbConfig(name) {
  const c = CONNECTIONS[name];
  if (!c) throw new Error(`Neznámé SQL spojení "${name}".`);
  const P = c.prefix;
  const cfg = {
    server: env(`${P}_SERVER`, env('SQL_SERVER')),
    port: Number(env(`${P}_PORT`, env('SQL_PORT', '1433'))),
    database: databaseName(name),
    user: env(`${P}_USER`, env('SQL_USER')),
    password: env(`${P}_PASSWORD`, env('SQL_PASSWORD')),
    connectionTimeout: Number(env('SQL_CONNECT_TIMEOUT_MS', '8000')),
    requestTimeout: Number(env('SQL_TIMEOUT_MS', '20000')),
    pool: { max: 4, min: 0, idleTimeoutMillis: 60000 },
    options: { encrypt: bool('SQL_ENCRYPT', true), trustServerCertificate: bool('SQL_TRUST_CERT', true), enableArithAbort: true, useUTC: false },
  };
  const missing = ['server', 'user', 'password'].filter(k => !cfg[k]);
  if (missing.length) throw new Error(`Chybí nastavení SQL pro spojení ${name} (${missing.map(k => P + '_' + k.toUpperCase() + ' nebo SQL_' + k.toUpperCase()).join(', ')}) v proměnných prostředí.`);
  return cfg;
}

const pools = {};
const CONNECT_ERR = /ETIMEOUT|ESOCKET|ECONNRESET|ECONNREFUSED|Failed to connect/i;
async function pool(name, retry = 1) {
  if (!pools[name]) {
    pools[name] = new sql.ConnectionPool(dbConfig(name)).connect();
    pools[name].catch(() => { delete pools[name]; });
  }
  try { return await pools[name]; }
  catch (e) {
    // krátkodobý výpadek sítě / serveru: jednou zkusit znovu (nový pool)
    if (retry > 0 && CONNECT_ERR.test((e.code || '') + ' ' + (e.message || ''))) { await new Promise(r => setTimeout(r, 800)); return pool(name, retry - 1); }
    throw e;
  }
}

function bind(request, params) {
  for (const [k, v] of Object.entries(params || {})) {
    if (v instanceof Date) request.input(k, sql.DateTime2, v);
    else if (typeof v === 'number' && Number.isInteger(v)) request.input(k, sql.Int, v);
    else if (typeof v === 'number') request.input(k, sql.Decimal(18, 2), v);
    else if (typeof v === 'boolean') request.input(k, sql.Bit, v);
    else request.input(k, sql.NVarChar(sql.MAX), v === undefined ? null : v);
  }
  return request;
}

export const db = {
  /** SELECT nad pojmenovaným spojením → pole objektů */
  async query(name, text, params) {
    const p = await pool(name);
    const r = await bind(p.request(), params).query(text);
    return r.recordset || [];
  },
  /** Diagnostika: zkusí každé spojení a vrátí čas / chybu (pro /api/diag) */
  zdroj: 'přímé SQL připojení',
  async diag() {
    const out = {};
    await Promise.all(Object.keys(CONNECTIONS).map(async (name) => {
      const t0 = Date.now();
      try {
        const cfg = dbConfig(name);
        const r = await db.query(name, 'SELECT DB_NAME() AS db, SUSER_SNAME() AS login, @@SERVERNAME AS server');
        out[name] = { ok: true, ms: Date.now() - t0, server: `${cfg.server}:${cfg.port}`, db: r[0]?.db, login: r[0]?.login, sqlServer: r[0]?.server };
      } catch (e) {
        out[name] = { ok: false, ms: Date.now() - t0, error: e.originalError?.message || e.message || String(e), code: e.code || null };
      }
    }));
    return out;
  },
};

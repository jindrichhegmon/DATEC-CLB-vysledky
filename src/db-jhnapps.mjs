/**
 * Datový zdroj přes aplikační server jhn-apps (VPS s pevnou IP, kterou firewall SQL Serveru pouští).
 * Stejné rozhraní jako src/db.mjs ({ query(spojeni, sql, params), diag() }), ale místo přímého
 * připojení volá REST endpoint  POST <JHN_APPS_URL>/api/apps/sql-dotaz  s hlavičkou x-api-key.
 *
 *   JHN_APPS_URL        např. https://apps.centrumlb.cz   (když je vyplněno, použije se tento zdroj)
 *   JHN_APPS_API_KEY    API_KEY serveru jhn-apps (server-to-server, do prohlížeče se nedostane)
 *   JHN_APPS_DB_DATEC / _CLB / _CLB1   názvy spojení na jhn-apps (výchozí helios004 / helios005 / clb1)
 *
 * sql-dotaz nepřijímá parametry, proto se hodnoty @nazev dosazují do textu – jen čísla a řetězce
 * (řetězce s escapováním apostrofů). Dotazy dashboardu jsou jen SELECT.
 */
import { env } from './config.mjs';

export const JHN_DB = { datec: 'JHN_APPS_DB_DATEC', clb: 'JHN_APPS_DB_CLB', clb1: 'JHN_APPS_DB_CLB1' };
const JHN_DB_DEFAULT = { datec: 'helios004', clb: 'helios005', clb1: 'clb1' };

export function jhnAppsConfig() {
  return {
    url: env('JHN_APPS_URL').replace(/\/+$/, ''),
    apiKey: env('JHN_APPS_API_KEY'),
    timeoutMs: Number(env('JHN_APPS_TIMEOUT_MS', '20000')),
    db: Object.fromEntries(Object.entries(JHN_DB).map(([k, v]) => [k, env(v, JHN_DB_DEFAULT[k])])),
  };
}

/** Dosazení parametrů do SQL (bezpečně: čísla, boolean, null, řetězce s escapováním) */
export function inlineParams(text, params) {
  return text.replace(/@([A-Za-z_][A-Za-z0-9_]*)/g, (m, name) => {
    if (!params || !(name in params)) return m;
    const v = params[name];
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`Neplatná hodnota parametru @${name}`); return String(v); }
    if (typeof v === 'boolean') return v ? '1' : '0';
    if (v instanceof Date) return `'${v.toISOString().slice(0, 19).replace('T', ' ')}'`;
    return `N'${String(v).replace(/'/g, "''")}'`;
  });
}

export function createJhnAppsDb(cfg = jhnAppsConfig(), fetchImpl = globalThis.fetch) {
  cfg = { ...cfg, url: String(cfg.url || '').replace(/\/+$/, '') };
  if (!cfg.url) throw new Error('Chybí JHN_APPS_URL.');
  if (!cfg.apiKey) throw new Error('Chybí JHN_APPS_API_KEY (API klíč serveru jhn-apps) v proměnných prostředí.');

  async function call(app, body) {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
    let r;
    try {
      r = await fetchImpl(`${cfg.url}/api/apps/${app}`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.apiKey, 'Accept': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throw Object.assign(new Error(`jhn-apps (${cfg.url}) je nedostupný: ${e.name === 'AbortError' ? 'timeout ' + cfg.timeoutMs + ' ms' : e.message}`), { code: 'EJHNAPPS' });
    } finally { clearTimeout(t); }
    let j = null; const txt = await r.text();
    try { j = JSON.parse(txt); } catch { throw new Error(`jhn-apps vrátil neplatnou odpověď (HTTP ${r.status}): ${txt.slice(0, 160)}`); }
    if (!r.ok || j.ok === false) throw Object.assign(new Error(`jhn-apps: ${j.error || ('HTTP ' + r.status)}`), { status: r.status === 401 ? 502 : undefined });
    return j.result;
  }

  const db = {
    zdroj: `jhn-apps ${cfg.url}`,
    async query(name, text, params) {
      const databaze = cfg.db[name];
      if (!databaze) throw new Error(`Neznámé SQL spojení "${name}".`);
      const res = await call('sql-dotaz', { databaze, sql: inlineParams(text, params), limit: 5000 });
      if (res && Array.isArray(res.radky)) return res.radky;
      if (res && Array.isArray(res.vysledky)) return res.vysledky[0]?.radky || [];
      return [];
    },
    async diag() {
      const out = {};
      await Promise.all(Object.keys(cfg.db).map(async (name) => {
        const t0 = Date.now();
        try {
          const r = await db.query(name, 'SELECT DB_NAME() AS db, SUSER_SNAME() AS login, @@SERVERNAME AS server');
          out[name] = { ok: true, ms: Date.now() - t0, pres: cfg.url, spojeni: cfg.db[name], db: r[0]?.db, login: r[0]?.login, sqlServer: r[0]?.server };
        } catch (e) { out[name] = { ok: false, ms: Date.now() - t0, pres: cfg.url, spojeni: cfg.db[name], error: e.message }; }
      }));
      return out;
    },
  };
  return db;
}

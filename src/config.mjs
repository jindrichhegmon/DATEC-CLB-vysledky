/** Verze aplikace – musí být shodná s package.json a s APP_VERSION v public/index.html (hlídá test). */
export const VERSION = '2.0.1';

/**
 * Čtení proměnné prostředí. Na Netlify má přednost `Netlify.env.get()` (tak se spolehlivě dostanou
 * i proměnné označené jako tajné), jinak `process.env`. Prázdná hodnota → výchozí `d`.
 */
export function env(k, d = '') {
  let v;
  try { v = globalThis.Netlify?.env?.get?.(k); } catch { v = undefined; }
  if (v === undefined || v === null || v === '') v = process.env[k];
  return (v ?? '').toString().trim() || d;
}

/** Pojmenovaná SQL spojení: prefix proměnných prostředí a výchozí název databáze */
export const CONNECTIONS = {
  datec: { prefix: 'HELIOS_DATEC', database: 'Helios004', popis: 'HELIOS DATEC-Consulting a.s.' },
  clb:   { prefix: 'HELIOS_CLB',   database: 'Helios005', popis: 'HELIOS Centrum pro léčbu bolesti' },
  clb1:  { prefix: 'CLB1',         database: 'CLB1',      popis: 'SQL CLB1' },
};

/** Skutečný název databáze spojení (podle proměnných prostředí) */
export function databaseName(name) {
  const c = CONNECTIONS[name];
  if (!c) throw new Error(`Neznámé SQL spojení "${name}".`);
  return env(`${c.prefix}_DATABASE`, c.database);
}

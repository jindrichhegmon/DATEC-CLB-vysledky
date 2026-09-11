/**
 * Datová vrstva aplikace Výsledky – náklady a výnosy po měsících z účetního deníku HELIOS
 * a průběžné výsledky pojišťoven (Medistar) z tabulky CLB1.dbo.[SOFT-CLB-POJISTOVNY].
 * Funkce dostávají `db` ({ query(spojeni, sql, params) }) jako parametr kvůli testům bez databáze.
 *
 *   TabDenik: CisloUcet 5xx = náklady (MD − DAL), 6xx = výnosy (DAL − MD); Stav 0 = běžné zápisy
 *   (uzávěrkové zápisy Stav 1/2 se nepočítají). Období = posledních 12 měsíců + aktuální měsíc.
 */
import { CONNECTIONS, databaseName, env } from './config.mjs';

export const FIRMY = {
  datec: { spojeni: 'datec', nazev: 'DATEC Consulting a.s.' },
  clb:   { spojeni: 'clb',   nazev: 'Centrum pro léčbu bolesti a paliativní medicínu s.r.o.' },
};

const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
const r2 = (v) => Math.round(v * 100) / 100;

const VYSLEDKY_SQL = `
  WITH Z AS (
    SELECT FORMAT(DatumPripad, 'yyyy-MM') AS M,
           SUM(CASE WHEN CisloUcet LIKE '5%' THEN ISNULL(CastkaMD, 0) - ISNULL(CastkaDAL, 0) ELSE 0 END) AS N,
           SUM(CASE WHEN CisloUcet LIKE '6%' THEN ISNULL(CastkaDAL, 0) - ISNULL(CastkaMD, 0) ELSE 0 END) AS V
    FROM dbo.TabDenik
    WHERE Stav = 0
      AND DatumPripad >= DATEADD(MONTH, DATEDIFF(MONTH, 0, GETDATE()) - @mesicu, 0)
      AND DatumPripad <  DATEADD(MONTH, DATEDIFF(MONTH, 0, GETDATE()) + 1, 0)
      AND (CisloUcet LIKE '5%' OR CisloUcet LIKE '6%')
    GROUP BY FORMAT(DatumPripad, 'yyyy-MM')
  )
  SELECT M AS obdobi, ROUND(N, 2) AS naklady, ROUND(V, 2) AS vynosy, ROUND(V - N, 2) AS rozdil,
         ROUND(SUM(V - N) OVER (PARTITION BY LEFT(M, 4) ORDER BY M ROWS UNBOUNDED PRECEDING), 2) AS soucet
  FROM Z
  ORDER BY M`;

const POJ_SQL = `
  SELECT ISNULL(Rok, 0) AS rok, ISNULL(CisloRadku, 9) AS poradi, ISNULL(Pracoviste, N'') AS pracoviste,
         ISNULL(VynosyAktualniMesic, 0) AS mesic, ISNULL(VynosyPredchazejiciMesic, 0) AS predchozi,
         ISNULL(VynosyAktualniRok, 0) AS rokVynosy, ISNULL(OdhadZaMesic, 0) AS odhad
  FROM dbo.[SOFT-CLB-POJISTOVNY]
  ORDER BY ISNULL(CisloRadku, 9)`;

const GENERATED_SQL = `SELECT FORMAT(GETDATE(), 'yyyy-MM-ddTHH:mm:ss') AS generated, YEAR(GETDATE()) AS rok`;

const opravNazev = (s) => String(s || '').replace('lécby', 'léčby').trim();

/** Řádky jedné firmy: měsíce + řádek "Celkem" za rok `rok` */
export function sRadkemCelkem(mesice, rok) {
  const vRoce = mesice.filter(r => r.obdobi.startsWith(String(rok)));
  const c = vRoce.reduce((s, r) => ({ naklady: s.naklady + r.naklady, vynosy: s.vynosy + r.vynosy }), { naklady: 0, vynosy: 0 });
  return mesice.concat([{ obdobi: 'Celkem', naklady: r2(c.naklady), vynosy: r2(c.vynosy), rozdil: r2(c.vynosy - c.naklady), soucet: null }]);
}

export async function vysledky(db, { mesicu = 12 } = {}) {
  const gen = (await db.query(FIRMY.datec.spojeni, GENERATED_SQL))[0] || {};
  const rok = Number(gen.rok || new Date().getFullYear());
  const rows = {};
  for (const [key, f] of Object.entries(FIRMY)) {
    const m = (await db.query(f.spojeni, VYSLEDKY_SQL, { mesicu })).map(r => ({
      obdobi: String(r.obdobi), naklady: num(r.naklady), vynosy: num(r.vynosy), rozdil: num(r.rozdil), soucet: r.soucet == null ? null : num(r.soucet),
    }));
    rows[key] = sRadkemCelkem(m, rok);
  }
  return { generated: gen.generated || new Date().toISOString(), rok, rows };
}

export async function pojistovny(db) {
  return (await db.query('clb1', POJ_SQL)).map(r => ({
    rok: Number(r.rok), poradi: Number(r.poradi), pracoviste: opravNazev(r.pracoviste),
    mesic: num(r.mesic), predchozi: num(r.predchozi), rokVynosy: num(r.rokVynosy), odhad: num(r.odhad),
  }));
}

export function zdroje() {
  const pres = env('JHN_APPS_URL') ? ` (přes jhn-apps ${env('JHN_APPS_URL').replace(/^https?:\/\//, '')})` : '';
  const out = {};
  for (const [key, f] of Object.entries(FIRMY)) out[key] = `HELIOS ${databaseName(f.spojeni)} · TabDenik · náklady 5xx (MD−DAL), výnosy 6xx (DAL−MD), běžné zápisy${pres}`;
  out.celkem = `součet DATEC + Centrum LB · HELIOS ${databaseName('datec')} + ${databaseName('clb')} · TabDenik · náklady 5xx (MD−DAL), výnosy 6xx (DAL−MD), běžné zápisy${pres}`;
  out.poj = `${databaseName('clb1')} · dbo.[SOFT-CLB-POJISTOVNY] (Medistar)${pres}`;
  out.cesta = pres.trim();
  return out;
}

/** Celý přehled jedním voláním; pojišťovny jsou volitelné (při výpadku CLB1 se vrátí prázdné + chyba v `chyby`). */
export async function prehled(db) {
  const chyby = [];
  const [v, poj] = await Promise.all([
    vysledky(db),
    pojistovny(db).catch(e => { chyby.push('Pojišťovny (CLB1): ' + (e.originalError?.message || e.message)); return []; }),
  ]);
  return { ...v, poj, zdroje: zdroje(), chyby };
}

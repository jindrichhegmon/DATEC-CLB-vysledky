// Mock databáze pro testy a lokální vývoj – vrací data ve tvaru SQL dotazů v src/data.mjs.
const ym = (off) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + off); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
export function mockDb(overrides = {}) {
  const calls = [];
  return {
    calls,
    async query(conn, sqlText, params) {
      calls.push({ conn, sqlText, params });
      if (overrides.fail && overrides.fail(conn, sqlText)) throw Object.assign(new Error('Failed to connect to 127.0.0.1:1 - ETIMEOUT'), { code: 'ETIMEOUT' });
      if (/YEAR\(GETDATE\(\)\) AS rok/.test(sqlText)) return [{ generated: '2026-09-11T08:00:00', rok: new Date().getFullYear() }];
      if (/FROM dbo\.TabDenik/.test(sqlText)) {
        const base = conn === 'datec' ? 1 : 3;
        const rows = []; let sum = 0, rok = '';
        for (let i = -params.mesicu; i <= 0; i++) {
          const o = ym(i); const y = o.slice(0, 4); if (y !== rok) { rok = y; sum = 0; }
          const n = 400000 * base + i * 1000, v = 450000 * base - i * 500; sum += v - n;
          rows.push({ obdobi: o, naklady: n, vynosy: v, rozdil: v - n, soucet: sum });
        }
        return rows;
      }
      if (/SOFT-CLB-POJISTOVNY/.test(sqlText)) return [
        { rok: 2026, poradi: 1, pracoviste: 'Mobilní hospic', mesic: 532526.72, predchozi: 959433.52, rokVynosy: 6741204.52, odhad: 750378.56 },
        { rok: 2026, poradi: 2, pracoviste: 'Ambulance lécby bolesti', mesic: 79265.23, predchozi: 159923.65, rokVynosy: 1432188.45, odhad: 111691.92 },
        { rok: 2026, poradi: 9, pracoviste: 'Celkem', mesic: 611791.95, predchozi: 1119357.17, rokVynosy: 8173392.97, odhad: 862070.48 },
      ];
      throw new Error('mock: neočekávaný dotaz ' + sqlText.slice(0, 80));
    },
  };
}

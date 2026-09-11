# Změny aplikace Výsledky

Verze je v patičce webu, v `package.json`, v `src/config.mjs` a vrací ji `GET /api/health` (test hlídá shodu).

## 2.0.1 – 2026-09-11
- Popisek zdroje u pohledu „Obě firmy“ uvádí obě databáze (Helios004 + Helios005).

## 2.0.0 – 2026-09-11
- Data živě z účetního deníku HELIOS (Helios004 DATEC, Helios005 CLB) vlastní Netlify funkcí `/api/vysledky`, přes server jhn-apps – bez Make.
- Import hlavní knihy do CLB1 (tlačítko „Načtení HK“, dva scénáře Make) odstraněn – není potřeba.
- Náklady = 5xx (MD − DAL), výnosy = 6xx (DAL − MD), jen běžné zápisy; pojišťovny dál z CLB1 `SOFT-CLB-POJISTOVNY`.
- Frontend přesunut do `public/`, JSON API místo textového formátu, řádek Zdroj podle skutečného nastavení serveru, verze v patičce.
- Volitelný `API_KEY` (cookie na rok), `/api/diag` pro test spojení, testy nad mock databází, lokální dev server.

## 1.x – do 2026-08
- Jeden Make webhook nad exporty hlavní knihy v CLB1 + tlačítko pro import hlavní knihy z Heliosu přes Make.

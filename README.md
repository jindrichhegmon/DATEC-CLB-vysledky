# Výsledky DATEC · Centrum LB — průběžné náklady a výnosy (živá data z HELIOS)

Zdrojové kódy webu provozovaného na Netlify (projekt `datec-clb-vysledky`, chráněno heslem).

**Web:** https://datec-clb-vysledky.netlify.app

Od verze 2.0.0 čte aplikace data **přímo z účetního deníku HELIOS** vlastní Netlify funkcí – **bez Make**
a bez importu hlavní knihy do CLB1. Tlačítko „Načtení HK“ tím přestalo být potřeba a bylo odstraněno.

## Co odkud

| Blok | Zdroj | Detail |
|---|---|---|
| Náklady · výnosy po měsících (DATEC, Centrum LB, obě firmy) | HELIOS `dbo.TabDenik` (Helios004 = DATEC, Helios005 = CLB) | posledních 12 měsíců + aktuální měsíc; náklady = účty 5xx (MD − DAL), výnosy = 6xx (DAL − MD), jen běžné zápisy (`Stav = 0`); Součet = kumulovaný rozdíl v roce; řádek Celkem = aktuální rok |
| Průběžné výsledky pojišťovny CLB | CLB1 `dbo.[SOFT-CLB-POJISTOVNY]` | data z Medistaru, beze změny |

Poznámka k rozdílu proti dřívějšímu výpočtu z CLB1: původní dotaz sčítal u nákladů jen stranu MD a u výnosů jen DAL.
Nový výpočet bere saldo účtu (MD − DAL), takže dobropisy a opravné zápisy snižují náklady. Liší se tím jen měsíce
s takovými zápisy (např. DATEC 12/2025 o 72 tis. Kč).

## Cesta k datům

SQL Server pouští jen pevnou IP serveru **jhn-apps** (VPS `95-216-201-2.sslip.io`); Netlify pevnou IP nemá.
Funkce proto volá `POST <JHN_APPS_URL>/api/apps/sql-dotaz` se serverovým klíčem (`JHN_APPS_API_KEY`).
Bez `JHN_APPS_URL` se použije přímé připojení (`SQL_*`), viz `.env.example`.

## Soubory

- `public/index.html` – frontend (jeden soubor, bez knihoven), se snímkem dat jako zálohou při výpadku
- `netlify/functions/api.mjs` → `src/api.mjs` (HTTP) → `src/data.mjs` (dotazy) → `src/db-jhnapps.mjs` / `src/db.mjs` (zdroj dat), `src/config.mjs` (verze, spojení)
- `test/` – testy nad mock databází a lokální dev server bez SQL Serveru
- `archiv/indexold.html` – původní verze stránky (jen pro porovnání)

## API
```
GET /api/health     → { ok, cas, verze, chraneno, zdroj }
GET /api/vysledky   → { ok, generated, rok, rows: { datec, clb }, poj, zdroje, chyby }
GET /api/diag       → { ok, zdroj, spojeni }     test SQL spojení (datec, clb, clb1)
```
Volitelný `API_KEY` chrání API (hlavička `x-app-key` nebo cookie `vysledky_key`, lze předat v adrese `?key=…`);
web je navíc chráněn heslem Netlify.

## Nasazení (Netlify)
1. Projekt `datec-clb-vysledky` je propojen s tímto repozitářem – změna ve větvi `main` se nasadí sama.
2. Environment variables: `JHN_APPS_URL=https://95-216-201-2.sslip.io`, `JHN_APPS_API_KEY` (API_KEY serveru jhn-apps, Secret),
   volitelně `API_KEY`. **Po změně proměnných spustit nový deploy** (Deploys → Trigger deploy).
3. Ověření: `/api/health` → `verze`, `zdroj`; `/api/diag` → tři spojení `ok: true`.

## Vývoj a testy
```
npm install
npm test                      # API + datová vrstva s mockem databáze
npm run dev                   # http://127.0.0.1:8790 – web s daty z mocku (bez SQL Serveru)
```

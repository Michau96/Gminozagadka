# Gminozgadka

Codzienna przeglądarkowa łamigłówka geograficzna oparta na oficjalnym podziale terytorialnym Polski. Gracz schodzi od województwa przez powiat do gminy. Jednostki i kody pochodzą z rejestru TERYT oraz Banku Danych Lokalnych GUS.

Gra działa w przeglądarce, bez konta i bez backendu. Postęp, seria i motyw zostają w `localStorage`. Nowa zagadka dnia startuje o północy czasu `Europe/Warsaw`.

## Cechy

- Lejek trzech etapów: województwo, powiat, gmina.
- W województwie i powiecie jest 5 punktowanych prób. Po piątym pudle można zgadywać dalej albo odsłonić odpowiedź, ale od 6. próby i po odsłonięciu etap daje 0 pkt. W gminie są 2 próby.
- Mapa SVG z granicami PRG. Kolor strzału zależy od odległości (haversine) i sąsiedztwa.
- Archiwum od **30.11.2026**, czyli Dnia 1. Wynik z archiwum trafia do historii, ale nie przedłuża serii.
- Runda zaczęta przed północą zostaje przy swoim numerze dnia. Wynik i seria zapisują się pod tą datą.
- Eksport i import postępów kodem `GZ1:` (historia, punkty, aktualna i najdłuższa seria) z sumą kontrolną.
- PWA: `public/manifest.json` i service worker rejestrowany w buildzie produkcyjnym.
- Tryb jasny i ciemny.

## Stack

- React 18 i TypeScript
- Vite 6
- Tailwind CSS 3
- `d3-geo` i `topojson-client` (mapa w aplikacji)
- `lucide-react` (ikony)
- `canvas-confetti`
- Node.js dla skryptów ETL
- W skryptach mapy i przyrody dodatkowo: `topojson-server`, `topojson-simplify`, `proj4`, `@turf/boolean-intersects`

## Uruchomienie lokalne

Wymagane są Node.js i npm.

1. Sklonuj repozytorium i zainstaluj zależności:

```bash
git clone https://github.com/Michau96/Gminozagadka.git
cd Gminozagadka
npm install
```

2. Zmienne środowiskowe są opcjonalne. Plik `.env` nie jest commitowany. Aplikacja wstaje bez niego.

| Zmienna | Gdzie | Po co |
| --- | --- | --- |
| `VITE_ANALYTICS_SCRIPT_URL` | build produkcyjny | Adres skryptu Plausible albo Umami. Puste: analityka się nie ładuje. |
| `VITE_ANALYTICS_TOKEN` | build produkcyjny | Identyfikator witryny (`data-website-id` / domena). |
| `GUS_API_KEY` | skrypty GUS | Nagłówek `X-ClientId` do BDL. Bez klucza obowiązuje limit niezarejestrowanego klienta. |
| `GUS_REFRESH=1` | `npm run update-gus` | Ignoruje cache `.cache/gus` i pobiera dane od nowa. |
| `SPATIAL_LIMIT` | `npm run enrich-spatial` | Ile nowych gmin przetworzyć, np. `10`. |
| `NID_REFRESH=1` | `npm run enrich-nid` | Pobiera CSV zabytków ponownie. |
| `NATURE_LIMIT` | `npm run enrich-nature` | Limit nowych gmin. |
| `OSM_LIMIT` | `npm run enrich-osm` | Limit zapytań do Overpass. |

Analityka nie używa cookies i nie pokazuje banera. Skrypt z `index.html` uruchamia się tylko poza `localhost`. Zdarzenia (`game_started`, `game_completed`, `result_shared`, `feedback_opened`) wysyła `src/utils/analytics.ts` wyłącznie gdy `import.meta.env.PROD` jest prawdziwe.

3. Serwer deweloperski:

```bash
npm run dev
```

Vite podaje lokalny adres, zwykle `http://localhost:5173/`.

`?dev=1` włącza tryb testowy: przycisk losuje zagadkę i nie zapisuje serii ani historii dnia. `?dev=1&puzzle=hel` otwiera zagadkę o podanym `id` (identyfikator z puli, nie numer dnia). Przeszłe dni harmonogramu ogląda się w Archiwum.

4. Build produkcyjny:

```bash
npm run build
npm run preview
```

`build` uruchamia `tsc --noEmit`, potem `vite build`.

## Potok danych

Źródła: GUS BDL, rejestr TERYT, granice PRG (GUGiK, przez GeoJSON), Wikipedia i Wikidata, Rejestr Zabytków Nieruchomych NID, GDOŚ CRFOP i PRNG oraz OpenStreetMap (Overpass API).

Odpowiedzi HTTP trzymane są w `.cache/` (GUS, mapa, przyroda). Wyniki przypisane do gmin leżą w `scripts/cache/` i nie są pobierane ponownie, dopóki rekord dla danego TERYT już istnieje.

| Komenda | Skrypt | Wynik |
| --- | --- | --- |
| `npm run update-gus` | `scripts/fetch-gus-data.mjs` | Hierarchia jednostek i wskaźniki BDL oraz centroidy. Zapis: `src/data/gus-database.json`. Cache: `.cache/gus`. |
| `npm run expand-puzzles` | `scripts/expand-puzzles.mjs` | Dobór puli gmin do koszyków `popularna` i `niszowa` (ziarno `20261130`). Zapis: `src/data/generated-zagadki.json`, `src/data/puzzle-pool.json`. Cache opisów: `scripts/cache/expand-wiki.json`. |
| `npm run enrich-wiki` | `scripts/enrich-wikipedia.mjs` | Opis, osoby i miejsca z Wikipedii i Wikidanych. Zapis: `src/data/wiki-enrichment.json`. |
| `npm run enrich-spatial` | `scripts/enrich-spatial-and-gus.mjs` | Sąsiedztwo z granic PRG, lesistość i sołectwa z BDL. Cache: `scripts/cache/spatial-gus.json`. |
| `npm run enrich-nid` | `scripts/enrich-nid.mjs` | Zabytki nieruchome NID. Surowe CSV: `scripts/cache/nid-raw.csv`. Tropy: `scripts/cache/nid-monuments.json`. |
| `npm run enrich-nature` | `scripts/enrich-nature-prng.mjs` | Parki i rezerwaty (GDOŚ) oraz rzeki, jeziora i szczyty (PRNG). Cache: `scripts/cache/nature-prng.json`, surowe pliki w `.cache/nature`. |
| `npm run enrich-osm` | `scripts/enrich-osm.mjs` | Autostrady, drogi ekspresowe i krajowe oraz stacje kolejowe. Cache: `scripts/cache/osm-infra.json`. |
| `npm run generate-schedule` | `scripts/generate-schedule.mjs` | 1000 dni od 30.11.2026 do pliku `src/data/schedule.json`. Najpierw składa tropy przez `scripts/expand-hints.mjs` i zapisuje `src/data/enriched-hints.json`. |
| `npm run fetch-map` | `scripts/fetch-accurate-map.mjs` | TopoJSON granic województw i powiatów. Zapis: `src/data/poland-topo.json`. |

Harmonogram jest deterministyczny (LCG, ziarno `20261130`):

- Dzień 1 to 30.11.2026. Numer dnia liczy `src/lib/daily.ts` w strefie `Europe/Warsaw`.
- Dni nieparzyste biorą koszyk `popularna`, parzyste `niszowa`.
- Sąsiednie dni nie powtarzają województwa.
- Gmina wraca do koszyka dopiero po wyczerpaniu jego cyklu.
- Gra czyta `src/data/schedule.json` wprost. Osobnego pliku szyfrowanego nie ma: odpowiedź i tak nie jest pokazywana przed końcem rundy.

Pomocnicze skrypty bez komendy npm: `expand-hints.mjs` (wołany przez generator harmonogramu), `fetch-gus-compare.mjs`, `generate-brand-assets.mjs`, `build-zagadki.mjs`, `extract-seeds.mjs`, `inspect-units.mjs`.

## Struktura katalogów

```text
src/
  components/   ekran gry, mapy, archiwum, statystyki, formularz błędu
  data/         zagadki, harmonogram, granice, wzbogacone tropy
  hooks/        stan rundy i fokus okien dialogowych
  lib/          logika gry, data warszawska, zapis, odległość
  utils/        analityka bez cookies
scripts/        ETL, selekcja puli, harmonogram, mapa
  cache/        lokalne wyniki wzbogacania (NID, OSM, przyroda, Wikipedia)
public/         manifest PWA, ikony, service worker, favicon
```

`src/data/zagadki.ts` trzyma ręcznie opisane zagadki i dokleja pulę z `generated-zagadki.json`. Mapa w runtime powstaje z `poland-topo.json` (`src/data/accurateMap.ts`).

## Autor

Gminozgadka jest darmowym projektem hobbystycznym, bez reklam i bez płatnych blokad. Kod jest na licencji Apache 2.0 (`LICENSE`).

Wsparcie: [buycoffee.to/michal-bogacz](https://buycoffee.to/michal-bogacz)

Uwagi o tropach i danych: `mic.bogacz@gmail.com` (w grze jest też formularz „Zgłoś błąd”).

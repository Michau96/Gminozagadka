# Audyt Gminozgadki

Data: 13.12.2026. Kod i dane z lokalnego repozytorium. Przeglądarka: Playwright (Chromium) na buildzie `npm run preview` pod `http://127.0.0.1:4173/`, widoki 1280×800 i 360×800. To nie jest wynik z aktualnego deployu na Vercel: ostatni push (`4bce367`) nie zawiera jeszcze poprawki linku w schowku ani deduplikacji osób przy wyświetlaniu.

## 1. Podsumowanie stanu aplikacji

Rozgrywka przechodzi trzy etapy do ekranu końcowego na desktopie i na mobile. Widać wynik do 1000 pkt, kompendium, porównanie z Polską i odliczanie do następnej zagadki. Tekst „Udostępnij wynik” zawiera host otwartej strony i nie zawiera `gminozgadka.pl`.

Ładowanie strony nie daje `console.error`, `pageerror` ani odpowiedzi 404/500 dla skryptów, stylów i ikon. Mapa Polski ma 16 województw i viewBox `0 0 640 720`. Modale (Jak grać, Statystyki z kopią postępu, Archiwum, zgłoszenie błędu) zamykają się klawiszem Escape. Tryb ciemny nie poszerza strony poza viewport, a stopka z kawą zostaje w kadrze.

Harmonogram ma 1000 dni i 224 unikalne zagadki. Każda z nich rozwiązuje się do rekordu zagadki. W krokach 1–4 i w profilu (etykieta wielkości oraz charakter) nie ma nazwy szukanej gminy ani jej powiatu. W 2486 gminach GUS ludność i powierzchnia są uzupełnione. Budżet na karcie profilu to poziom zamożności, a nie pusta liczba.

## 2. Wyniki audytu danych i anty-spoilerów

Skrypt: `node scripts/audit-data.mjs`.

| Sprawdzenie | Wynik |
| --- | --- |
| Dni harmonogramu | 1000 |
| Unikalne zagadki w harmonogramie | 224, wszystkie odnalezione (35 ręcznych + 189 wygenerowanych) |
| Rekordy wzbogaconych tropów | 35 |
| Zagadki z 4 albo 5 tropami | 35 (20 z czterema, 15 z pięcioma) |
| Zagadki z dokładnie 3 tropami | 189 |
| Zagadki z mniej niż 3 tropami | 0 |
| Spoiler: pełna nazwa gminy lub powiatu w tropie 1–4 albo w profilu | 0 |
| Spoiler: rdzeń nazwy na początku słowa | 0 |
| Puste `0` / `null` / `NaN` w ludności, współrzędnych albo poziomie budżetu zagadki | 0 |
| GUS: pusta ludność albo powierzchnia | 0 z 2486 |
| GUS: puste współrzędne | 1 gmina |
| Pary niemal identycznych zdań w tropach i kompendium | 32 gminy, wszystkie „ta sama osoba” |

Te 189 zagadek bez czwartego tropu to pula wygenerowana. Gra pokazuje wtedy trzy zdania z `generated-zagadki.json`. Cztery i pięć tropów mają tylko zagadki obecne w `enriched-hints.json`.

32 pary w danych to ten sam schemat: „Z tą okolicą związana jest osoba: …” oraz „Z tutejszą miejscowością związana jest postać: …”. Przykłady: Anna Haba (Sandomierz), Eugeniusz Waniek (Ustrzyki Dolne), Andrzej Gąsienica-Józkowy (Zakopane), Albert Sauer (Międzyzdroje). Bieżący kod przy wyświetlaniu zostawia jedną wzmiankę na nazwisko. Sam plik JSON nadal ma obie wersje, a deploy `4bce367` tej deduplikacji jeszcze nie ma.

Jedyna luka współrzędnych w GUS: „Wałbrzych od 2013”, puste `teryt`, `lat` i `lng`, powiat `dolnoslaskie-teryt-030210365000`. To drugi, niepodpięty wiersz obok właściwego Wałbrzycha. Nie wchodzi do harmonogramu.

## 3. Wykryte błędy i problemy UX (Desktop vs Mobile)

Przebieg Playwright na preview: testy ładowania, mapy województw, pełnej rozgrywki, modali i trybu ciemnego zaliczone na obu widokach. Etykiety powiatów na desktopie też. Jedyna czerwona asercja: nakładanie etykiet na mobile.

### Krytyczne

Brak usterek, które blokują przejście gry, zapis wyniku albo ładowanie strony.

### Średnie

- **Mobile 360×800, mapa powiatów świętokrzyskich.** Etykiety `kielecki` i skrót `Kie.` (Kielce, powiat grodzki) nachodzą na siebie. Na 1280×800 ta para się nie nakłada. Mapa województw nie ma nachodzących etykiet na żadnym z widoków.
- **Dwa przyciski „Zgłoś błąd”.** Jeden jest w karcie wyniku, drugi w stopce całej aplikacji. Playwright naliczył 2 na desktopie i na mobile. To nie jest podwójny montaż tego samego węzła, tylko dwa wejścia do tego samego formularza.
- **189 z 224 zagadek ma tylko 3 tropy.** Gracz szybciej wyczerpuje nowe zdania niż przy zagadkach z 4–5 tropami.
- **`og:url` i `og:image` wskazują `https://gminozgadka.pl/`.** Tytuł, opis i favicon są poprawne, ale podgląd w social mediach prowadzi na domenę, która nie jest adresem live (`gminozagadka.vercel.app`).

### Drobne szlify

- Główny plik JS ma 2205 KB (gzip 407 KB) i przekracza próg ostrzeżenia Vite 500 KB. W środku są baza GUS, topologia Polski, harmonogram i zagadki. Granice gmin ładują się osobno, po 39–89 KB na województwo.
- Manifest jest pod `/manifest.json`, nie pod `manifest.webmanifest`. Link w `index.html` jest spójny z plikiem, ikony 192, 512 i apple-touch są na miejscu.
- Wiersz „Wałbrzych od 2013” w bazie GUS nie ma TERYT ani współrzędnych.
- Skrypt audytu i asercja etykiet na mobile zostają w repozytorium. `npm run test:e2e` będzie czerwony na 360×800, dopóki `Kie.` i `kielecki` się nie rozjadą.

## 4. Metryki wydajności, SEO i PWA

Pełnego przebiegu Lighthouse nie uruchamiałem. Poniżej wagi buildu i tagi z `dist/index.html`.

| Zasób | Rozmiar |
| --- | --- |
| `dist/assets/index-*.js` | 2205 KB, gzip 407 KB |
| `dist/assets/index-*.css` | 37 KB, gzip 7,6 KB |
| `src/data/gus-database.json` (w bundlu) | 1443 KB |
| `src/data/poland-topo.json` (w bundlu) | 340 KB |
| `public/geo/gminy-*.json`, leniwie | 39–89 KB na województwo; największe mazowieckie, 89 KB |
| `favicon.svg`, `manifest.json`, ikony PNG | obecne i podlinkowane |

| Tag | Stan |
| --- | --- |
| `<title>` | Gminozgadka: Codzienna gra geograficzna o polskich gminach |
| `meta description` | jest |
| `og:title` | jest, zgodny z title |
| `og:description` | jest |
| `og:url` | `https://gminozgadka.pl/` (nie jest to host Vercel) |
| `favicon.svg` | `/favicon.svg` |
| manifest | `/manifest.json` (`standalone`, `lang: pl`, ikony 192 i 512) |

Najcięższy koszt startu to jeden bundle JS. Granice gmin nie wchodzą do niego i nie obciążają pierwszego ekranu.

import { useEffect, useState, type ReactNode } from "react";
import { Compass, Flame, MapPinned, Rows3, X } from "lucide-react";

const FAQ = [
  {
    question: "Skąd pochodzą dane i statystyki o gminach?",
    answer:
      "Wszystkie dane liczbowe (liczba mieszkańców, podział terytorialny, kody TERYT oraz wskaźniki gospodarcze) pochodzą z oficjalnych rejestrów Głównego Urzędu Statystycznego (BDL GUS), natomiast ciekawostki historyczne i znane postacie są weryfikowane na podstawie zasobów Wikipedii i Wikidanych.",
  },
  {
    question: "Czy w grze występują wszystkie 2477 gmin w Polsce?",
    answer:
      "Baza administracyjna obejmuje wszystkie polskie województwa, powiaty i gminy, natomiast jako zagadki dnia losowane są wyselekcjonowane, najciekawsze i najbardziej charakterystyczne gminy z całego kraju.",
  },
  {
    question: "Co się stanie, jeśli skończą mi się próby w danym etapie?",
    answer:
      "W województwie i powiecie jest 5 punktowanych prób. Po piątym pudle etap się nie zamyka: nad mapą pojawia się baner. Możesz zgadywać dalej albo odsłonić odpowiedź. Od 6. próby, i po odsłonięciu, za ten etap jest 0 pkt. W gminie masz 2 próby.",
  },
  {
    question: "Kiedy pojawia się nowa zagadka i jak działa Seria (Streak)?",
    answer:
      "Nowa zagadka dzienna publikowana jest codziennie o 00:00 czasu polskiego. Twoja seria rośnie za każdy dzień z rzędu, w którym ukończysz bieżącą zagadkę dnia.",
  },
  {
    question: "Czy mogę zagrać w zagadki z poprzednich dni?",
    answer:
      "Tak. Kliknij przycisk Archiwum w górnym menu, aby rozegrać dowolną zagadkę z przeszłości. Wyniki z Archiwum zapisują się w Twoich statystykach, ale nie wpływają na dzienną serię (Streak).",
  },
  {
    question: "Jak oblicza się miejsce w dziennym rankingu?",
    answer:
      "Twój wynik punktowy porównywany jest z rozkładem wyników innych graczy dla danej zagadki, uwzględniając poziom trudności konkretnej gminy.",
  },
  {
    question: "Kto jest twórcą gry?",
    answer:
      "Gminozgadka to niezależny projekt tworzony hobbystycznie po godzinach przez jedną osobę. Robię to z pasji do geografii, danych i codziennych łamigłówek przeglądarkowych.",
  },
  {
    question: "Czy gra jest darmowa?",
    answer:
      "Tak. Gra jest i pozostanie w 100% darmowa dla każdego. Bez płatnych blokad, subskrypcji i irytujących reklam zasłaniających ekran. Wszystkie koszty utrzymania domeny i infrastruktury pokrywam samodzielnie.",
  },
  {
    question: "Czy mogę wesprzeć twórcę?",
    answer: (
      <>
        Jeśli codzienne zgadywanie gmin sprawia Ci frajdę i chcesz dorzucić dobrowolną cegiełkę do utrzymania oraz rozwoju projektu, możesz postawić mi wirtualną kawę na profilu:{" "}
        <a
          href="https://buycoffee.to/michal-bogacz"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[#006837] underline underline-offset-2 hover:text-[#00512c] dark:text-emerald-300 dark:hover:text-emerald-200"
        >
          BuyCoffee (buycoffee.to/michal-bogacz)
        </a>
        . Z góry ogromnie dziękuję za każde wsparcie i pomoc w rozwijaniu gry! ☕
      </>
    ),
  },
];

export function HowToPlay({ welcome, onClose }: { welcome: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"play" | "faq">("play");
  const [open, setOpen] = useState<number | null>(0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-stone-950/50 p-3 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="howto-title"
        className="sheet flex max-h-[85vh] w-full max-w-[540px] flex-col overflow-hidden"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <h2 id="howto-title" className="font-display text-xl font-extrabold tracking-tight">
            Jak grać?
          </h2>
          <button type="button" aria-label="Zamknij" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-stone-300 bg-stone-100 dark:border-slate-600 dark:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mx-5 mb-3 grid grid-cols-2 gap-1 rounded-lg border border-stone-200 bg-stone-100 p-1 dark:border-slate-700 dark:bg-slate-800" role="tablist">
          <TabButton active={tab === "play"} onClick={() => setTab("play")}>
            Jak grać?
          </TabButton>
          <TabButton active={tab === "faq"} onClick={() => setTab("faq")}>
            FAQ
          </TabButton>
        </div>
        <div className="overflow-y-auto px-5 pb-5">
          {tab === "play" ? <Guide /> : <Faq open={open} onToggle={(index) => setOpen((current) => (current === index ? null : index))} />}
        </div>
        {welcome && (
          <div className="border-t border-stone-200 px-5 py-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="flex h-12 w-full items-center justify-center rounded-lg bg-[#006837] text-base font-semibold text-white"
            >
              Zaczynamy! 🗺️
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Guide() {
  return (
    <div className="space-y-3" role="tabpanel">
      <Block icon={<MapPinned className="h-5 w-5" />} title="Cel gry">
        Codziennie o północy pojawia się jedna tajemnicza gmina w Polsce. Namierz ją w 3 krokach: Województwo, Powiat, Gmina.
      </Block>
      <Block icon={<Flame className="h-5 w-5" />} title="Korzystaj z tropów i mapy">
        Na start widzisz profil gminy (wielkość, charakter, zamożność) i jedną wskazówkę. Pudło odblokowuje kolejny trop. Obszary na mapie zmieniają kolor wraz z odległością: im bardziej zielono, tym bliżej celu, a im bardziej czerwono, tym dalej. Widać też dystans w km i kierunek.
      </Block>
      <Block icon={<Compass className="h-5 w-5" />} title="System punktacji (max 1000 pkt)">
        <p>
          <strong>850 pkt za celność.</strong> Województwo (max 250) i powiat (max 350) mają po 5 punktowanych prób. Pierwsze trafienie daje pełną pulę. Kolejne ma niższą bazę i dolicza bonus za bliskość wcześniejszych pudeł. Od 6. próby etap jest za 0 pkt. Gmina: 250 albo 150 pkt, dwie próby.
        </p>
        <p className="mt-2">
          <strong>150 pkt za tempo.</strong> Po odgadnięciu gminy wynik poniżej 30 sekund daje pełny bonus ⚡.
        </p>
      </Block>
      <Block icon={<Rows3 className="h-5 w-5" />} title="Przykład wyniku">
        <p className="rounded-lg bg-white/80 px-3 py-2 text-xs font-semibold leading-relaxed dark:bg-slate-950/40">
          Województwo: 1. próba ✅ · Powiat: 2. próba (błąd 28 km) 🔥 · Gmina: 1. próba ✅
        </p>
      </Block>
    </div>
  );
}

function Faq({ open, onToggle }: { open: number | null; onToggle: (index: number) => void }) {
  return (
    <div className="divide-y divide-stone-200 dark:divide-slate-800" role="tabpanel">
      {FAQ.map((item, index) => {
        const expanded = open === index;
        return (
          <div key={item.question}>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => onToggle(index)}
              className="flex w-full items-start justify-between gap-3 py-3 text-left text-sm font-semibold"
            >
              {item.question}
              <span className="num text-stone-400" aria-hidden="true">
                {expanded ? "-" : "+"}
              </span>
            </button>
            {expanded && <p className="pb-3 text-sm leading-relaxed text-stone-600 dark:text-slate-300">{item.answer}</p>}
          </div>
        );
      })}
    </div>
  );
}

function Block({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="flex gap-3 rounded-lg bg-stone-50 p-3 dark:bg-slate-800">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#006837] text-white">{icon}</span>
      <div className="min-w-0 text-sm leading-relaxed">
        <h3 className="font-semibold">{title}</h3>
        <div className="mt-1 text-stone-600 dark:text-slate-300">{children}</div>
      </div>
    </section>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`h-10 rounded-md text-sm font-semibold ${active ? "border border-stone-300 bg-white text-stone-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100" : "text-stone-500 dark:text-slate-400"}`}
    >
      {children}
    </button>
  );
}

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { fold } from "../lib/geo";

interface Option {
  id: string;
  label: string;
}

interface ComboBoxProps {
  label: string;
  placeholder: string;
  options: Option[];
  disabledIds?: string[];
  disabled?: boolean;
  onSelect: (id: string) => void;
}

export function ComboBox({ label, placeholder, options, disabledIds = [], disabled, onSelect }: ComboBoxProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const filtered = useMemo(() => {
    const needle = fold(query.trim());
    return options
      .filter((option) => !disabledIds.includes(option.id))
      .filter((option) => !needle || fold(option.label).includes(needle))
      .slice(0, 12);
  }, [disabledIds, options, query]);

  return (
    <div className="relative">
      <label className="mb-2 block text-sm font-medium text-stone-600 dark:text-slate-300">{label}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
        <input
          value={query}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && filtered[0]) {
              event.preventDefault();
              onSelect(filtered[0].id);
              setQuery("");
              setOpen(false);
            }
          }}
          className="h-12 w-full rounded-lg border border-stone-200 bg-white pl-11 pr-4 text-base outline-none ring-stone-900 placeholder:text-stone-400 focus:ring-2 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:ring-slate-100"
        />
      </div>
      {open && !disabled && (
        <ul className="mt-2 max-h-64 space-y-1 overflow-auto rounded-lg border border-stone-200 bg-white p-1 shadow-[3px_3px_0_0_rgba(68,64,60,0.08)] dark:border-slate-700 dark:bg-slate-900">
          {filtered.length === 0 && <li className="px-3 py-3 text-sm text-stone-500">Brak wyników</li>}
          {filtered.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                className="min-h-12 w-full rounded-xl px-3 py-2 text-left text-base font-medium hover:bg-stone-100 dark:hover:bg-slate-800"
                onClick={() => {
                  onSelect(option.id);
                  setQuery("");
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

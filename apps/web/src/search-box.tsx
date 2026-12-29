import { Search } from "lucide-react";
import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import { useSite } from "./language";
import { docsPage, searchFile } from "./page";
import { type SearchEntry, search } from "./search";

const goTo = (path: string) => location.assign(path);

export function SearchBox({ open = goTo }: { open?: (path: string) => void }) {
  const { language, text } = useSite();
  const labels = text.search;
  const id = useId();
  const isLoading = useRef(false);
  const [entries, setEntries] = useState<SearchEntry[]>();
  const [hasFailed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [isShown, setShown] = useState(false);
  const results = useMemo(() => search(entries ?? [], query), [entries, query]);

  const load = async () => {
    setShown(true);
    if (isLoading.current) return;
    isLoading.current = true;
    try {
      const response = await fetch(searchFile(language));
      setEntries((await response.json()) as SearchEntry[]);
      setFailed(false);
    } catch {
      isLoading.current = false;
      setFailed(true);
    }
  };

  const addressOf = ({ page, anchor }: SearchEntry) =>
    `${docsPage(language, page)}${anchor ? `#${anchor}` : ""}`;

  const press = (event: KeyboardEvent) => {
    if (event.key === "Escape") setShown(false);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && results.length > 0) {
      event.preventDefault();
      setActive((active + step + results.length) % results.length);
    }
    const chosen = results[active];
    if (event.key === "Enter" && chosen) {
      event.preventDefault();
      setShown(false);
      open(addressOf(chosen.entry));
    }
  };

  const isOpen =
    isShown && query.trim() !== "" && (hasFailed || Boolean(entries));
  return (
    <search
      className="relative block"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShown(false);
      }}
    >
      <Search
        size={16}
        aria-hidden="true"
        className="absolute top-3.5 left-3 text-muted"
      />
      <input
        type="search"
        role="combobox"
        value={query}
        placeholder={labels.label}
        aria-label={labels.label}
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-activedescendant={
          isOpen && results.length > 0 ? `${id}-${active}` : undefined
        }
        onFocus={load}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setShown(true);
        }}
        onKeyDown={press}
        className="h-11 w-full rounded border border-control bg-canvas pr-3 pl-9 text-base"
      />
      <div
        hidden={!isOpen}
        className="absolute inset-x-0 top-full z-10 mt-1 max-h-[70vh] overflow-y-auto rounded border border-line bg-canvas shadow-lg md:right-auto md:w-105"
      >
        <div id={`${id}-list`} role="listbox" aria-label={labels.label}>
          {results.map(({ entry, excerpt }, index) => (
            <a
              key={addressOf(entry)}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              tabIndex={-1}
              href={addressOf(entry)}
              onClick={() => setShown(false)}
              className={`block border-line border-b px-3 py-2.5 last:border-b-0 hover:bg-soft ${
                index === active ? "bg-soft" : ""
              }`}
            >
              <span className="block font-medium text-[15px]">
                {entry.heading || entry.title}
              </span>
              <span className="block text-[13px] text-muted">
                {entry.heading ? `${entry.title} · ` : ""}
                {excerpt}
              </span>
            </a>
          ))}
        </div>
        {results.length === 0 ? (
          <p role="status" className="px-3 py-2.5 text-[15px]">
            {hasFailed ? labels.failed : labels.none}
          </p>
        ) : null}
      </div>
    </search>
  );
}

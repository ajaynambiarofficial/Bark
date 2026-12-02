import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, LoaderCircle, Search, X } from "lucide-react";
import { useModuleVisibility } from "../../modules/ModuleVisibilityContext";

interface SearchResult { id: string; type: string; title: string; subtitle: string; href: string }
const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";

export function GlobalSearch() {
  const { isEnabled } = useModuleVisibility();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onShortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    };
    const onOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onShortcut);
    document.addEventListener("mousedown", onOutside);
    return () => {
      window.removeEventListener("keydown", onShortcut);
      document.removeEventListener("mousedown", onOutside);
    };
  }, []);

  useEffect(() => {
    const value = query.trim();
    setActiveIndex(-1);
    if (value.length < 2) {
      setResults([]);
      setLoading(false);
      setError("");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void fetch(`${apiBase}/search?q=${encodeURIComponent(value)}`, { credentials: "include", signal: controller.signal })
        .then(async (response) => {
          const payload = await response.json() as { data?: { results?: SearchResult[] }; error?: { message?: string } };
          if (!response.ok) throw new Error(payload.error?.message ?? "Search is unavailable.");
          setResults(payload.data?.results ?? []);
        })
        .catch((caught: unknown) => {
          if (caught instanceof DOMException && caught.name === "AbortError") return;
          setResults([]);
          setError(caught instanceof Error ? caught.message : "Search is unavailable.");
        })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);

  if (!isEnabled("team.global-search")) return null;

  const visit = (result: SearchResult) => {
    navigate(result.href);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && results.length) {
      event.preventDefault(); setOpen(true); setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp" && results.length) {
      event.preventDefault(); setOpen(true); setActiveIndex((index) => index <= 0 ? results.length - 1 : index - 1);
    } else if (event.key === "Enter" && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault(); visit(results[activeIndex]!);
    }
  };

  return <div ref={rootRef} data-tour="team.global-search" className="relative min-w-0 w-full max-w-xl flex-1 px-2 sm:px-4" role="search">
    <label className="flex h-10 items-center gap-2 rounded-lg border border-default bg-input px-3 text-secondary focus-within:border-brand focus-within:ring-2 focus-within:ring-focus/30">
      {loading ? <LoaderCircle size={16} className="shrink-0 animate-spin" /> : <Search size={16} className="shrink-0" />}
      <input ref={inputRef} value={query} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
        placeholder="Search anything…" aria-label="Search across Bark" aria-autocomplete="list" aria-expanded={open && query.trim().length >= 2} aria-controls="global-search-results"
        className="min-w-0 flex-1 bg-transparent text-sm text-primary outline-none placeholder:text-muted" />
      {query ? <button type="button" onClick={() => { setQuery(""); inputRef.current?.focus(); }} aria-label="Clear search" className="rounded p-1 hover:bg-hover"><X size={14} /></button> : <kbd className="hidden rounded border border-default px-1.5 py-0.5 text-[10px] text-muted lg:inline">Ctrl K</kbd>}
    </label>
    {open && query.trim().length >= 2 && <div id="global-search-results" role="listbox" aria-label="Search results" className="absolute left-4 right-4 top-[calc(100%+8px)] z-50 max-h-[min(70vh,520px)] overflow-auto rounded-xl border border-default bg-elevated p-2 shadow-2xl md:left-4 md:right-4">
      {loading && results.length === 0 && <p className="px-3 py-5 text-center text-sm text-secondary">Searching Bark…</p>}
      {error && <p role="alert" className="px-3 py-4 text-sm text-error">{error}</p>}
      {!loading && !error && results.length === 0 && <p className="px-3 py-5 text-center text-sm text-secondary">No matches for “{query.trim()}”.</p>}
      {results.map((result, index) => <button key={`${result.type}-${result.id}`} type="button" role="option" aria-selected={activeIndex === index} onMouseEnter={() => setActiveIndex(index)} onClick={() => visit(result)}
        className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${activeIndex === index ? "bg-hover" : "hover:bg-hover"}`}>
        <span className="mt-0.5 rounded-md bg-subtle p-1.5 text-secondary"><Search size={14} /></span>
        <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium text-primary">{result.title}</span><span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-muted">{result.type}</span></span><span className="mt-0.5 block truncate text-xs text-secondary">{result.subtitle}</span></span>
        <ArrowRight size={14} className="mt-1 shrink-0 text-muted" />
      </button>)}
      {!loading && results.length > 0 && <p className="border-t border-default px-3 pt-2 text-[10px] text-muted">Use ↑ ↓ to navigate, Enter to open, Esc to close</p>}
    </div>}
  </div>;
}

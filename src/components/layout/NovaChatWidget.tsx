import { FormEvent, useEffect, useRef, useState } from "react";
import { Send, Sparkles, X } from "lucide-react";
import { dataSources } from "../../config/data-sources";

const avatarUrl = "/images/nova-avatar.png";
type Message = { role: "user" | "assistant"; text: string };

export function NovaChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [messages, busy]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = input.trim();
    if (!message || busy) return;
    setInput(""); setMessages((items) => [...items, { role: "user", text: message }]); setBusy(true);
    try {
      const response = await fetch(`${dataSources.internalApi.baseUrl}/nova/chat`, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }) });
      const result = await response.json() as { data?: { answer?: string }; error?: { message?: string } };
      if (!response.ok) throw new Error(result.error?.message ?? "Nova is unavailable right now.");
      setMessages((items) => [...items, { role: "assistant", text: result.data?.answer ?? "I couldn't form an answer just now." }]);
    } catch (error) {
      setMessages((items) => [...items, { role: "assistant", text: error instanceof Error ? error.message : "Nova is unavailable right now." }]);
    } finally { setBusy(false); }
  }

  return <>
    {open && <section role="dialog" aria-label="Nova chat" aria-modal="false" className="fixed bottom-[5.5rem] right-4 z-[70] flex max-h-[min(34rem,calc(100dvh-7rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-default bg-elevated text-primary shadow-[var(--shadow-menu)] sm:bottom-24 sm:right-6">
      <header className="flex items-center gap-3 bg-brand px-4 py-3.5 text-on-brand"><img src={avatarUrl} alt="" className="size-11 rounded-full border-2 border-white/70 object-cover" /><div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">Nova</h2><p className="mt-0.5 text-xs text-on-brand/80">Your Bark assistant</p></div><button ref={closeButtonRef} type="button" onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-lg hover:bg-white/15" aria-label="Close Nova chat"><X size={17} /></button></header>
      <div ref={listRef} aria-live="polite" className="flex min-h-56 flex-1 flex-col gap-3 overflow-y-auto bg-app px-3 py-4">
        {messages.length === 0 && <div className="my-auto text-center"><span className="mx-auto grid size-16 place-items-center rounded-full bg-brand-soft"><img src={avatarUrl} alt="" className="size-full rounded-full object-cover" /></span><p className="mt-3 flex justify-center gap-1.5 font-semibold"><Sparkles size={15} className="text-brand" />Hi, I’m Nova</p><p className="mt-1 text-sm text-secondary">Ask about today’s Bark bookings or clinic overview.</p></div>}
        {messages.map((item, index) => <p key={index} className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm leading-5 ${item.role === "user" ? "self-end bg-brand text-on-brand" : "self-start border border-default bg-elevated text-primary"}`}>{item.text}</p>)}
        {busy && <p className="self-start px-3 py-2 text-sm text-secondary">Nova is checking Bark…</p>}
      </div>
      <form onSubmit={send} className="flex items-center gap-2 border-t border-default bg-surface p-3"><input aria-label="Message Nova" value={input} onChange={(event) => setInput(event.target.value.slice(0, 500))} disabled={busy} maxLength={500} placeholder="Ask about Bark…" className="min-h-10 min-w-0 flex-1 rounded-xl border border-default bg-input px-3 text-sm text-primary placeholder:text-muted" /><button type="submit" disabled={busy || !input.trim()} aria-label="Send message" className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-on-brand disabled:opacity-50"><Send size={16} /></button></form>
      <p className="bg-surface px-3 pb-2 text-[10px] text-muted">Answers use a limited Bark snapshot. No customer contact or pet health details are sent.</p>
    </section>}
    <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close Nova chat" : "Open Nova chat"} aria-expanded={open} aria-haspopup="dialog" className="fixed bottom-4 right-4 z-[70] grid size-[4.25rem] place-items-center rounded-full border-2 border-elevated bg-brand shadow-[var(--shadow-menu)] transition-transform duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus-soft sm:bottom-6 sm:right-6"><img src={avatarUrl} alt="" className="size-full rounded-full object-cover" />{!open && <span className="absolute -left-[4.45rem] top-1/2 -translate-y-1/2 rounded-full border border-default bg-elevated px-3 py-1.5 text-xs font-semibold text-primary shadow-[var(--shadow-card)]">Nova</span>}</button>
  </>;
}

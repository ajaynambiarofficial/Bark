import { MessageCircle, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const avatarUrl = "/images/nova-avatar.png";

export function NovaChatWidget() {
  const [open, setOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return <>
    {open && <section role="dialog" aria-label="Nova chatbot preview" aria-modal="false" className="fixed bottom-[5.5rem] right-4 z-[70] flex max-h-[min(34rem,calc(100dvh-7rem))] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-default bg-elevated text-primary shadow-[var(--shadow-menu)] sm:bottom-24 sm:right-6">
      <header className="flex items-center gap-3 bg-brand px-4 py-3.5 text-on-brand">
        <img src={avatarUrl} alt="" className="size-11 shrink-0 rounded-full border-2 border-white/70 bg-white/20 object-cover" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Nova</h2>
          <p className="mt-0.5 text-xs text-on-brand/80">Your Bark assistant</p>
        </div>
        <span className="rounded-full bg-white/15 px-2 py-1 text-[10px] font-semibold tracking-wide">PREVIEW</span>
        <button ref={closeButtonRef} type="button" onClick={() => setOpen(false)} className="grid size-9 place-items-center rounded-lg text-on-brand hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label="Close Nova chat"><X size={17} /></button>
      </header>
      <div className="flex min-h-56 flex-1 flex-col items-center justify-center bg-app px-6 py-7 text-center">
        <span className="grid size-[4.5rem] place-items-center rounded-full bg-brand-soft p-1.5 ring-1 ring-brand/10"><img src={avatarUrl} alt="" className="size-full rounded-full object-cover" /></span>
        <p className="mt-4 flex items-center gap-1.5 text-base font-semibold text-primary"><Sparkles size={15} className="text-brand" aria-hidden="true" />Hi, I’m Nova</p>
        <p className="mt-2 max-w-[17rem] text-sm leading-6 text-secondary">I’m getting ready to help with your Bark questions. Chat will be available soon.</p>
        <div className="mt-5 flex items-center gap-2 rounded-full border border-default bg-surface px-3 py-1.5 text-xs font-medium text-muted"><MessageCircle size={14} aria-hidden="true" />Chat is coming soon</div>
      </div>
      <div className="flex items-center gap-2 border-t border-default bg-surface p-3">
        <input aria-label="Message Nova" disabled placeholder="Chat will be available soon" className="min-h-10 min-w-0 flex-1 rounded-xl border border-default bg-input px-3 text-sm text-muted placeholder:text-muted disabled:cursor-not-allowed" />
        <button type="button" disabled aria-label="Send message" className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-on-brand opacity-50"><Send size={16} /></button>
      </div>
    </section>}
    <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close Nova chat" : "Open Nova chat"} aria-expanded={open} aria-haspopup="dialog" className="fixed bottom-4 right-4 z-[70] grid size-[4.25rem] place-items-center rounded-full border-2 border-elevated bg-brand shadow-[var(--shadow-menu)] transition-transform duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus-soft sm:bottom-6 sm:right-6">
      <img src={avatarUrl} alt="" className="size-full rounded-full object-cover" />
      {!open && <span className="absolute -left-[4.45rem] top-1/2 -translate-y-1/2 rounded-full border border-default bg-elevated px-3 py-1.5 text-xs font-semibold text-primary shadow-[var(--shadow-card)]">Nova</span>}
    </button>
  </>;
}

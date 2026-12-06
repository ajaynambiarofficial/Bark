import { Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { defaultGuideFaqs, type GuideFaq } from "../features/guide/guide-faqs";

interface ApiEnvelope<T> { data: T; error?: { message?: string } }
interface Setting { key: string; value: unknown }
const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { ...init, credentials: "include", headers: { "content-type": "application/json", ...init?.headers } });
  const body = await response.json().catch(() => null) as ApiEnvelope<T> | null;
  if (!response.ok) throw new Error(body?.error?.message ?? "The request failed.");
  return body?.data as T;
}

function isFaqList(value: unknown): value is GuideFaq[] {
  return Array.isArray(value) && value.every((item) => item && typeof item.id === "string" && typeof item.category === "string" && typeof item.question === "string" && typeof item.answer === "string" && typeof item.active === "boolean");
}

export function AdminFaqPanel() {
  const [faqs, setFaqs] = useState<GuideFaq[]>(defaultGuideFaqs);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api<{ settings: Setting[] }>("/admin/settings").then((result) => {
      const saved = result.settings.find((setting) => setting.key === "guide.faqs")?.value;
      if (active && saved !== undefined) {
        if (!isFaqList(saved)) throw new Error("The saved FAQ configuration is invalid.");
        setFaqs(saved);
      }
    }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Could not load FAQs."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const update = (id: string, changes: Partial<GuideFaq>) => setFaqs((current) => current.map((faq) => faq.id === id ? { ...faq, ...changes } : faq));
  const add = () => setFaqs((current) => [...current, { id: crypto.randomUUID(), category: "General", question: "", answer: "", active: true }]);
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSaving(true); setError(null); setSuccess(null);
    try {
      await api("/admin/settings/guide.faqs", { method: "PUT", body: JSON.stringify({ value: faqs, description: "FAQs displayed in the Clinic Service Guide.", secret: false, reason }) });
      setSuccess("FAQs saved and published to the Clinic Service Guide."); setReason("");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Could not save FAQs."); }
    finally { setSaving(false); }
  };

  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold text-primary">Clinic Service Guide FAQs</h2><p className="mt-1 text-sm text-secondary">Add and edit answers shown in the guide. Only active FAQs appear to staff. Changes are recorded in the admin audit log.</p></div>
    {error && <p role="alert" className="rounded-lg border border-error-border bg-error-soft p-3 text-sm text-error">{error}</p>}
    {success && <p role="status" className="rounded-lg border border-success-border bg-success-soft p-3 text-sm text-success">{success}</p>}
    {loading ? <Card className="p-6 text-sm text-secondary">Loading FAQ configuration…</Card> : <form onSubmit={(event) => void save(event)} className="space-y-4">
      <div className="space-y-3">{faqs.map((faq) => <Card key={faq.id} className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium text-primary">Topic<input required maxLength={80} value={faq.category} onChange={(event) => update(faq.id, { category: event.target.value })} className="mt-1.5 min-h-10 w-full rounded-lg border border-input bg-input px-3 text-sm" /></label><label className="flex items-end gap-2 pb-2 text-sm text-primary"><input type="checkbox" checked={faq.active} onChange={(event) => update(faq.id, { active: event.target.checked })} />Published in guide</label></div>
        <label className="block text-sm font-medium text-primary">Question<input required maxLength={240} value={faq.question} onChange={(event) => update(faq.id, { question: event.target.value })} className="mt-1.5 min-h-10 w-full rounded-lg border border-input bg-input px-3 text-sm" /></label>
        <label className="block text-sm font-medium text-primary">Answer<textarea required maxLength={3000} rows={3} value={faq.answer} onChange={(event) => update(faq.id, { answer: event.target.value })} className="mt-1.5 w-full rounded-lg border border-input bg-input px-3 py-2 text-sm" /></label>
        <div className="flex justify-end"><Button type="button" variant="secondary" icon={<Trash2 size={15} />} onClick={() => setFaqs((current) => current.filter((candidate) => candidate.id !== faq.id))}>Remove FAQ</Button></div>
      </Card>)}</div>
      <Button type="button" variant="secondary" icon={<Plus size={16} />} onClick={add}>Add FAQ</Button>
      <label className="block text-sm font-medium text-primary">Reason for change<input required minLength={3} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1.5 min-h-10 w-full rounded-lg border border-input bg-input px-3 text-sm" placeholder="Why are these FAQs changing?" /></label>
      <div className="flex justify-end"><Button type="submit" disabled={saving || !faqs.length} icon={<Save size={15} />}>{saving ? "Saving…" : "Save FAQs"}</Button></div>
    </form>}
  </div>;
}

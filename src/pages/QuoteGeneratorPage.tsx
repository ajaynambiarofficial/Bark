import { useEffect, useMemo, useState } from "react";
import { Check, FileText, MessageCircle, Minus, Plus, Printer, Search, Trash2 } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

interface Clinic { id: string; name: string }
interface Service { id: string; sku: string; name: string; category: string; durationMinutes: number | null; price: number }
type OfferScope = "all" | "grooming" | "consultation" | "vaccination" | "procedures" | "surgery" | "laboratory";
type ServiceFilter = "all" | "consultation" | "vaccination" | "grooming" | "diagnostics" | "surgery" | "procedures" | "packages";
interface QuoteOffer { id: string; code: string; name: string; description: string; appliesTo: OfferScope; discountType: "percent" | "amount"; discountValue: number | string; minimumSubtotal: number | string }
interface QuoteLine extends Service { quantity: number; unitPrice: number }
interface ApiBody<T> { data: T; error?: { message?: string } }
interface QuoteSnapshot {
  reference: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  clinicName: string;
  offerName: string;
  codeReference: string;
  discountType: "percent" | "amount";
  discountInput: number;
  discountAppliesTo: OfferScope;
  lines: QuoteLine[];
}

const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";
const inputClass = "min-h-11 w-full rounded-lg border border-input bg-input px-3 text-sm text-primary";
const labelClass = "text-sm font-medium text-primary";
const currency = (amount: number | string) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(amount) || 0);

async function api<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { credentials: "include" });
  const body = await response.json().catch(() => null) as ApiBody<T> | null;
  if (!response.ok) throw new Error(body?.error?.message ?? "The clinic catalog could not be loaded.");
  return body?.data as T;
}

function isGroomingLine(line: Service) {
  return /groom|bath|express|trim/i.test(`${line.category} ${line.name}`) || /^(GROOM|NSGR|BATH)/i.test(line.sku);
}

const serviceFilters: { id: ServiceFilter; label: string }[] = [
  { id: "all", label: "All" }, { id: "consultation", label: "Consultations" }, { id: "vaccination", label: "Vaccines" },
  { id: "grooming", label: "Grooming" }, { id: "diagnostics", label: "Diagnostics" }, { id: "surgery", label: "Surgery" },
  { id: "procedures", label: "Procedures" }, { id: "packages", label: "Packages" },
];
function matchesServiceFilter(service: Service, filter: ServiceFilter): boolean {
  const text = `${service.category} ${service.name} ${service.sku}`.toLowerCase();
  if (filter === "all") return true;
  if (filter === "packages") return /package|subscription/i.test(text) || service.sku.startsWith("GROOM-PKG-");
  if (filter === "grooming") return isGroomingLine(service) && !matchesServiceFilter(service, "packages");
  if (filter === "diagnostics") return /diagnostic|laborator|blood test|test panel|lab test/i.test(text) || /^(DTLA|TMLA)/i.test(service.sku);
  if (filter === "vaccination") return /vaccin|immuni[sz]/i.test(text);
  if (filter === "surgery") return /surger|neuter|spay/i.test(text) || service.sku.startsWith("BARK-SURGERIES-");
  if (filter === "procedures") return /procedure/i.test(text);
  return /consult|health.?check/i.test(text) || /^(DTECGP|CONSULT)/i.test(service.sku);
}

function lineMatchesScope(line: Service, scope: OfferScope) {
  if (scope === "all") return true;
  if (scope === "grooming") return isGroomingLine(line);
  const text = `${line.category} ${line.name} ${line.sku}`.toLowerCase();
  if (scope === "vaccination") return /vaccin|immuni[sz]/i.test(text);
  if (scope === "surgery") return /surger|neuter|spay/i.test(text) || line.sku.startsWith("BARK-SURGERIES-");
  if (scope === "laboratory") return /laborator|diagnostic|blood test|test panel/i.test(text) || /^(DTLA|TMLA)/i.test(line.sku);
  if (scope === "procedures") return /procedure/i.test(text);
  return /consult|health.?check/i.test(text) || /^(DTECGP|CONSULT)/i.test(line.sku);
}

function scopeLabel(scope: OfferScope) {
  return scope === "all" ? "all services" : `${scope} services`;
}

function QuoteTotals({ lines, type, value, appliesTo }: { lines: QuoteLine[]; type: "percent" | "amount"; value: number; appliesTo: OfferScope }) {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const discountableSubtotal = lines.filter((line) => lineMatchesScope(line, appliesTo)).reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const discount = Math.min(discountableSubtotal, type === "percent" ? discountableSubtotal * Math.min(Math.max(value, 0), 100) / 100 : Math.max(value, 0));
  return <dl className="ml-auto w-full max-w-sm space-y-2 text-sm"><div className="flex justify-between gap-4"><dt className="text-secondary">Subtotal</dt><dd className="font-semibold tabular-nums text-primary">{currency(subtotal)}</dd></div><div className="flex justify-between gap-4"><dt className="text-secondary">Discount</dt><dd className="font-semibold tabular-nums text-success">−{currency(discount)}</dd></div><div className="flex justify-between gap-4 border-t border-default pt-2 text-base"><dt className="font-semibold text-primary">Estimated total</dt><dd className="font-bold tabular-nums text-primary">{currency(Math.max(0, subtotal - discount))}</dd></div></dl>;
}

export function QuoteGeneratorPage() {
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicId, setClinicId] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [offers, setOffers] = useState<QuoteOffer[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState("");
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [query, setQuery] = useState("");
  const [serviceFilter, setServiceFilter] = useState<ServiceFilter>("all");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [brochureType, setBrochureType] = useState("");
  const [brochureMessage, setBrochureMessage] = useState<string | null>(null);
  const [customerEmail, setCustomerEmail] = useState("");
  const [codeReference, setCodeReference] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "amount">("percent");
  const [discountInput, setDiscountInput] = useState(0);
  const [quote, setQuote] = useState<QuoteSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api<Clinic[]>("/catalog/clinics").then((rows) => {
      if (!active) return;
      setClinics(rows);
      setClinicId(rows[0]?.id ?? "");
    }).catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Could not load clinics."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!clinicId) { setServices([]); return; }
    setLoading(true);
    setError(null);
    void Promise.all([api<Service[]>(`/catalog/services?clinicId=${encodeURIComponent(clinicId)}&priceSource=master`), api<QuoteOffer[]>(`/catalog/offers?clinicId=${encodeURIComponent(clinicId)}`)])
      .then(([serviceRows, offerRows]) => { if (active) { setServices(serviceRows); setOffers(offerRows); setSelectedOfferId(""); } })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Could not load the clinic catalog."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [clinicId]);

  const selectedClinic = clinics.find((clinic) => clinic.id === clinicId);
  const selectedOffer = offers.find((offer) => offer.id === selectedOfferId);
  const visibleOffers = offers.filter((offer) => offer.appliesTo === "all" || lines.some((line) => lineMatchesScope(line, offer.appliesTo)));
  const appliedDiscountType = selectedOffer?.discountType ?? discountType;
  const appliedDiscountValue = selectedOffer ? Number(selectedOffer.discountValue) : discountInput;
  const discountAppliesTo = selectedOffer?.appliesTo ?? "all";
  const discountableSubtotal = lines.filter((line) => lineMatchesScope(line, selectedOffer?.appliesTo ?? "all")).reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);

  useEffect(() => {
    if (selectedOffer && selectedOffer.appliesTo !== "all" && !lines.some((line) => lineMatchesScope(line, selectedOffer.appliesTo))) {
      setSelectedOfferId("");
      setCodeReference("");
    }
  }, [selectedOffer, lines]);
  const filteredServices = useMemo(() => {
    const term = query.trim().toLowerCase();
    return services.filter((service) => matchesServiceFilter(service, serviceFilter) && (!term || [service.name, service.category, service.sku].some((value) => value.toLowerCase().includes(term))));
  }, [query, serviceFilter, services]);
  const adjustServiceQuantity = (service: Service, delta: number) => {
    setLines((current) => {
      const existing = current.find((line) => line.id === service.id);
      const quantity = Math.min(99, Math.max(0, (existing?.quantity ?? 0) + delta));
      if (quantity === 0) return current.filter((line) => line.id !== service.id);
      return existing
        ? current.map((line) => line.id === service.id ? { ...line, quantity } : line)
        : [...current, { ...service, quantity, unitPrice: service.price > 0 ? service.price : 0 }];
    });
    setQuote(null);
  };

  const setServiceIncluded = (service: Service, included: boolean) => {
    setLines((current) => {
      const existing = current.find((line) => line.id === service.id);
      if (!included) return current.filter((line) => line.id !== service.id);
      return existing ? current : [...current, { ...service, quantity: 1, unitPrice: service.price > 0 ? service.price : 0 }];
    });
    setQuote(null);
  };

  const updateLine = (id: string, changes: Partial<Pick<QuoteLine, "quantity" | "unitPrice">>) => {
    setLines((current) => current.map((line) => line.id === id ? { ...line, ...changes } : line));
    setQuote(null);
  };

  const generateQuote = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!lines.length || !selectedClinic) return;
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
    if (selectedOffer && discountableSubtotal < Number(selectedOffer.minimumSubtotal)) { setError(`This offer requires an eligible subtotal of at least ${currency(Number(selectedOffer.minimumSubtotal))}.`); return; }
    if (selectedOffer?.appliesTo !== "all" && selectedOffer && discountableSubtotal <= 0) { setError(`Add an eligible ${selectedOffer.appliesTo} service to use this offer.`); return; }
    setError(null);
    setQuote({ reference: `Q-${stamp}`, createdAt: now.toISOString(), customerName: customerName.trim() || "Pet parent", customerPhone, customerEmail, clinicName: selectedClinic.name, offerName: selectedOffer?.name ?? "", codeReference, discountType: appliedDiscountType, discountInput: appliedDiscountValue, discountAppliesTo, lines: lines.map((line) => ({ ...line })) });
  };

  const quoteSubtotal = quote?.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) ?? 0;
  const quoteDiscountableSubtotal = quote?.lines.filter((line) => lineMatchesScope(line, quote.discountAppliesTo)).reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) ?? quoteSubtotal;
  const quoteDiscount = quote ? Math.min(quoteDiscountableSubtotal, quote.discountType === "percent" ? quoteDiscountableSubtotal * Math.min(Math.max(quote.discountInput, 0), 100) / 100 : Math.max(quote.discountInput, 0)) : 0;

  return <div className="space-y-6">
    <PageHeader eyebrow="Pawcare" title="Quote generator" description="Build a clinic service estimate, apply an approved discount, and print or save the quote." action={quote ? <Button variant="secondary" icon={<Printer size={15} />} onClick={() => window.print()} className="print:hidden">Print / Save PDF</Button> : undefined} />
    {error && <p role="alert" className="rounded-lg border border-error-border bg-error-soft p-3 text-sm text-error">{error}</p>}

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(380px,0.75fr)] print:block">
      <div className="space-y-5 print:hidden">
        <Card className="p-5">
          <div><h2 className="text-base font-semibold text-primary">Add clinic services</h2><p className="mt-1 text-sm text-secondary">Search the services offered at the selected clinic.</p></div>
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter services by category">{serviceFilters.map(({ id, label }) => <button key={id} type="button" role="tab" aria-selected={serviceFilter === id} onClick={() => setServiceFilter(id)} className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${serviceFilter === id ? "bg-brand text-on-brand" : "border border-default bg-elevated text-secondary hover:bg-hover"}`}>{label}</button>)}</div>
          <label className="relative mt-4 block"><span className="sr-only">Search clinic services</span><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search service name or code" className={`${inputClass} pl-10`} /></label>
          {loading ? <p className="py-8 text-center text-sm text-muted">Loading clinic services…</p> : filteredServices.length ? <div className="mt-3 max-h-[620px] divide-y divide-default overflow-y-auto">{filteredServices.map((service) => { const line = lines.find((item) => item.id === service.id); const quantity = line?.quantity ?? 0; return <div key={service.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-primary">{service.name}</p><p className="mt-1 text-xs text-muted">{service.category} · {service.sku}{service.durationMinutes ? ` · ${service.durationMinutes} min` : ""}</p></div><div className="flex shrink-0 items-center gap-2"><div role="group" aria-label={`Quantity for ${service.name}`} className="inline-flex h-8 items-center rounded-lg border border-input bg-input"><button type="button" onClick={() => adjustServiceQuantity(service, -1)} disabled={quantity === 0} className="grid size-8 place-items-center rounded-l-lg text-secondary hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Decrease quantity of ${service.name}`}><Minus size={14} /></button><span className="min-w-6 text-center text-xs font-semibold tabular-nums text-primary">{quantity}</span><button type="button" onClick={() => adjustServiceQuantity(service, 1)} disabled={quantity >= 99} className="grid size-8 place-items-center rounded-r-lg text-secondary hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Increase quantity of ${service.name}`}><Plus size={14} /></button></div><span className="min-w-[5.25rem] text-right text-sm font-semibold tabular-nums text-primary">{service.price > 0 ? currency(service.price) : "Set price"}</span><button type="button" role="checkbox" aria-checked={Boolean(line)} aria-label={`${line ? "Remove" : "Add"} ${service.name} ${line ? "from" : "to"} quote`} onClick={() => setServiceIncluded(service, !line)} className={`grid size-8 shrink-0 place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${line ? "border-brand bg-brand text-on-brand" : "border-input bg-input text-transparent hover:border-brand"}`}><Check size={15} strokeWidth={3} aria-hidden="true" /></button></div></div>; })}</div> : <p className="py-8 text-center text-sm text-muted">No matching services at this clinic.</p>}
          <p className="mt-3 rounded-lg bg-info-soft p-3 text-xs leading-5 text-info">Some clinic service prices are not configured yet. Enter the approved rate in the quote before generating it.</p>
        </Card>
      </div>

      <div className="space-y-5">
        {!quote ? <form onSubmit={generateQuote} className="space-y-5">
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-semibold text-primary">Quote items</h2><p className="mt-1 text-sm text-secondary">Adjust quantities and clinic-approved unit rates.</p></div><span className="rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-secondary">{lines.length} item{lines.length === 1 ? "" : "s"}</span></div>
            {!lines.length ? <p className="mt-5 rounded-lg border border-dashed border-default p-8 text-center text-sm text-muted">Search and add one or more clinic services to start a quote.</p> : <div className="mt-4 divide-y divide-default">{lines.map((line) => <div key={line.id} className="grid grid-cols-[minmax(0,1fr)_110px_32px] items-center gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_130px_32px]"><div className="min-w-0"><p className="truncate text-sm font-semibold text-primary">{line.name}</p><div className="mt-1 flex flex-wrap items-center gap-2"><span className="text-xs text-muted">{line.sku}</span><div role="group" aria-label={`Quantity for ${line.name}`} className="inline-flex h-8 items-center rounded-lg border border-input bg-input"><button type="button" onClick={() => updateLine(line.id, { quantity: Math.max(1, line.quantity - 1) })} disabled={line.quantity <= 1} className="grid size-8 place-items-center rounded-l-lg text-secondary hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Decrease quantity of ${line.name}`}><Minus size={14} /></button><span className="min-w-6 text-center text-xs font-semibold tabular-nums text-primary">{line.quantity}</span><button type="button" onClick={() => updateLine(line.id, { quantity: Math.min(99, line.quantity + 1) })} disabled={line.quantity >= 99} className="grid size-8 place-items-center rounded-r-lg text-secondary hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Increase quantity of ${line.name}`}><Plus size={14} /></button></div></div></div><label className="text-xs font-medium text-secondary">Unit price<input type="number" min="0" step="0.01" value={line.unitPrice} onChange={(event) => updateLine(line.id, { unitPrice: Math.max(0, Number(event.target.value) || 0) })} className="mt-1 min-h-10 w-full rounded-lg border border-input bg-input px-2 text-sm text-primary" /></label><button type="button" onClick={() => { setLines((current) => current.filter((item) => item.id !== line.id)); setQuote(null); }} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-error-soft hover:text-error" aria-label={`Remove ${line.name}`}><Trash2 size={16} /></button></div>)}</div>}
          </Card>

        <Card className="space-y-4 p-5">
          <h2 className="text-base font-semibold text-primary">Customer and discount</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className={labelClass}>Customer name (optional)<input value={customerName} onChange={(event) => { setCustomerName(event.target.value); setQuote(null); }} className={inputClass} placeholder="Pet parent name" /></label>
            <label className={labelClass}>Phone<input required type="tel" value={customerPhone} onChange={(event) => { setCustomerPhone(event.target.value); setQuote(null); setBrochureMessage(null); }} className={inputClass} placeholder="Contact number" /></label>
            {customerPhone.trim() && <section className="rounded-xl border border-default bg-subtle/50 p-4 sm:col-span-2" aria-labelledby="brochure-heading">
              <div className="flex items-center gap-2"><MessageCircle size={17} className="text-brand" aria-hidden="true" /><h3 id="brochure-heading" className="text-sm font-semibold text-primary">Send a brochure on WhatsApp</h3></div>
              <p className="mt-1 text-xs text-secondary">Choose a brochure for {customerPhone.trim()}.</p>
              <label className={`${labelClass} mt-3 block`}>Brochure type<select value={brochureType} onChange={(event) => { setBrochureType(event.target.value); setBrochureMessage(null); }} className={`${inputClass} mt-1.5`}><option value="">Choose a brochure</option><option value="consultation">Consultation</option><option value="vaccination">Vaccination</option><option value="grooming">Grooming</option><option value="surgery">Surgery</option></select></label>
              <Button type="button" fullWidth disabled={!brochureType || customerPhone.replace(/\D/g, "").length < 8} icon={<MessageCircle size={16} />} className="mt-3" onClick={() => setBrochureMessage("WhatsApp brochure sending isn’t connected yet. No message was sent.")}>Send brochure</Button>
              {brochureMessage && <p role="status" className="mt-2 text-xs text-muted">{brochureMessage}</p>}
            </section>}
            <label className={labelClass}>Email (optional)<input type="email" value={customerEmail} onChange={(event) => { setCustomerEmail(event.target.value); setQuote(null); }} className={inputClass} placeholder="name@example.com" /></label>
            <label className={labelClass}>Clinic<select required value={clinicId} onChange={(event) => { setClinicId(event.target.value); setLines([]); setOffers([]); setSelectedOfferId(""); setCodeReference(""); setQuote(null); }} className={inputClass}><option value="">Choose clinic</option>{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}</select></label>
          </div>
          <div className="space-y-4 border-t border-default pt-4">
            <h3 className="text-sm font-semibold text-primary">Discount</h3>
            <label className={labelClass}>Configured offer<select value={selectedOfferId} onChange={(event) => { const offer = offers.find((candidate) => candidate.id === event.target.value); setSelectedOfferId(event.target.value); setCodeReference(offer?.code ?? ""); setQuote(null); setError(null); }} className={inputClass}><option value="">Manual approved discount</option>{visibleOffers.map((offer) => <option key={offer.id} value={offer.id}>{offer.name} · {offer.discountType === "percent" ? `${offer.discountValue}% off` : `${currency(offer.discountValue)} off`}{offer.appliesTo !== "all" ? ` · ${scopeLabel(offer.appliesTo)} only` : ""} ({offer.code})</option>)}</select></label>
            {!selectedOffer && <label className={labelClass}>Discount code / approval reference<input value={codeReference} onChange={(event) => { setCodeReference(event.target.value); setQuote(null); }} className={inputClass} placeholder="Enter the approved code or reference" /></label>}
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr]"><label className={labelClass}>Discount type<select disabled={Boolean(selectedOffer)} value={appliedDiscountType} onChange={(event) => { setDiscountType(event.target.value as "percent" | "amount"); setQuote(null); }} className={`${inputClass} disabled:opacity-60`}><option value="percent">Percentage</option><option value="amount">Fixed amount (₹)</option></select></label><label className={labelClass}>Discount value<input disabled={Boolean(selectedOffer)} type="number" min="0" max={appliedDiscountType === "percent" ? 100 : undefined} step="0.01" value={appliedDiscountValue} onChange={(event) => { setDiscountInput(Math.max(0, Number(event.target.value) || 0)); setQuote(null); }} className={`${inputClass} disabled:opacity-60`} /></label></div>
            {selectedOffer ? <p className="text-xs leading-5 text-info">{selectedOffer.description || `${selectedOffer.name} is configured for this clinic.`} {selectedOffer.appliesTo !== "all" ? `Applies to ${scopeLabel(selectedOffer.appliesTo)} only. ` : ""}Minimum eligible subtotal: {currency(Number(selectedOffer.minimumSubtotal))}.</p> : <p className="text-xs leading-5 text-muted">Use a configured offer or enter a discount approved for this customer. Manual discount values are recorded on the quote.</p>}
            <QuoteTotals lines={lines} type={appliedDiscountType} value={appliedDiscountValue} appliesTo={discountAppliesTo} />
            <Button type="submit" disabled={!lines.length || !customerPhone.trim() || !clinicId} fullWidth icon={<FileText size={16} />}>Generate quote</Button>
          </div>
        </Card>
        </form> : <Card className="quote-print p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-default pb-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-brand">Pawcare service estimate</p><h2 className="mt-1 text-xl font-bold text-primary">Quote {quote.reference}</h2><p className="mt-1 text-xs text-muted">Created {new Date(quote.createdAt).toLocaleString("en-IN")}</p></div><span className="rounded-lg bg-brand-soft px-3 py-2 text-sm font-semibold text-brand-strong">{quote.clinicName}</span></div>
          <div className="grid gap-2 border-b border-default py-4 text-sm sm:grid-cols-2"><p><span className="text-muted">Customer:</span> <strong className="text-primary">{quote.customerName}</strong></p><p><span className="text-muted">Phone:</span> <strong className="text-primary">{quote.customerPhone}</strong></p>{quote.customerEmail && <p className="sm:col-span-2"><span className="text-muted">Email:</span> <strong className="text-primary">{quote.customerEmail}</strong></p>}</div>
          <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-left text-sm"><thead><tr className="border-b border-default text-xs text-muted"><th className="py-3 pr-3 font-semibold">Service</th><th className="py-3 px-2 text-right font-semibold">Qty</th><th className="py-3 px-2 text-right font-semibold">Rate</th><th className="py-3 pl-2 text-right font-semibold">Amount</th></tr></thead><tbody className="divide-y divide-default">{quote.lines.map((line) => <tr key={line.id}><td className="py-3 pr-3 font-medium text-primary">{line.name}</td><td className="py-3 px-2 text-right tabular-nums">{line.quantity}</td><td className="py-3 px-2 text-right tabular-nums">{currency(line.unitPrice)}</td><td className="py-3 pl-2 text-right font-semibold tabular-nums">{currency(line.unitPrice * line.quantity)}</td></tr>)}</tbody></table></div>
          <dl className="ml-auto mt-4 w-full max-w-xs space-y-2 text-sm"><div className="flex justify-between gap-3"><dt className="text-secondary">Subtotal</dt><dd className="font-semibold tabular-nums text-primary">{currency(quoteSubtotal)}</dd></div><div className="flex justify-between gap-3"><dt className="text-secondary">Discount{quote.codeReference ? ` (${quote.codeReference})` : ""}</dt><dd className="font-semibold tabular-nums text-success">−{currency(quoteDiscount)}</dd></div>{quote.offerName && <div className="flex justify-between gap-3"><dt className="text-secondary">Offer</dt><dd className="font-medium text-primary">{quote.offerName}</dd></div>}<div className="flex justify-between gap-3 border-t border-default pt-2 text-base"><dt className="font-bold text-primary">Estimated total</dt><dd className="font-bold tabular-nums text-primary">{currency(Math.max(0, quoteSubtotal - quoteDiscount))}</dd></div></dl>
          <p className="mt-5 border-t border-default pt-4 text-xs leading-5 text-muted">This estimate is valid for 7 days. Final service availability and applicable taxes will be confirmed by the clinic.</p>
          <div className="mt-5 flex flex-wrap justify-between gap-2 print:hidden"><Button variant="secondary" onClick={() => setQuote(null)}>Edit quote</Button><Button variant="secondary" icon={<Printer size={15} />} onClick={() => window.print()}>Print / Save PDF</Button></div>
        </Card>}
      </div>
    </div>
    <style>{`@media print { body * { visibility: hidden !important; } .quote-print, .quote-print * { visibility: visible !important; } .quote-print { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; border: 0 !important; box-shadow: none !important; } }`}</style>
  </div>;
}

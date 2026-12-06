import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BadgePercent, BookOpen, Check, CircleHelp, ClipboardList, Clock3, Download, Eye, FileText, Mail, Map as MapIcon, MapPin, Package, Phone, Search, Stethoscope, X } from "lucide-react";
import { Card } from "../components/ui/Card";
import guideData from "../features/guide/guide-data.json";
import { defaultGuideFaqs, type GuideFaq } from "../features/guide/guide-faqs";

const ClinicMap = lazy(() => import("../features/guide/ClinicMap").then((module) => ({ default: module.ClinicMap })));

type GuideTab = "packages" | "services" | "contacts" | "locations" | "map" | "discounts" | "brochures" | "package-holders" | "faq" | "sops";
type PackageCategory = "all" | "wellness" | "grooming";
type ServiceCategory = "consultation" | "vaccination" | "grooming" | "procedures" | "surgery" | "laboratory";

interface WellnessItem {
  name: string;
  sku: string;
  catalogSku?: string;
  audience: string;
  price: number;
  mrp?: number;
  off?: string;
  inclusions: string[];
  perk?: string;
}
interface WellnessGroup { group: string; note: string; items: WellnessItem[] }
interface ConsultationReference { name: string; desc: string }
interface GroomingGuideline { icon: string; title: string; points: string[] }
interface Clinic {
  clinic: string; lat: number; lng: number; number: string; manager: string; email: string; phone: string;
  zone: string; address: string | null; hours: string;
}
interface EscalationContact { role: string; name: string; clinic: string; email: string; phone: string }
interface CatalogService { id: string; sku: string; name: string; category: string; durationMinutes: number | null; price: number; description: string; metadata: Record<string, unknown> }
interface ApiEnvelope<T> { data: T; error?: { message?: string } }

const wellnessGroups = guideData.WELLNESS_PACKAGES as WellnessGroup[];
const consultationReferences = guideData.CONSULTATION_PRICES as ConsultationReference[];
const groomingGuidelines = guideData.GROOMING_GUIDELINES as GroomingGuideline[];
const clinics = guideData.CLINIC_POC as Clinic[];
const escalationChain = guideData.ESCALATION_CHAIN as EscalationContact[];
const cxContacts = guideData.CLINIC_CX_POC as EscalationContact[];
const sourceUrl = "https://lokeshkrishna1705-prog.github.io/Healthcare_Offer_Sheet/";
const packageHoldersUrl = "https://script.google.com/a/macros/supertails.in/s/AKfycbyi0c4dhDKXMPtZ2SxfWHKO-nCcEiYrD6Hp-XjyqlLxt8G33lfOCb2Hhc1QXdvcXM2_iw/exec";
const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";

const mainTabs: { id: GuideTab; label: string; icon: typeof Package }[] = [
  { id: "services", label: "Services", icon: Stethoscope },
  { id: "packages", label: "Packages", icon: Package },
  { id: "contacts", label: "Clinic POC", icon: Phone },
  { id: "locations", label: "Clinic Location", icon: MapPin },
  { id: "map", label: "Find a Clinic", icon: MapIcon },
  { id: "discounts", label: "Discounts", icon: BadgePercent },
  { id: "brochures", label: "Brochure", icon: BookOpen },
  { id: "package-holders", label: "Package Holders", icon: FileText },
  { id: "faq", label: "FAQ", icon: CircleHelp },
  { id: "sops", label: "S.O.Ps", icon: ClipboardList },
];

const brochures = [
  { title: "Wellness & Vaccination", description: "Wellness and vaccination information for pet parents.", href: "/brochures/wellness-vaccination.pdf" },
  { title: "Surgery", description: "Surgical care and procedure information.", href: "/brochures/surgery.pdf" },
  { title: "Grooming", description: "Grooming packages and service information.", href: "/brochures/grooming.pdf" },
];

const serviceTabs: { id: ServiceCategory; label: string }[] = [
  { id: "consultation", label: "Consultation" },
  { id: "vaccination", label: "Vaccination" },
  { id: "grooming", label: "Grooming" },
  { id: "procedures", label: "Procedures" },
  { id: "surgery", label: "Surgery" },
  { id: "laboratory", label: "Laboratory" },
];
const serviceCardTone: Record<ServiceCategory, { border: string; badge: string; price: string }> = {
  consultation: { border: "border-l-info", badge: "bg-info-soft text-info", price: "text-info" },
  vaccination: { border: "border-l-warning", badge: "bg-warning-soft text-warning", price: "text-warning" },
  grooming: { border: "border-l-success", badge: "bg-success-soft text-success", price: "text-success" },
  procedures: { border: "border-l-brand", badge: "bg-brand-soft text-brand-strong", price: "text-brand-strong" },
  surgery: { border: "border-l-error", badge: "bg-error-soft text-error", price: "text-error" },
  laboratory: { border: "border-l-info", badge: "bg-info-soft text-info", price: "text-info" },
};

const rupees = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
function PriceBreakdown({ metadata }: { metadata: Record<string, unknown> }) {
  const prices = [
    ["New to Platform", metadata.priceNewToPlatform],
    ["New to Business", metadata.priceNewToBusiness],
    ["Clinical Repeat", metadata.priceClinicalRepeat],
  ].flatMap(([label, raw]) => {
    if (raw === null || raw === undefined || raw === "") return [];
    const value = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(value) ? [{ label: String(label), value }] : [];
  });
  if (!prices.length) return null;
  return <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-default pt-3 sm:grid-cols-3">{prices.map(({ label, value }) => <div key={label}><dt className="text-[10px] leading-4 text-muted">{label}</dt><dd className="text-xs font-semibold text-primary">{rupees(value)}</dd></div>)}</dl>;
}
const serviceDisplayName = (service: CatalogService) => service.name.trim() === service.sku ? String(service.metadata.sourceService ?? "").trim() || service.name : service.name;
const matches = (query: string, ...values: (string | number | undefined)[]) => {
  const normalized = query.trim().toLowerCase();
  return !normalized || values.some((value) => String(value ?? "").toLowerCase().includes(normalized));
};

function SearchBox({ value, onChange, placeholder, label, onClear }: { value: string; onChange(value: string): void; placeholder: string; label: string; onClear(): void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <label className="relative min-w-[220px] flex-1">
        <span className="sr-only">{label}</span>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="min-h-10 w-full rounded-[var(--radius-control)] border border-default bg-input pl-9 pr-3 text-sm text-primary placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" />
      </label>
      {value && <button type="button" onClick={onClear} className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-control)] border border-default bg-elevated px-3 text-xs font-semibold text-secondary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><X size={14} aria-hidden="true" />Clear</button>}
    </div>
  );
}

function PackageCard({ item }: { item: WellnessItem }) {
  return (
    <article className="flex h-full flex-col rounded-[var(--radius-md)] border border-default bg-elevated p-4 transition-colors hover:border-input-hover">
      <div className="flex items-start justify-between gap-2"><h4 className="font-semibold text-primary">{item.name}</h4>{item.off && <span className="shrink-0 rounded-full bg-error-soft px-2 py-1 text-[10px] font-bold text-error">{item.off}</span>}</div>
      <p className="mt-1 text-xs text-secondary">{item.audience}</p>
      <div className="mt-3 flex items-baseline gap-2"><span className="text-lg font-bold text-primary">{rupees(item.price)}</span>{item.mrp !== undefined && <span className="text-xs text-muted line-through">{rupees(item.mrp)}</span>}</div>
      <p className="mt-1 text-[11px] text-muted">SKU: {item.sku}</p>
      <div className="mt-3 border-t border-default pt-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Includes</p><ul className="mt-1.5 space-y-1">{item.inclusions.map((inclusion) => <li key={inclusion} className="flex gap-2 text-xs leading-5 text-secondary"><Check size={13} className="mt-1 shrink-0 text-success" aria-hidden="true" />{inclusion}</li>)}</ul></div>
      {item.perk && <p className="mt-3 rounded-[var(--radius-sm)] bg-brand-soft px-2.5 py-2 text-xs font-medium text-brand-strong">{item.perk}</p>}
    </article>
  );
}

function WellnessPackages({ query }: { query: string }) {
  const [catalog, setCatalog] = useState<CatalogService[]>([]);
  useEffect(() => {
    let active = true;
    void fetch(`${apiBase}/catalog/services`, { credentials: "include" })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as ApiEnvelope<CatalogService[]> | null;
        if (response.ok && active) setCatalog(body?.data ?? []);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const catalogBySku = new Map(catalog.map((service) => [service.sku, service]));
  const groups = wellnessGroups.map((group) => {
    const groupMatch = matches(query, group.group, group.note);
    const currentItems = group.items.map((item) => ({ ...item, price: item.catalogSku ? catalogBySku.get(item.catalogSku)?.price ?? item.price : item.price }));
    const items = query && !groupMatch ? currentItems.filter((item) => matches(query, item.name, item.sku, item.audience, item.off, item.inclusions.join(" "), item.perk)) : currentItems;
    return { ...group, items };
  }).filter((group) => group.items.length > 0);
  if (!groups.length) return <EmptyState title="No packages match" description="Try another search term or clear the search." />;
  return <div className="space-y-5">{groups.map((group) => <section key={group.group} className="space-y-3"><div><h3 className="text-base font-semibold text-primary">{group.group}</h3><p className="mt-1 text-sm text-secondary">{group.note}</p></div><div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{group.items.map((item) => <PackageCard key={item.sku} item={item} />)}</div></section>)}</div>;
}

function GroomingPackages({ query }: { query: string }) {
  const [catalog, setCatalog] = useState<CatalogService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void fetch(`${apiBase}/catalog/services`, { credentials: "include" })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as ApiEnvelope<CatalogService[]> | null;
        if (!response.ok) throw new Error(body?.error?.message ?? "The service catalog could not be loaded.");
        if (active) setCatalog(body?.data ?? []);
      })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "The service catalog could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const groomingServices = catalog.filter((service) => service.sku.startsWith("NSGR") || service.sku.startsWith("BARK-GROOM-") || /groom|bath|express|trim|add-on/i.test(service.category));
  const packageServices = groomingServices.filter((service) => service.sku.startsWith("GROOM-PKG-") || service.category === "Grooming Subscription");
  const regularServices = groomingServices.filter((service) => !packageServices.includes(service));
  const bestSellers = regularServices
    .filter((service) => /\bbest\s*selling\b/i.test(String(service.metadata.notes ?? "")))
    .filter((service) => matches(query, serviceDisplayName(service), service.sku, service.category, String(service.metadata.notes ?? "")))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const otherServices = regularServices.filter((service) => !/\bbest\s*selling\b/i.test(String(service.metadata.notes ?? "")));
  const groups = [...new Set(otherServices.map((service) => service.category))].sort((a, b) => a.localeCompare(b)).map((group) => ({ group, items: otherServices.filter((service) => service.category === group && matches(query, service.name, service.sku, service.category)) })).filter((group) => group.items.length);
  const subscriptions = packageServices.filter((service) => matches(query, service.name, service.sku, String(service.metadata.availability ?? ""), String(service.metadata.petType ?? "")));
  if (loading) return <Card className="p-8 text-center text-sm text-secondary">Loading the service catalog…</Card>;
  if (error) return <Card className="p-5 text-sm text-error">{error}</Card>;
  if (!bestSellers.length && !groups.length && !subscriptions.length) return <EmptyState title="No packages match" description="Try another search term or clear the search." />;
  return (
    <div className="space-y-5">
      {!!bestSellers.length && <section className="space-y-3"><div><h3 className="text-base font-semibold text-primary">Best selling grooming services</h3><p className="mt-1 text-sm text-secondary">Highlighted from the Grooming pricing sheet.</p></div><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{bestSellers.map((item) => { const displayName = serviceDisplayName(item); return <article key={item.id} className="rounded-[var(--radius-md)] border border-brand bg-elevated p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><span className="inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-strong">Best selling · {item.category}</span><p className="mt-2 text-sm font-semibold text-primary">{displayName}</p></div><div className="shrink-0 text-right"><span className="block text-[10px] text-muted">MRP</span><span className="text-sm font-bold text-primary">{rupees(item.price)}</span></div></div>{displayName !== item.name && <p className="mt-1 text-[10px] text-muted">SKU {item.sku}</p>}<PriceBreakdown metadata={item.metadata} /></article>; })}</div></section>}
      {groups.map((group) => <section key={group.group} className="space-y-3"><h3 className="text-base font-semibold text-primary">{group.group}</h3><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{group.items.map((item) => <article key={item.id} className="rounded-[var(--radius-md)] border border-default bg-elevated p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold text-primary">{item.name}</p><p className="mt-1 text-xs text-muted">SKU {item.sku}</p></div><div className="shrink-0 text-right"><span className="block text-[10px] text-muted">MRP</span><span className="text-sm font-bold text-primary">{rupees(item.price)}</span></div></div><PriceBreakdown metadata={item.metadata} /></article>)}</div></section>)}
      {!!subscriptions.length && <section className="space-y-3"><div><h3 className="text-base font-semibold text-primary">Grooming subscriptions</h3><p className="mt-1 text-sm text-secondary">Bundle price, total individual-visit MRP, and per-visit rate from the pricing sheet.</p></div><div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{subscriptions.map((item) => {
        const sessions = Number(item.metadata.sessions) || 1;
        const originalPrice = Number(item.metadata.originalPrice) || 0;
        const perVisitPrice = Number(item.metadata.pricePerVisit) || item.price / sessions;
        const savingsPercent = Number(item.metadata.savingsPercent) || (originalPrice > item.price ? Math.round((1 - item.price / originalPrice) * 100) : 0);
        const isAnyDay = String(item.metadata.availability ?? "Any day").toLowerCase() === "any day";
        const serviceTone = serviceCardTone.grooming;
        return <Card key={item.id} className={`group flex h-full flex-col overflow-hidden border border-default border-l-4 p-0 transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)] ${serviceTone.border}`}><div className="flex items-start justify-between gap-3 border-b border-default bg-success-soft/50 px-4 py-3"><div className="min-w-0"><h4 className="truncate text-sm font-semibold text-primary">{String(item.metadata.packageService ?? item.name)}</h4><div className="mt-2 flex flex-wrap gap-1.5"><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isAnyDay ? "bg-info-soft text-info" : "bg-success-soft text-success"}`}>{isAnyDay ? "Any day" : "Weekdays"}</span><span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-medium text-secondary">{sessions} visits</span><span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">{String(item.metadata.petType ?? "All pets")}</span></div></div>{savingsPercent > 0 && <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-bold text-success">Save {savingsPercent}%</span>}</div><div className="flex flex-1 flex-col px-4 py-3"><div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Bundle price</p><strong className={`mt-0.5 block text-xl leading-7 ${serviceTone.price}`}>{rupees(item.price)}</strong></div>{originalPrice > item.price && <div className="text-right"><p className="text-[10px] text-muted">Individual visit MRP</p><span className="text-sm text-muted line-through">{rupees(originalPrice)}</span></div>}</div><div className="mt-3 flex items-center justify-between rounded-lg bg-success-soft/70 px-3 py-2 text-xs"><span className="font-medium text-success">Per visit</span><strong className="text-success">{rupees(perVisitPrice)}</strong></div><p className="mt-2 truncate text-[10px] text-muted" title={item.sku}>SKU {item.sku}</p></div></Card>;
      })}</div></section>}
    </div>
  );
}

function PackageSection() {
  const [category, setCategory] = useState<PackageCategory>("grooming");
  const [query, setQuery] = useState("");
  const categories: { id: PackageCategory; label: string }[] = [{ id: "grooming", label: "Grooming" }, { id: "wellness", label: "Wellness" }, { id: "all", label: "All packages" }];
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex flex-wrap gap-2" role="tablist" aria-label="Package category">{categories.map(({ id, label }) => <button key={id} type="button" role="tab" aria-selected={category === id} onClick={() => setCategory(id)} className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${category === id ? "bg-brand text-on-brand" : "border border-default bg-elevated text-secondary hover:bg-hover"}`}>{label}</button>)}</div><div className="w-full sm:max-w-sm"><SearchBox value={query} onChange={setQuery} placeholder="Search packages, pet type, SKU…" label="Search packages" onClear={() => setQuery("")} /></div></div>
      {(category === "all" || category === "wellness") && <WellnessPackages query={query} />}
      {(category === "all" || category === "grooming") && <GroomingPackages query={query} />}
    </div>
  );
}

function ServiceSection() {
  const [category, setCategory] = useState<ServiceCategory>("consultation");
  const [services, setServices] = useState<CatalogService[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`${apiBase}/catalog/services`, { credentials: "include" })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as ApiEnvelope<CatalogService[]> | null;
        if (!response.ok) throw new Error(body?.error?.message ?? "The service catalog could not be loaded.");
        if (active) setServices(body?.data ?? []);
      })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "The service catalog could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedServices = useMemo(() => services.filter((service) => {
    const serviceCategory = service.category.toLowerCase();
    const isSubscriptionPackage = service.sku.startsWith("GROOM-PKG-") || serviceCategory === "grooming subscription";
    const categoryMatch = category === "consultation" ? serviceCategory === "consultation"
      : category === "vaccination" ? serviceCategory.startsWith("vaccination")
        : category === "grooming" ? (service.sku.startsWith("NSGR") || service.sku.startsWith("BARK-GROOM-") || /groom|bath|express|trim|add-on/i.test(serviceCategory))
          : category === "procedures" ? serviceCategory === "procedures"
            : category === "surgery" ? serviceCategory.startsWith("surgery")
              : serviceCategory.startsWith("laboratory");
    return !isSubscriptionPackage && categoryMatch && matches(query, serviceDisplayName(service), service.sku, service.category, service.description, String(service.metadata.notes ?? ""));
  }).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)), [category, query, services]);
  const bestSellingServices = category === "grooming" ? selectedServices.filter((service) => /\bbest\s*selling\b/i.test(String(service.metadata.notes ?? ""))) : [];
  const regularServices = category === "grooming" ? selectedServices.filter((service) => !/\bbest\s*selling\b/i.test(String(service.metadata.notes ?? ""))) : selectedServices;
  const renderServiceCard = (service: CatalogService) => {
    const reference = category === "consultation" ? consultationReferences.find((item) => item.name.toLowerCase().includes("follow") === service.name.toLowerCase().includes("follow")) : undefined;
    const description = service.description || reference?.desc;
    const tone = serviceCardTone[category];
    return <Card key={service.id} className={`flex h-full flex-col border-l-4 p-4 ${tone.border}`}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${tone.badge}`}>{service.category}</span><h3 className="mt-2 font-semibold text-primary">{serviceDisplayName(service)}</h3></div><div className="shrink-0 text-right"><span className="block text-[10px] text-muted">MRP</span><span className={`text-base font-bold ${tone.price}`}>{rupees(service.price)}</span></div></div><p className="mt-1 text-[11px] text-muted">SKU {service.sku}</p><PriceBreakdown metadata={service.metadata} />{description && <p className="mt-3 text-sm leading-5 text-secondary">{description}</p>}</Card>;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Service category">{serviceTabs.map(({ id, label }) => <button key={id} type="button" role="tab" aria-selected={category === id} onClick={() => setCategory(id)} className={`min-h-9 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${category === id ? "bg-brand text-on-brand" : "border border-default bg-elevated text-secondary hover:bg-hover"}`}>{label}</button>)}</div>
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold text-primary">{serviceTabs.find((item) => item.id === category)?.label} pricing</h2><p className="mt-1 text-sm text-secondary">Current rates and service details from Bark’s catalog.</p></div><span className="text-xs text-muted">{selectedServices.length} services</span></div>
        <SearchBox value={query} onChange={setQuery} placeholder="Search service, category, or SKU" label="Search services" onClear={() => setQuery("")} />
        {loading ? <Card className="p-8 text-center text-sm text-secondary">Loading the service catalog...</Card> : error ? <Card className="p-5 text-sm text-error">{error}</Card> : selectedServices.length ? <div className="space-y-5">
          {!!bestSellingServices.length && <section className="space-y-3"><div><h3 className="text-base font-semibold text-primary">Best selling grooming services</h3><p className="mt-1 text-sm text-secondary">Highlighted from the Grooming pricing sheet.</p></div><div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{bestSellingServices.map(renderServiceCard)}</div></section>}
          {!!regularServices.length && <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{regularServices.map(renderServiceCard)}</div>}
        </div> : <EmptyState title="No services in this category yet" description="New prices will appear here when they are added to the catalog." />}
      </section>
      {category === "grooming" && <section className="space-y-3"><div><h2 className="text-lg font-semibold text-primary">Grooming guidelines & eligibility</h2><p className="mt-1 text-sm text-secondary">Review these requirements before confirming a grooming appointment.</p></div><div className="grid gap-3 md:grid-cols-2">{groomingGuidelines.map((guideline) => <Card key={guideline.title} className="p-5"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-lg" aria-hidden="true">{guideline.icon}</span><div><h3 className="font-semibold text-primary">{guideline.title}</h3><ul className="mt-2 space-y-2">{guideline.points.map((point) => <li key={point} className="text-sm leading-6 text-secondary">{point}</li>)}</ul></div></div></Card>)}</div></section>}
    </div>
  );
}

function ClinicContactCard({ clinic }: { clinic: Clinic }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3"><div><span className="rounded-full bg-brand-soft px-2.5 py-1 text-[10px] font-semibold text-brand-strong">Clinic Head</span><h3 className="mt-3 text-base font-semibold text-primary">{clinic.clinic}</h3></div><a href={`tel:${clinic.number.replace(/\s/g, "")}`} aria-label={`Call ${clinic.clinic}`} className="grid size-9 shrink-0 place-items-center rounded-full bg-success-soft text-success hover:bg-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><Phone size={16} /></a></div>
      <dl className="mt-3 space-y-2 text-xs"><div><dt className="inline text-muted">Clinic line: </dt><dd className="inline font-semibold text-primary">{clinic.number}</dd></div><div><dt className="inline text-muted">Clinic Head: </dt><dd className="inline font-semibold text-primary">{clinic.manager}</dd></div><div className="flex items-start gap-1.5"><dt className="shrink-0 text-muted">Phone:</dt><dd><a className="text-secondary underline-offset-2 hover:text-brand-strong hover:underline" href={`tel:${clinic.phone}`}>{clinic.phone}</a></dd></div><div className="flex items-start gap-1.5"><dt className="mt-0.5 shrink-0 text-muted"><Mail size={13} /></dt><dd className="min-w-0"><a className="break-all text-secondary underline-offset-2 hover:text-brand-strong hover:underline" href={`mailto:${clinic.email}`}>{clinic.email}</a></dd></div></dl>
      {clinic.zone && <div className="mt-4 border-t border-default pt-3 text-xs text-secondary">Zone: <strong className="text-primary">{clinic.zone}</strong><span className="text-muted"> · use the operations POCs below for escalation.</span></div>}
    </Card>
  );
}

function POCContactCard({ contact }: { contact: EscalationContact }) {
  return <Card className="p-5"><span className="rounded-full bg-info-soft px-2.5 py-1 text-[10px] font-semibold text-info">{contact.clinic}</span><h3 className="mt-3 font-semibold text-primary">{contact.name}</h3><p className="mt-1 text-sm text-secondary">{contact.role}</p><div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs"><a href={`tel:${contact.phone}`} className="inline-flex items-center gap-1.5 text-secondary hover:text-brand-strong"><Phone size={13} />{contact.phone}</a><a href={`mailto:${contact.email}`} className="inline-flex items-center gap-1.5 break-all text-secondary hover:text-brand-strong"><Mail size={13} />{contact.email}</a></div></Card>;
}

function ClinicDirectory() {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => clinics.filter((clinic) => matches(query, clinic.clinic, clinic.manager, clinic.number, clinic.phone, clinic.email, clinic.zone)), [query]);
  return (
    <div className="space-y-6">
      <section className="space-y-4"><div><h2 className="text-lg font-semibold text-primary">Clinic directory</h2><p className="mt-1 text-sm text-secondary">Call the clinic line or contact the Clinic Head listed for that location.</p></div><SearchBox value={query} onChange={setQuery} placeholder="Search clinic, head, phone, or email…" label="Search clinic contacts" onClear={() => setQuery("")} />
        {filtered.length ? <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{filtered.map((clinic) => <ClinicContactCard key={clinic.clinic} clinic={clinic} />)}</div> : <EmptyState title="No clinics match" description="Try another search term." />}
      </section>
      {!query && <>
        <section className="space-y-3"><div><h2 className="text-lg font-semibold text-primary">Clinic operations contacts</h2><p className="mt-1 text-sm leading-6 text-secondary">Operations POCs listed in the shared pricing workbook.</p></div><div className="grid gap-3 md:grid-cols-2">{escalationChain.map((contact) => <POCContactCard key={contact.email} contact={contact} />)}</div></section>
        <section className="space-y-3"><div><h2 className="text-lg font-semibold text-primary">Clinic CX contacts</h2><p className="mt-1 text-sm leading-6 text-secondary">Central calling POCs listed in the shared pricing workbook.</p></div><div className="grid gap-3 md:grid-cols-2">{cxContacts.map((contact) => <POCContactCard key={contact.email} contact={contact} />)}</div></section>
      </>}
    </div>
  );
}
function ClinicLocations() {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => clinics.filter((clinic) => matches(query, clinic.clinic, clinic.address ?? "", clinic.hours)), [query]);
  return (
    <div className="space-y-4"><div><h2 className="text-lg font-semibold text-primary">All clinic locations</h2><p className="mt-1 text-sm text-secondary">Find an address and open directions in Google Maps.</p></div><SearchBox value={query} onChange={setQuery} placeholder="Search clinic or area…" label="Search clinic locations" onClear={() => setQuery("")} />
      {filtered.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{filtered.map((clinic) => <Card key={clinic.clinic} className="p-5"><span className="rounded-full bg-info-soft px-2.5 py-1 text-[10px] font-semibold text-info">Clinic location</span><h3 className="mt-3 text-base font-semibold text-primary">{clinic.clinic}</h3>{clinic.address ? <p className="mt-2 flex items-start gap-2 text-sm leading-5 text-secondary"><MapPin size={15} className="mt-0.5 shrink-0 text-muted" />{clinic.address}</p> : <p className="mt-2 flex items-start gap-2 text-sm italic text-muted"><MapPin size={15} className="mt-0.5 shrink-0" />Address not confirmed yet</p>}<p className="mt-3 flex items-center gap-2 border-t border-default pt-3 text-xs font-medium text-secondary"><Clock3 size={14} className="text-muted" />{clinic.hours}</p><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${clinic.clinic} Supertails ${clinic.address ?? "Bengaluru"}`)}`} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] bg-brand-soft px-3 text-xs font-semibold text-brand-strong hover:bg-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">Get directions <ArrowUpRight size={14} /></a></Card>)}</div> : <EmptyState title="No clinics match" description="Try another search term." />}
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return <div className="rounded-[var(--radius-md)] border border-dashed border-default bg-subtle/50 px-6 py-12 text-center"><Search size={24} className="mx-auto text-muted" aria-hidden="true" /><h3 className="mt-3 font-semibold text-primary">{title}</h3><p className="mt-1 text-sm text-muted">{description}</p></div>;
}

function BrochureSection() {
  return <div className="space-y-4">
    <div><h2 className="text-lg font-semibold text-primary">Brochures</h2><p className="mt-1 text-sm text-secondary">Open a brochure to view it in your browser, or download a copy to share.</p></div>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{brochures.map((brochure) => <Card key={brochure.href} className="flex flex-col p-5">
      <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-brand-strong"><BookOpen size={18} aria-hidden="true" /></span>
      <h3 className="mt-4 font-semibold text-primary">{brochure.title}</h3><p className="mt-1 flex-1 text-sm leading-5 text-secondary">{brochure.description}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <a href={brochure.href} target="_blank" rel="noreferrer" aria-label={`View ${brochure.title} brochure`} className="inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-control)] bg-brand px-3.5 text-sm font-semibold text-on-brand hover:bg-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><Eye size={15} aria-hidden="true" />View</a>
        <a href={brochure.href} download aria-label={`Download ${brochure.title} brochure`} className="inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-control)] border border-default bg-elevated px-3.5 text-sm font-semibold text-secondary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><Download size={15} aria-hidden="true" />Download</a>
      </div>
    </Card>)}</div>
  </div>;
}

function GuidePlaceholderSection({ title, description }: { title: string; description: string }) {
  return <Card className="p-5 sm:p-6">
    <h2 className="text-lg font-semibold text-primary">{title}</h2>
    <p className="mt-1 text-sm text-secondary">{description}</p>
    <p className="mt-5 rounded-[var(--radius-md)] border border-dashed border-default bg-subtle/50 p-5 text-center text-sm text-muted">Content will be added here.</p>
  </Card>;
}

function PackageHoldersSection() {
  const canEmbedPackageHolders = typeof window !== "undefined"
    && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  return <section className="space-y-4" aria-labelledby="package-holders-title">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h2 id="package-holders-title" className="text-lg font-semibold text-primary">Package Holders</h2><p className="mt-1 text-sm text-secondary">Search subscription records by phone number, pet parent, or pet name. Use the clinic and package filters in the lookup.</p></div>
      <a href={packageHoldersUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-default bg-elevated px-3.5 text-sm font-semibold text-secondary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ArrowUpRight size={15} aria-hidden="true" />Open lookup separately</a>
    </div>
    {canEmbedPackageHolders ? <div className="overflow-hidden rounded-[var(--radius-lg)] border border-default bg-surface">
      <iframe title="BLR Clinic Subscriptions package holder lookup" src={packageHoldersUrl} loading="lazy" referrerPolicy="no-referrer" className="block h-[min(82vh,1100px)] min-h-[680px] w-full bg-surface max-sm:min-h-[760px]" />
    </div> : <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-[var(--radius-lg)] border border-default bg-surface px-6 py-10 text-center">
      <div className="max-w-lg">
        <p className="font-semibold text-primary">Open the package holder lookup</p>
        <p className="mt-2 text-sm leading-6 text-secondary">Google is blocking this lookup inside the live Bark page. Open it in a separate tab and sign in with your Supertails account if prompted.</p>
      </div>
      <a href={packageHoldersUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-primary px-4 text-sm font-semibold text-on-primary hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ArrowUpRight size={15} aria-hidden="true" />Open lookup</a>
    </div>}
    {canEmbedPackageHolders && <p className="text-xs leading-5 text-muted">This lookup is provided by the BLR Clinic Subscriptions script. Search access follows the Google script’s access settings.</p>}
  </section>;
}

function FaqSection() {
  const [faqs, setFaqs] = useState<GuideFaq[]>(defaultGuideFaqs);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All topics");
  useEffect(() => {
    let active = true;
    void fetch(`${apiBase}/public/guide-faqs`).then((response) => response.ok ? response.json() as Promise<{ data?: GuideFaq[] }> : null)
      .then((body) => { if (active && Array.isArray(body?.data)) setFaqs(body.data); }).catch(() => { /* Keep the built-in guide FAQs available if the server is offline. */ });
    return () => { active = false; };
  }, []);
  const categories = ["All topics", ...Array.from(new Set(faqs.map((faq) => faq.category)))];
  const normalizedQuery = query.trim().toLowerCase();
  const results = faqs.filter((faq) => (category === "All topics" || faq.category === category)
    && (!normalizedQuery || `${faq.category} ${faq.question} ${faq.answer}`.toLowerCase().includes(normalizedQuery)));

  return <section className="space-y-4" aria-labelledby="guide-faq-title">
    <div><h2 id="guide-faq-title" className="text-lg font-semibold text-primary">Frequently asked questions</h2><p className="mt-1 text-sm text-secondary">Quick answers about packages, services, clinic details, and using this guide.</p></div>
    <SearchBox value={query} onChange={setQuery} placeholder="Search questions and answers…" label="Search FAQs" onClear={() => setQuery("")} />
    <div className="flex flex-wrap gap-2" aria-label="Filter FAQs by topic">{categories.map((item) => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={`min-h-9 rounded-full px-3.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${category === item ? "bg-brand text-on-brand" : "border border-default bg-elevated text-secondary hover:bg-hover"}`}>{item}</button>)}</div>
    <p className="text-xs text-muted" aria-live="polite">{results.length} answer{results.length === 1 ? "" : "s"}</p>
    {results.length ? <div className="space-y-2">{results.map((faq) => <details key={faq.question} className="group rounded-[var(--radius-md)] border border-default bg-surface p-4">
      <summary className="cursor-pointer list-none pr-6 text-sm font-semibold text-primary marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">{faq.question}<span className="float-right text-brand transition-transform group-open:rotate-45" aria-hidden="true">+</span></summary>
      <p className="mt-3 border-t border-default pt-3 text-sm leading-6 text-secondary">{faq.answer}</p>
    </details>)}</div> : <Card className="p-6 text-center text-sm text-secondary">No FAQs match your search. Try another term or topic.</Card>}
  </section>;
}

export function GuidePage() {
  const [tab, setTab] = useState<GuideTab>("services");
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-brand"><BookOpen size={14} aria-hidden="true" />Team reference</p>
          <h1 className="text-[clamp(1.65rem,3vw,2rem)] font-semibold tracking-[-0.035em] text-primary">Clinic Service Guide</h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-6 text-secondary">Packages, service details, clinic contacts, and locations in one searchable guide.</p>
        </div>
        <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1.5 self-start text-xs font-semibold text-brand-strong hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:self-auto">Open source guide <ArrowUpRight size={14} aria-hidden="true" /></a>
      </header>

      <nav aria-label="Guide sections" className="sticky top-[72px] z-20 -mx-4 border-y border-default bg-app/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Guide sections">{mainTabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-[var(--radius-control)] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:px-4 sm:text-sm ${tab === id ? "bg-active text-brand-strong" : "text-secondary hover:bg-hover hover:text-primary"}`}><Icon size={16} aria-hidden="true" />{label}</button>)}</div>
      </nav>

      <section role="tabpanel" aria-label={`${mainTabs.find((item) => item.id === tab)?.label} section`}>
        {tab === "packages" && <PackageSection />}
        {tab === "services" && <ServiceSection />}
        {tab === "contacts" && <ClinicDirectory />}
        {tab === "locations" && <ClinicLocations />}
        {tab === "map" && <Suspense fallback={<Card className="p-8 text-center text-sm text-secondary">Loading the clinic map…</Card>}><ClinicMap /></Suspense>}
        {tab === "discounts" && <div aria-label="Discounts content" />}
        {tab === "brochures" && <BrochureSection />}
        {tab === "package-holders" && <PackageHoldersSection />}
        {tab === "faq" && <FaqSection />}
        {tab === "sops" && <GuidePlaceholderSection title="S.O.Ps" description="Standard operating procedures for clinic teams." />}
      </section>
    </div>
  );
}

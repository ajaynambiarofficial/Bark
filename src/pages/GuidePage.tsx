import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BadgePercent, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, Clock3, Download, Eye, FileText, Mail, Map as MapIcon, MapPin, Package, Phone, Search, Stethoscope, X } from "lucide-react";
import { Card } from "../components/ui/Card";
import guideData from "../features/guide/guide-data.json";
import { defaultGuideFaqs, type GuideFaq } from "../features/guide/guide-faqs";

const ClinicMap = lazy(() => import("../features/guide/ClinicMap").then((module) => ({ default: module.ClinicMap })));

type GuideTab = "packages" | "services" | "contacts" | "locations" | "map" | "discounts" | "brochures" | "package-holders" | "faq" | "sops";
type PackageCategory = "all" | "wellness" | "grooming";
type ServiceCategory = "consultation" | "vaccination" | "grooming" | "procedures" | "surgery" | "laboratory";
type ServiceFilter = "all" | ServiceCategory;
type PetFilter = "all" | "kitten" | "puppy" | "dog" | "cat";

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

const serviceTabs: { id: ServiceFilter; label: string }[] = [
  { id: "all", label: "All services" },
  { id: "consultation", label: "Consultation" },
  { id: "vaccination", label: "Vaccination" },
  { id: "grooming", label: "Grooming" },
  { id: "procedures", label: "Procedures" },
  { id: "surgery", label: "Surgery" },
  { id: "laboratory", label: "Laboratory" },
];
const petFilters: { id: PetFilter; label: string }[] = [
  { id: "all", label: "All pets" },
  { id: "kitten", label: "Kitten" },
  { id: "puppy", label: "Puppy" },
  { id: "dog", label: "Dog" },
  { id: "cat", label: "Cat" },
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
  return <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">{prices.map(({ label, value }) => <div key={label}><dt className="text-[11px] leading-4 text-muted">{label}</dt><dd className="text-sm font-semibold text-primary">{rupees(value)}</dd></div>)}</dl>;
}
const serviceDisplayName = (service: CatalogService) => service.name.trim() === service.sku ? String(service.metadata.sourceService ?? "").trim() || service.name : service.name;
function serviceCategoryFor(service: CatalogService): ServiceCategory | null {
  const text = `${service.category} ${service.name} ${service.sku}`;
  if (/vaccin|immuni[sz]/i.test(text)) return "vaccination";
  if (/groom|bath|express|trim|add-on/i.test(text) || /^(NSGR|BARK-GROOM-)/i.test(service.sku)) return "grooming";
  if (/surger|neuter|spay/i.test(text) || service.sku.startsWith("BARK-SURGERIES-")) return "surgery";
  if (/laborator|diagnostic|blood test|test panel|lab test/i.test(text) || /^(DTLA|TMLA)/i.test(service.sku)) return "laboratory";
  if (/procedure/i.test(text)) return "procedures";
  if (/consult|health.?check/i.test(text) || /^(DTECGP|CONSULT)/i.test(service.sku)) return "consultation";
  return null;
}
function petMatchesText(text: string, pet: PetFilter): boolean {
  if (pet === "all") return true;
  text = text.toLowerCase();
  const forCats = /\b(cat|cats|kitten|kittens|feline)\b/.test(text);
  const forDogs = /\b(dog|dogs|puppy|puppies|canine)\b/.test(text);
  if (!forCats && !forDogs) return true;
  if (pet === "cat" || pet === "kitten") return forCats;
  return forDogs;
}
function serviceMatchesPet(service: CatalogService, pet: PetFilter): boolean {
  return petMatchesText([service.category, service.name, service.sku, service.description, ...Object.values(service.metadata).map(String)].join(" "), pet);
}
function serviceAudienceLabel(service: CatalogService): string {
  const text = [service.category, service.name, service.sku, service.description, ...Object.values(service.metadata).map(String)].join(" ").toLowerCase();
  const forCats = /\b(cat|cats|kitten|kittens|feline)\b/.test(text);
  const forDogs = /\b(dog|dogs|puppy|puppies|canine)\b/.test(text);
  return forCats && forDogs ? "Dogs & cats" : forCats ? "Cats" : forDogs ? "Dogs" : "All pets";
}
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

function WellnessPackages({ query, pet }: { query: string; pet: PetFilter }) {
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
    const items = currentItems.filter((item) => petMatchesText(item.audience, pet) && (!query || groupMatch || matches(query, item.name, item.sku, item.audience, item.off, item.inclusions.join(" "), item.perk)));
    return { ...group, items };
  }).filter((group) => group.items.length > 0);
  if (!groups.length) return <EmptyState title="No packages match" description="Try another search term or clear the search." />;
  return <div className="space-y-5">{groups.map((group) => <section key={group.group} className="space-y-3"><div><h3 className="text-base font-semibold text-primary">{group.group}</h3><p className="mt-1 text-sm text-secondary">{group.note}</p></div><div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{group.items.map((item) => <PackageCard key={item.sku} item={item} />)}</div></section>)}</div>;
}

function GroomingPackages({ query, pet }: { query: string; pet: PetFilter }) {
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
  // The Packages tab only shows bundled subscriptions; individual items belong in Service pricing.
  const regularServices: CatalogService[] = [];
  const bestSellers = regularServices
    .filter((service) => /\bbest\s*selling\b/i.test(String(service.metadata.notes ?? "")))
    .filter((service) => matches(query, serviceDisplayName(service), service.sku, service.category, String(service.metadata.notes ?? "")))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const otherServices = regularServices.filter((service) => !/\bbest\s*selling\b/i.test(String(service.metadata.notes ?? "")));
  const groups = [...new Set(otherServices.map((service) => service.category))].sort((a, b) => a.localeCompare(b)).map((group) => ({ group, items: otherServices.filter((service) => service.category === group && matches(query, service.name, service.sku, service.category)) })).filter((group) => group.items.length);
  const subscriptions = packageServices.filter((service) => serviceMatchesPet(service, pet) && matches(query, service.name, service.sku, String(service.metadata.packageService ?? ""), String(service.metadata.availability ?? ""), String(service.metadata.petType ?? "")))
    .sort((a, b) => {
      const petOrder = (service: CatalogService) => {
        const text = `${service.metadata.petType ?? ""} ${service.sku}`.toLowerCase();
        if (/cat/.test(text)) return 0;
        if (/small/.test(text)) return 1;
        if (/medium/.test(text)) return 2;
        if (/large/.test(text)) return 3;
        return 4;
      };
      const packageOrder = (service: CatalogService) => {
        const text = `${service.metadata.packageService ?? ""} ${service.name} ${service.sku}`.toLowerCase();
        if (/bath.?dry/.test(text)) return 0;
        if (/complete|full.?groom/.test(text)) return 1;
        return 2;
      };
      const availabilityOrder = (service: CatalogService) => String(service.metadata.availability ?? service.sku).toLowerCase().includes("week") ? 0 : 1;
      return petOrder(a) - petOrder(b)
        || packageOrder(a) - packageOrder(b)
        || availabilityOrder(a) - availabilityOrder(b)
        || (Number(a.metadata.sessions) || 0) - (Number(b.metadata.sessions) || 0)
        || a.sku.localeCompare(b.sku);
    });
  if (loading) return <Card className="p-8 text-center text-sm text-secondary">Loading the service catalog…</Card>;
  if (error) return <Card className="p-5 text-sm text-error">{error}</Card>;
  if (!subscriptions.length) return <EmptyState title="No grooming packages match" description="Try another search term or clear the search." />;
  return (
    <div className="space-y-5">
      {!!bestSellers.length && <section className="space-y-3"><div><h3 className="text-base font-semibold text-primary">Best selling grooming services</h3><p className="mt-1 text-sm text-secondary">Highlighted from the Grooming pricing sheet.</p></div><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{bestSellers.map((item) => { const displayName = serviceDisplayName(item); return <article key={item.id} className="rounded-[var(--radius-md)] border border-brand bg-elevated p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><span className="inline-flex rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-brand-strong">Best selling · {item.category}</span><p className="mt-2 text-sm font-semibold text-primary">{displayName}</p></div><div className="shrink-0 text-right"><span className="block text-[10px] text-muted">MRP</span><span className="text-sm font-bold text-primary">{rupees(item.price)}</span></div></div>{displayName !== item.name && <p className="mt-1 text-[10px] text-muted">SKU {item.sku}</p>}<PriceBreakdown metadata={item.metadata} /></article>; })}</div></section>}
      {groups.map((group) => <section key={group.group} className="space-y-3"><h3 className="text-base font-semibold text-primary">{group.group}</h3><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{group.items.map((item) => <article key={item.id} className="rounded-[var(--radius-md)] border border-default bg-elevated p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold text-primary">{item.name}</p><p className="mt-1 text-xs text-muted">SKU {item.sku}</p></div><div className="shrink-0 text-right"><span className="block text-[10px] text-muted">MRP</span><span className="text-sm font-bold text-primary">{rupees(item.price)}</span></div></div><PriceBreakdown metadata={item.metadata} /></article>)}</div></section>)}
      {!!subscriptions.length && <section className="space-y-3"><div><h3 className="text-base font-semibold text-primary">Grooming packages</h3><p className="mt-1 text-sm text-secondary">Package price, included visits, pet type, and per-visit rate from the grooming catalog.</p></div><div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{subscriptions.map((item) => {
        const sessions = Number(item.metadata.sessions) || 1;
        const originalPrice = Number(item.metadata.originalPrice) || 0;
        const perVisitPrice = Number(item.metadata.pricePerVisit) || item.price / sessions;
        const savingsPercent = originalPrice > item.price ? Math.round((1 - item.price / originalPrice) * 100) : 0;
        const isAnyDay = String(item.metadata.availability ?? "Any day").toLowerCase() === "any day";
        const serviceTone = serviceCardTone.grooming;
        return <Card key={item.id} className={`group flex h-full flex-col overflow-hidden border border-default border-l-4 p-0 transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-card)] ${serviceTone.border}`}><div className="flex items-start justify-between gap-3 border-b border-default bg-success-soft/50 px-4 py-3"><div className="min-w-0"><h4 className="truncate text-sm font-semibold text-primary">{String(item.metadata.packageService ?? item.name)}</h4><div className="mt-2 flex flex-wrap gap-1.5"><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isAnyDay ? "bg-info-soft text-info" : "bg-success-soft text-success"}`}>{isAnyDay ? "Any day" : "Weekdays"}</span><span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-medium text-secondary">{sessions} visits</span><span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">{String(item.metadata.petType ?? "All pets")}</span></div></div>{savingsPercent > 0 && <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-bold text-success">Save {savingsPercent}%</span>}</div><div className="flex flex-1 flex-col px-4 py-3"><div className="flex items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Bundle price</p><strong className={`mt-0.5 block text-xl leading-7 ${serviceTone.price}`}>{rupees(item.price)}</strong></div>{originalPrice > item.price && <div className="text-right"><p className="text-[10px] text-muted">Individual visit MRP</p><span className="text-sm text-muted line-through">{rupees(originalPrice)}</span></div>}</div><div className="mt-3 flex items-center justify-between rounded-lg bg-success-soft/70 px-3 py-2 text-xs"><span className="font-medium text-success">Per visit</span><strong className="text-success">{rupees(perVisitPrice)}</strong></div><p className="mt-2 truncate text-[10px] text-muted" title={item.sku}>SKU {item.sku}</p></div></Card>;
      })}</div></section>}
    </div>
  );
}

function PackageSection() {
  const [category, setCategory] = useState<PackageCategory>("grooming");
  const [pet, setPet] = useState<PetFilter>("all");
  const [query, setQuery] = useState("");
  const categories: { id: PackageCategory; label: string }[] = [{ id: "grooming", label: "Grooming" }, { id: "wellness", label: "Wellness" }, { id: "all", label: "All packages" }];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-36" aria-label="Package filters">
        <Card className="overflow-hidden p-0">
          <div className="border-b border-default bg-subtle/50 px-4 py-3"><h2 className="text-sm font-semibold text-primary">Find a package</h2><p className="mt-1 text-xs leading-5 text-muted">Choose a package type and pet.</p></div>
          <div className="p-3"><h3 className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Package type</h3><nav aria-label="Filter by package type" className="grid grid-cols-2 gap-1 lg:block lg:space-y-1">{categories.map(({ id, label }) => <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)} className={`flex min-h-10 w-full items-center rounded-[var(--radius-control)] px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${category === id ? "bg-active font-semibold text-brand-strong" : "text-secondary hover:bg-hover hover:text-primary"}`}>{label}</button>)}</nav><div className="my-3 border-t border-default" /><h3 className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Pet type</h3><nav aria-label="Filter packages by pet type" className="grid grid-cols-2 gap-1 lg:block lg:space-y-1">{petFilters.map(({ id, label }) => <button key={id} type="button" aria-pressed={pet === id} onClick={() => setPet(id)} className={`flex min-h-10 w-full items-center rounded-[var(--radius-control)] px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${pet === id ? "bg-active font-semibold text-brand-strong" : "text-secondary hover:bg-hover hover:text-primary"}`}>{label}</button>)}</nav></div>
        </Card>
      </aside>
      <section className="min-w-0 space-y-4" aria-labelledby="package-results-title">
        <div><p className="text-xs font-semibold uppercase tracking-wide text-brand">Package catalog</p><h2 id="package-results-title" className="mt-1 text-xl font-semibold text-primary">{categories.find((item) => item.id === category)?.label}</h2><p className="mt-1 text-sm text-secondary">Packages for {{ all: "all pets", kitten: "kittens", puppy: "puppies", dog: "dogs", cat: "cats" }[pet]}.</p></div>
        <SearchBox value={query} onChange={setQuery} placeholder="Search by package, pet, or SKU" label="Search packages" onClear={() => setQuery("")} />
        {(category === "all" || category === "wellness") && <WellnessPackages query={query} pet={pet} />}
        {(category === "all" || category === "grooming") && <GroomingPackages query={query} pet={pet} />}
      </section>
    </div>
  );
}

function ServiceSection() {
  const [category, setCategory] = useState<ServiceFilter>("all");
  const [pet, setPet] = useState<PetFilter>("all");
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

  const catalogServices = useMemo(() => services.filter((service) => !service.sku.startsWith("GROOM-PKG-") && service.category.toLowerCase() !== "grooming subscription"), [services]);
  const petCounts = useMemo(() => Object.fromEntries(petFilters.map(({ id }) => [id, id === "all" ? catalogServices.length : catalogServices.filter((service) => serviceMatchesPet(service, id)).length])) as Record<PetFilter, number>, [catalogServices]);
  const categoryCounts = useMemo(() => Object.fromEntries(serviceTabs.map(({ id }) => [id, catalogServices.filter((service) => (id === "all" || serviceCategoryFor(service) === id) && serviceMatchesPet(service, pet)).length])) as Record<ServiceFilter, number>, [catalogServices, pet]);
  const selectedServices = useMemo(() => catalogServices.filter((service) => {
    return (category === "all" || serviceCategoryFor(service) === category)
      && serviceMatchesPet(service, pet)
      && matches(query, serviceDisplayName(service), service.sku, service.category, service.description, ...Object.values(service.metadata).map(String));
  }).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)), [category, catalogServices, pet, query]);
  const bestSellingServices = category === "grooming" ? selectedServices.filter((service) => /\bbest\s*selling\b/i.test(String(service.metadata.notes ?? ""))) : [];
  const regularServices = category === "grooming" ? selectedServices.filter((service) => !/\bbest\s*selling\b/i.test(String(service.metadata.notes ?? ""))) : selectedServices;
  const renderServiceCard = (service: CatalogService) => {
    const cardCategory = category === "all" ? serviceCategoryFor(service) : category;
    const reference = cardCategory === "consultation" ? consultationReferences.find((item) => item.name.toLowerCase().includes("follow") === service.name.toLowerCase().includes("follow")) : undefined;
    const description = service.description || reference?.desc;
    const tone = serviceCardTone[cardCategory ?? "procedures"];
    return <Card key={service.id} className={`flex h-full flex-col overflow-hidden border-l-4 p-0 ${tone.border}`}><div className="flex items-start justify-between gap-4 px-4 pt-4"><div className="min-w-0"><div className="flex flex-wrap gap-1.5"><span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone.badge}`}>{service.category}</span><span className="inline-flex rounded-full bg-subtle px-2.5 py-1 text-[11px] font-medium text-secondary">{serviceAudienceLabel(service)}</span></div><h3 className="mt-2.5 text-base font-semibold leading-5 text-primary">{serviceDisplayName(service)}</h3></div><div className="shrink-0 rounded-lg bg-subtle px-3 py-2 text-right"><span className="block text-[10px] font-medium uppercase tracking-wide text-muted">MRP</span><span className={`text-lg font-bold tabular-nums ${tone.price}`}>{rupees(service.price)}</span></div></div><p className="px-4 pt-2 text-[11px] text-muted">SKU: {service.sku}</p>{description && <p className="px-4 pt-3 text-sm leading-5 text-secondary">{description}</p>}<div className="mt-4 border-t border-default px-4 pb-4 pt-3"><PriceBreakdown metadata={service.metadata} /></div></Card>;
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-36" aria-label="Service filters">
        <Card className="overflow-hidden p-0">
          <div className="border-b border-default bg-subtle/50 px-4 py-3"><h2 className="text-sm font-semibold text-primary">Find a service</h2><p className="mt-1 text-xs leading-5 text-muted">Choose a service type and pet.</p></div>
          <div className="p-3">
            <h3 className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Service type</h3>
            <nav aria-label="Filter by service type" className="grid grid-cols-2 gap-1 lg:block lg:space-y-1">{serviceTabs.map(({ id, label }) => <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)} className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${category === id ? "bg-active font-semibold text-brand-strong" : "text-secondary hover:bg-hover hover:text-primary"}`}><span>{label}</span><span className={`min-w-7 rounded-full px-1.5 py-0.5 text-center text-[11px] tabular-nums ${category === id ? "bg-brand-soft text-brand-strong" : "bg-subtle text-muted"}`}>{categoryCounts[id]}</span></button>)}</nav>
            <div className="my-3 border-t border-default" />
            <h3 className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Pet type</h3>
            <nav aria-label="Filter by pet type" className="grid grid-cols-2 gap-1 lg:block lg:space-y-1">{petFilters.map(({ id, label }) => <button key={id} type="button" aria-pressed={pet === id} onClick={() => setPet(id)} className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${pet === id ? "bg-active font-semibold text-brand-strong" : "text-secondary hover:bg-hover hover:text-primary"}`}><span>{label}</span><span className={`min-w-7 rounded-full px-1.5 py-0.5 text-center text-[11px] tabular-nums ${pet === id ? "bg-brand-soft text-brand-strong" : "bg-subtle text-muted"}`}>{petCounts[id]}</span></button>)}</nav>
          </div>
        </Card>
      </aside>
      <section className="min-w-0 space-y-4" aria-labelledby="service-results-title">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-brand">Service catalog</p><h2 id="service-results-title" className="mt-1 text-xl font-semibold text-primary">{serviceTabs.find((item) => item.id === category)?.label}</h2><p className="mt-1 text-sm text-secondary">Prices and details for {{ all: "all pets", kitten: "kittens", puppy: "puppies", dog: "dogs", cat: "cats" }[pet]}.</p></div><span className="rounded-full bg-subtle px-3 py-1.5 text-xs font-semibold text-secondary" aria-live="polite">{selectedServices.length} services</span></div>
        <SearchBox value={query} onChange={setQuery} placeholder="Search by service name, pet, or SKU" label="Search services" onClear={() => setQuery("")} />
        {loading ? <Card className="p-8 text-center text-sm text-secondary">Loading the service catalog...</Card> : error ? <Card className="p-5 text-sm text-error">{error}</Card> : selectedServices.length ? <div className="space-y-5">
          {!!bestSellingServices.length && <section className="space-y-3"><div><h3 className="text-base font-semibold text-primary">Best selling grooming services</h3><p className="mt-1 text-sm text-secondary">Highlighted from the Grooming pricing sheet.</p></div><div className="grid gap-3 xl:grid-cols-2 2xl:grid-cols-3">{bestSellingServices.map(renderServiceCard)}</div></section>}
          {!!regularServices.length && <div className="grid gap-3 xl:grid-cols-2 2xl:grid-cols-3">{regularServices.map(renderServiceCard)}</div>}
        </div> : <EmptyState title={query ? "No services match your search" : "No services in this selection"} description={query ? "Try a different service, pet, or SKU, or clear the search." : "Try another service type or pet filter."} />}
        {category === "grooming" && <section className="space-y-3 border-t border-default pt-5"><div><h2 className="text-lg font-semibold text-primary">Grooming guidelines & eligibility</h2><p className="mt-1 text-sm text-secondary">Review these requirements before confirming a grooming appointment.</p></div><div className="grid gap-3 md:grid-cols-2">{groomingGuidelines.map((guideline) => <Card key={guideline.title} className="p-5"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-lg" aria-hidden="true">{guideline.icon}</span><div><h3 className="font-semibold text-primary">{guideline.title}</h3><ul className="mt-2 space-y-2">{guideline.points.map((point) => <li key={point} className="text-sm leading-6 text-secondary">{point}</li>)}</ul></div></div></Card>)}</div></section>}
      </section>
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

interface SopItem { id: string; title: string; category: string }
interface SopBranch { id: string; title: string; items: SopItem[] }

const sopBranches: SopBranch[] = [
  { id: "clinic-operations", title: "Clinic Operations", items: [
    { id: "patient-check-in", title: "Patient check-in", category: "Front desk" },
    { id: "appointment-flow", title: "Appointment flow", category: "Front desk" },
    { id: "clinic-opening", title: "Opening and closing", category: "Daily operations" },
  ] },
  { id: "patient-care", title: "Patient Care", items: [
    { id: "consultation", title: "Consultation workflow", category: "Consultation" },
    { id: "vaccination", title: "Vaccination visit", category: "Preventive care" },
  ] },
  { id: "diagnostics", title: "Diagnostics", items: [
    { id: "sample-collection", title: "Sample collection", category: "Laboratory" },
    { id: "report-followup", title: "Report follow-up", category: "Laboratory" },
  ] },
  { id: "pharmacy", title: "Pharmacy & Billing", items: [
    { id: "medicine-dispensing", title: "Medicine dispensing", category: "Pharmacy" },
    { id: "billing-close", title: "Billing and day close", category: "Billing" },
  ] },
  { id: "escalations", title: "Emergencies & Escalations", items: [
    { id: "urgent-triage", title: "Urgent case triage", category: "Escalations" },
    { id: "incident-report", title: "Incident reporting", category: "Escalations" },
  ] },
];
const allSopItems = sopBranches.flatMap((branch) => branch.items);

function SopSection() {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string[]>(["clinic-operations"]);
  const [selectedId, setSelectedId] = useState("patient-check-in");
  const normalizedQuery = query.trim().toLowerCase();
  const branches = sopBranches.map((branch) => ({
    ...branch,
    items: normalizedQuery && !branch.title.toLowerCase().includes(normalizedQuery)
      ? branch.items.filter((item) => `${item.title} ${item.category}`.toLowerCase().includes(normalizedQuery))
      : branch.items,
  })).filter((branch) => !normalizedQuery || branch.title.toLowerCase().includes(normalizedQuery) || branch.items.length > 0);
  const selected = allSopItems.find((item) => item.id === selectedId) ?? allSopItems[0]!;

  const toggleBranch = (id: string) => setExpanded((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);

  return <section className="space-y-4" aria-labelledby="sop-library-title">
    <div><h2 id="sop-library-title" className="text-lg font-semibold text-primary">S.O.P Library</h2><p className="mt-1 text-sm text-secondary">Browse procedures by clinic workflow. This is a layout preview with sample sections and placeholder copy.</p></div>
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Card className="overflow-hidden p-0">
        <div className="border-b border-default p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-brand">S.O.P index</p>
          <p className="mt-1 text-sm text-secondary">Choose a branch to browse its procedures.</p>
          <div className="mt-3"><SearchBox value={query} onChange={setQuery} placeholder="Search procedures…" label="Search SOPs" onClear={() => setQuery("")} /></div>
        </div>
        <nav aria-label="S.O.P branches" className="max-h-[560px] space-y-1 overflow-y-auto p-2">
          {branches.length ? branches.map((branch) => {
            const isExpanded = expanded.includes(branch.id) || Boolean(normalizedQuery);
            return <div key={branch.id}>
              <button type="button" aria-expanded={isExpanded} onClick={() => toggleBranch(branch.id)} className="flex min-h-10 w-full items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-left text-sm font-semibold text-primary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                {isExpanded ? <ChevronDown size={15} className="shrink-0 text-muted" aria-hidden="true" /> : <ChevronRight size={15} className="shrink-0 text-muted" aria-hidden="true" />}
                <ClipboardList size={15} className="shrink-0 text-brand" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{branch.title}</span>
                <span className="text-xs font-medium text-muted">{branch.items.length}</span>
              </button>
              {isExpanded && <div className="ml-[19px] border-l border-default py-1 pl-2">
                {branch.items.map((item) => <button key={item.id} type="button" aria-current={selectedId === item.id ? "page" : undefined} onClick={() => setSelectedId(item.id)} className={`flex min-h-9 w-full items-center gap-2 rounded-[var(--radius-control)] px-2.5 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${selectedId === item.id ? "bg-active font-semibold text-brand-strong" : "text-secondary hover:bg-hover hover:text-primary"}`}><FileText size={14} className="shrink-0" aria-hidden="true" /><span className="truncate">{item.title}</span></button>)}
              </div>}
            </div>;
          }) : <p className="px-3 py-8 text-center text-sm text-muted">No branches match “{query}”.</p>}
        </nav>
      </Card>

      <Card className="min-h-[440px] overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default bg-subtle/40 px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted"><span>S.O.P Library</span><ChevronRight size={13} aria-hidden="true" /><span className="truncate">{selected.category}</span></div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-[11px] font-semibold text-warning"><Clock3 size={13} aria-hidden="true" />Placeholder</span>
        </div>
        <article className="p-5 sm:p-7">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-brand">Sample procedure</p>
          <h3 className="mt-2 text-xl font-semibold tracking-tight text-primary">{selected.title}</h3>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-secondary">This preview shows how an approved SOP could be presented. Replace the sample copy below with the clinic’s confirmed instructions.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-default bg-elevated p-3.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Owner</p><p className="mt-1 text-sm font-medium text-primary">To be assigned</p></div>
            <div className="rounded-[var(--radius-md)] border border-default bg-elevated p-3.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Last reviewed</p><p className="mt-1 text-sm font-medium text-primary">Not set</p></div>
          </div>
          <div className="mt-6 rounded-[var(--radius-md)] border border-info/20 bg-info-soft/40 p-4"><h4 className="text-sm font-semibold text-primary">Purpose</h4><p className="mt-1.5 text-sm leading-6 text-secondary">Add a short explanation of when this procedure applies and the outcome it should achieve.</p></div>
          <section className="mt-6" aria-labelledby="sop-steps-title">
            <h4 id="sop-steps-title" className="text-sm font-semibold text-primary">Procedure</h4>
            <ol className="mt-3 space-y-3">
              {["Add the first approved step here.", "Describe the next action, including the responsible role or timing.", "Add the final check or handoff before this procedure is complete."].map((step, index) => <li key={step} className="flex gap-3 rounded-[var(--radius-md)] border border-default bg-surface p-3.5"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-strong">{index + 1}</span><p className="pt-0.5 text-sm leading-5 text-secondary">{step}</p></li>)}
            </ol>
          </section>
          <p className="mt-6 border-t border-default pt-4 text-xs text-muted">Placeholder content only — no operational guidance is being published yet.</p>
        </article>
      </Card>
    </div>
  </section>;
}

function PackageHoldersSection() {
  return <section className="space-y-4" aria-labelledby="package-holders-title">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h2 id="package-holders-title" className="text-lg font-semibold text-primary">Package Holders</h2><p className="mt-1 text-sm text-secondary">Search subscription records by phone number, pet parent, or pet name. Use the clinic and package filters in the lookup.</p></div>
      <a href={packageHoldersUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-default bg-elevated px-3.5 text-sm font-semibold text-secondary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"><ArrowUpRight size={15} aria-hidden="true" />Open lookup separately</a>
    </div>
    <div className="overflow-hidden rounded-[var(--radius-lg)] border border-default bg-surface">
      <iframe title="BLR Clinic Subscriptions package holder lookup" src={packageHoldersUrl} loading="lazy" referrerPolicy="no-referrer" className="block h-[min(82vh,1100px)] min-h-[680px] w-full bg-surface max-sm:min-h-[760px]" />
    </div>
    <p className="text-xs leading-5 text-muted">This lookup is provided by the BLR Clinic Subscriptions script. If it asks you to sign in or does not load here, open it separately. Search access follows the Google script’s access settings.</p>
  </section>;
}

interface GuideOfferClinic { id: string; name: string }
interface GuideOffer {
  id: string;
  code: string;
  name: string;
  description: string;
  discountType: "percent" | "amount";
  discountValue: number | string;
  minimumSubtotal: number | string;
  clinicId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  appliesTo: string;
  clinicNames: string[];
}

async function loadGuideOffers(): Promise<GuideOffer[]> {
  const clinicsResponse = await fetch(`${apiBase}/catalog/clinics`, { credentials: "include" });
  const clinicsBody = await clinicsResponse.json().catch(() => null) as ApiEnvelope<GuideOfferClinic[]> | null;
  if (!clinicsResponse.ok) throw new Error(clinicsBody?.error?.message ?? "Offers could not be loaded.");
  const clinics = clinicsBody?.data ?? [];
  const grouped = new Map<string, { offer: Omit<GuideOffer, "clinicNames">; clinicNames: Set<string>; allClinics: boolean }>();

  await Promise.all(clinics.map(async (clinic) => {
    const response = await fetch(`${apiBase}/catalog/offers?clinicId=${encodeURIComponent(clinic.id)}`, { credentials: "include" });
    const body = await response.json().catch(() => null) as ApiEnvelope<Array<Omit<GuideOffer, "clinicNames">>> | null;
    if (!response.ok) throw new Error(body?.error?.message ?? `Offers for ${clinic.name} could not be loaded.`);
    for (const offer of body?.data ?? []) {
      const current = grouped.get(offer.id) ?? { offer, clinicNames: new Set<string>(), allClinics: false };
      if (offer.clinicId) current.clinicNames.add(clinic.name);
      else current.allClinics = true;
      grouped.set(offer.id, current);
    }
  }));

  return [...grouped.values()].map(({ offer, clinicNames, allClinics }) => ({
    ...offer,
    clinicNames: allClinics ? ["All clinics"] : [...clinicNames].sort((a, b) => a.localeCompare(b)),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

function formatOfferDate(value: string | null) {
  if (!value) return "No end date";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date not set" : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function DiscountsSection() {
  const [offers, setOffers] = useState<GuideOffer[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void loadGuideOffers().then((rows) => {
      if (active) setOffers(rows);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Offers could not be loaded.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [retry]);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleOffers = offers.filter((offer) => !normalizedQuery || `${offer.name} ${offer.code} ${offer.description} ${offer.appliesTo} ${offer.clinicNames.join(" ")}`.toLowerCase().includes(normalizedQuery));
  const amount = (value: number | string) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value) || 0);
  const discountLabel = (offer: GuideOffer) => offer.discountType === "percent" ? `${Number(offer.discountValue)}% off` : `${amount(offer.discountValue)} off`;
  const scopeLabel = (scope: string) => scope === "all" ? "All services" : scope.charAt(0).toUpperCase() + scope.slice(1);

  return <section className="space-y-4" aria-labelledby="guide-discounts-title">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h2 id="guide-discounts-title" className="text-lg font-semibold text-primary">Current offers</h2><p className="mt-1 text-sm text-secondary">Active, date-valid offers from the Bark catalog, grouped across clinics you can access.</p></div>
      <p className="text-xs font-medium text-muted" aria-live="polite">{loading ? "Loading offers…" : `${visibleOffers.length} offer${visibleOffers.length === 1 ? "" : "s"}`}</p>
    </div>
    <SearchBox value={query} onChange={setQuery} placeholder="Search offers, codes, or clinics…" label="Search offers" onClear={() => setQuery("")} />
    {loading ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading offers">{[0, 1, 2].map((item) => <Card key={item} className="h-44 animate-pulse bg-subtle/60" />)}</div>
      : error ? <Card className="flex flex-col items-center gap-3 p-8 text-center"><p className="text-sm text-secondary">{error}</p><button type="button" onClick={() => setRetry((value) => value + 1)} className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] border border-default bg-elevated px-3.5 text-xs font-semibold text-secondary hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">Try again</button></Card>
        : visibleOffers.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{visibleOffers.map((offer) => <Card key={offer.id} className="flex h-full flex-col overflow-hidden border border-default border-t-2 border-t-brand p-0 transition-shadow hover:shadow-[var(--shadow-card)]">
          <div className="flex items-start justify-between gap-3 p-4 pb-3"><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Offer</p><h3 className="mt-1 truncate text-base font-semibold text-primary" title={offer.name}>{offer.name}</h3></div><span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success"><BadgePercent size={14} aria-hidden="true" />{discountLabel(offer)}</span></div>
          <div className="flex-1 px-4"><p className="line-clamp-2 min-h-10 text-sm leading-5 text-secondary">{offer.description || "No description provided."}</p><div className="mt-3 inline-flex rounded-md border border-default bg-subtle px-2.5 py-1 font-mono text-xs font-semibold text-primary">{offer.code}</div></div>
          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-default bg-subtle/40 px-4 py-3 text-xs"><div><dt className="text-muted">Applies to</dt><dd className="mt-0.5 font-medium text-primary">{scopeLabel(offer.appliesTo)}</dd></div><div><dt className="text-muted">Minimum spend</dt><dd className="mt-0.5 font-medium text-primary">{Number(offer.minimumSubtotal) > 0 ? amount(offer.minimumSubtotal) : "No minimum"}</dd></div><div className="col-span-2"><dt className="text-muted">Clinics</dt><dd className="mt-0.5 line-clamp-1 font-medium text-primary" title={offer.clinicNames.join(", ")}>{offer.clinicNames.join(", ") || "No clinics available"}</dd></div><div className="col-span-2 flex items-center gap-1.5 text-muted"><Clock3 size={13} aria-hidden="true" /><dt>Valid through</dt><dd>{formatOfferDate(offer.endsAt)}</dd></div></dl>
        </Card>)}</div> : <Card className="p-8 text-center"><p className="font-semibold text-primary">{normalizedQuery ? "No offers match your search" : "No active offers configured"}</p><p className="mt-1 text-sm text-secondary">{normalizedQuery ? "Try a different offer name, code, or clinic." : "Configured active offers will appear here when they are available to your clinics."}</p></Card>}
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
        {tab === "discounts" && <DiscountsSection />}
        {tab === "brochures" && <BrochureSection />}
        {tab === "package-holders" && <PackageHoldersSection />}
        {tab === "faq" && <FaqSection />}
        {tab === "sops" && <SopSection />}
      </section>
    </div>
  );
}

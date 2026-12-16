import { CalendarDays, Clock3, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

interface Clinic { id: string; name: string }
interface Service { id: string; name: string; category: string; durationMinutes: number | null }
interface Slot { startsAt: string; endsAt: string }
interface ApiBody<T> { data: T; error?: { message?: string } }

const apiBase = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "/api";
const inputClass = "min-h-11 w-full rounded-lg border border-input bg-input px-3 text-sm text-primary";

async function api<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, { credentials: "include", ...(signal ? { signal } : {}) });
  const body = await response.json().catch(() => null) as ApiBody<T> | null;
  if (!response.ok) throw new Error(body?.error?.message ?? "Could not load availability.");
  return body?.data as T;
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function slotTime(value: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function dateLabel(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(year!, month! - 1, day!));
}

export function PawcareSlotFinderPage() {
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicId, setClinicId] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [serviceId, setServiceId] = useState("");
  const [date, setDate] = useState(todayKey);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [loadingClinics, setLoadingClinics] = useState(true);
  const [loadingServices, setLoadingServices] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void api<Clinic[]>("/catalog/clinics", controller.signal).then((rows) => {
      setClinics(rows);
      setClinicId((current) => current || rows[0]?.id || "");
    }).catch((caught) => {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not load clinics.");
    }).finally(() => { if (!controller.signal.aborted) setLoadingClinics(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!clinicId) { setServices([]); setServiceId(""); return; }
    const controller = new AbortController();
    setLoadingServices(true);
    setServices([]);
    setServiceId("");
    setSlots(null);
    setError("");
    void api<Service[]>(`/catalog/services?clinicId=${encodeURIComponent(clinicId)}&surface=booking`, controller.signal).then((rows) => {
      if (!controller.signal.aborted) {
        setServices(rows);
        setServiceId(rows[0]?.id ?? "");
      }
    }).catch((caught) => {
      if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Could not load services for this clinic.");
    }).finally(() => { if (!controller.signal.aborted) setLoadingServices(false); });
    return () => controller.abort();
  }, [clinicId]);

  const selectedClinic = clinics.find((clinic) => clinic.id === clinicId);
  const selectedService = services.find((service) => service.id === serviceId);
  const findSlots = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!clinicId || !serviceId || !date) return;
    setSearching(true);
    setError("");
    setSlots(null);
    try {
      const result = await api<{ durationMinutes: number; slots: Slot[] }>(`/bookings/availability?clinicId=${encodeURIComponent(clinicId)}&serviceId=${encodeURIComponent(serviceId)}&date=${encodeURIComponent(date)}`);
      setSlots(result.slots);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not find available times.");
    } finally {
      setSearching(false);
    }
  };

  return <div className="space-y-6">
    <PageHeader eyebrow="Pawcare" title="Slot Finder" description="Find open appointment times by clinic, service, and date." />
    <Card className="p-5 sm:p-6">
      <form onSubmit={(event) => void findSlots(event)} className="grid items-end gap-4 md:grid-cols-2 xl:grid-cols-[1fr_1.3fr_1fr_auto]">
        <label className="text-sm font-medium text-primary">Clinic<select required value={clinicId} onChange={(event) => setClinicId(event.target.value)} disabled={loadingClinics || !clinics.length} className={`${inputClass} mt-1.5`}><option value="">{loadingClinics ? "Loading clinics…" : "Choose a clinic"}</option>{clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}</select></label>
        <label className="text-sm font-medium text-primary">Service<select required value={serviceId} onChange={(event) => { setServiceId(event.target.value); setSlots(null); }} disabled={!clinicId || loadingServices || !services.length} className={`${inputClass} mt-1.5`}><option value="">{loadingServices ? "Loading services…" : "Choose a service"}</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.durationMinutes} min</option>)}</select></label>
        <label className="text-sm font-medium text-primary">Date<input required type="date" min={todayKey()} value={date} onChange={(event) => { setDate(event.target.value); setSlots(null); }} className={`${inputClass} mt-1.5`} /></label>
        <Button type="submit" disabled={!clinicId || !serviceId || !date || searching || loadingServices} icon={<Search size={16} />}>{searching ? "Finding…" : "Find slots"}</Button>
      </form>
      {error && <p role="alert" className="mt-4 rounded-lg border border-error-border bg-error-soft px-3 py-2.5 text-sm text-error">{error}</p>}
      {clinicId && !loadingServices && !error && !services.length && <p className="mt-4 text-sm text-muted">No bookable services are set up for this clinic.</p>}
    </Card>

    {slots !== null && selectedClinic && selectedService && <section aria-live="polite" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-brand">Available times</p><h2 className="mt-1 text-lg font-semibold text-primary">{dateLabel(date)}</h2><p className="mt-1 text-sm text-secondary">{selectedClinic.name} · {selectedService.name} · {selectedService.durationMinutes} minutes</p></div><span className="rounded-full bg-brand-soft px-3 py-1.5 text-sm font-semibold text-brand-strong">{slots.length} {slots.length === 1 ? "slot" : "slots"}</span></div>
      {slots.length ? <Card className="p-4 sm:p-5"><div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">{slots.map((slot) => <div key={slot.startsAt} className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-default bg-surface px-3 text-sm font-semibold text-primary"><Clock3 size={15} className="text-brand" aria-hidden="true" />{slotTime(slot.startsAt)}</div>)}</div><p className="mt-4 border-t border-default pt-3 text-xs text-muted">Times shown in India Standard Time. Availability is checked again when you create a booking.</p></Card> : <Card className="p-8 text-center"><CalendarDays size={24} className="mx-auto text-muted" aria-hidden="true" /><h3 className="mt-3 font-semibold text-primary">No open times on this date</h3><p className="mt-1 text-sm text-secondary">Choose another date to check availability.</p></Card>}
      <p className="text-sm text-secondary">Ready to book? <Link to="/pawcare/booking" className="font-semibold text-brand-strong hover:underline">Open Pawcare Booking</Link></p>
    </section>}
  </div>;
}

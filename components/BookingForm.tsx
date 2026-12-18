"use client";

import { useEffect, useMemo, useState } from "react";
import { buildWhatsAppUrl } from "../lib/whatsapp";
import { BOOKING_LEAD_MESSAGE, chileDateISO, hasBookingLeadTime, wholeDayWithinLeadTime } from "../lib/bookingLeadTime";

type DayAvailability = { slots: string[]; blockedByLeadTime: boolean } | null;

type BookingFormProps = { type: "masoterapia"; title: string; services: string[]; initialService?: string; };

const branches = ["Santiago Centro", "Comuna de San Miguel"];
const therapists = ["Diego González", "Lucia Lorca"];

function toISODate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatLongMonth(date: Date) {
  return new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" }).format(date);
}

function formatDateForSummary(value: string) {
  if (!value) return "No seleccionada";
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}-${month}-${year}`;
}

function getMonthKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getMonthOptions(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  const current = new Date(year, month - 1, 1);
  const next = new Date(year, month, 1);

  return [current, next].map((date) => ({
    key: getMonthKey(date),
    label: formatLongMonth(date),
    year: date.getFullYear(),
    month: date.getMonth()
  }));
}

function getMonthCalendarDays(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startOffset = firstDay.getDay();
  const days: Array<Date | null> = [];

  for (let index = 0; index < startOffset; index++) days.push(null);
  for (let day = 1; day <= lastDay.getDate(); day++) days.push(new Date(year, month, day));
  while (days.length % 7 !== 0) days.push(null);

  return days;
}

function getDayStatus(iso: string, entry: DayAvailability | undefined, now: number) {
  if (iso < chileDateISO(now)) return "unavailable";
  if (wholeDayWithinLeadTime(iso, now)) return "restricted";
  if (!entry) return "pending";
  if (entry.slots.some(slot => hasBookingLeadTime(iso, slot, now))) return "available";
  if (entry.blockedByLeadTime || entry.slots.length > 0) return "restricted";
  return "unavailable";
}

function formatSelectedDate(iso: string) {
  return new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santiago" })
    .format(new Date(`${iso}T12:00:00Z`));
}

type MonthlyOffer = {
  mes: number;
  mes_nombre: string;
  titulo: string;
  servicio: string;
  descripcion: string;
  descuento_percent: number;
  activo: boolean;
};

type DiscountPricing = {
  hasDiscount: boolean;
  offerTitle: string;
  offerMonthName: string;
  discountPercent: number;
  originalPrice: number | null;
  discountAmount: number | null;
  finalPrice: number | null;
};

function extractPriceCLP(service: string) {
  const match = service.match(/\$\s*([\d.]+)/);
  if (!match) return null;
  const numericValue = Number(match[1].replace(/\./g, ""));
  return Number.isFinite(numericValue) ? numericValue : null;
}

function formatCLP(value: number | null) {
  if (value === null) return "Consultar";
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0
  }).format(value);
}

function getDiscountPricing(service: string, offer?: MonthlyOffer | null): DiscountPricing {
  const discountPercent = Number(offer?.descuento_percent || 0);
  const originalPrice = extractPriceCLP(service);

  if (!offer || !offer.activo || discountPercent <= 0) {
    return { hasDiscount: false, offerTitle: "", offerMonthName: "", discountPercent: 0, originalPrice, discountAmount: null, finalPrice: null };
  }

  if (originalPrice === null) {
    return { hasDiscount: true, offerTitle: offer.titulo, offerMonthName: offer.mes_nombre, discountPercent, originalPrice, discountAmount: null, finalPrice: null };
  }

  const discountAmount = Math.round(originalPrice * (discountPercent / 100));
  const finalPrice = originalPrice - discountAmount;

  return { hasDiscount: true, offerTitle: offer.titulo, offerMonthName: offer.mes_nombre, discountPercent, originalPrice, discountAmount, finalPrice };
}

function buildServiceWithDiscount(service: string, pricing: DiscountPricing) {
  if (!pricing.hasDiscount) return service;

  if (pricing.originalPrice !== null && pricing.finalPrice !== null) {
    return `${service} | Oferta ${pricing.offerMonthName} ${pricing.discountPercent}%: ${formatCLP(pricing.finalPrice)} (antes ${formatCLP(pricing.originalPrice)})`;
  }

  return `${service} | Oferta ${pricing.offerMonthName} ${pricing.discountPercent}% aplicable sobre valor acordado`;
}

export default function BookingForm({ type, title, services, initialService }: BookingFormProps) {
  const [service, setService] = useState(initialService && services.includes(initialService) ? initialService : "");
  const [branch, setBranch] = useState(branches[0]);
  const [therapist, setTherapist] = useState(therapists[0]);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [comments, setComments] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState("");
  const [error, setError] = useState("");
  const [monthlyOffers, setMonthlyOffers] = useState<MonthlyOffer[]>([]);
  const [availabilityByDate, setAvailabilityByDate] = useState<Record<string, DayAvailability>>({});
  const [loadingMonthAvailability, setLoadingMonthAvailability] = useState(false);

  const [clock, setClock] = useState(() => Date.now());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    tick();
    setReady(true);
    const timer = window.setInterval(tick, 15000);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); };
  }, []);
  const chileMonthKey = chileDateISO(clock).slice(0, 7);
  const monthOptions = useMemo(() => getMonthOptions(chileMonthKey), [chileMonthKey]);
  const [selectedMonthKey, setSelectedMonthKey] = useState(monthOptions[0].key);

  const selectedMonth = useMemo(() => {
    return monthOptions.find((item) => item.key === selectedMonthKey) || monthOptions[0];
  }, [monthOptions, selectedMonthKey]);

  const monthCalendarDays = useMemo(() => {
    if (!selectedMonth) return [];
    return getMonthCalendarDays(selectedMonth.year, selectedMonth.month);
  }, [selectedMonth]);

  const eligibleSlots = useMemo(() => slots.filter(slot => hasBookingLeadTime(date, slot, clock)), [date, slots, clock]);
  const urgencyUrl = buildWhatsAppUrl("Hola, quisiera consultar por una hora con menos de 48 horas de anticipación en Umbral Corporal.");

  useEffect(() => {
    if (!monthOptions.some(item => item.key === selectedMonthKey)) {
      setSelectedMonthKey(monthOptions[0].key);
      setDate(""); setTime(""); setSlots([]);
    }
  }, [monthOptions, selectedMonthKey]);

  useEffect(() => {
    if (time && !hasBookingLeadTime(date, time, clock)) setTime("");
  }, [clock, date, time]);

  const selectedOffer = useMemo(() => {
    const selectedMonthNumber = date ? Number(date.slice(5, 7)) : 0;
    return monthlyOffers.find((offer) => offer.mes === selectedMonthNumber && offer.activo) || null;
  }, [date, monthlyOffers]);

  const pricing = useMemo(() => getDiscountPricing(service, selectedOffer), [service, selectedOffer]);

  useEffect(() => {
    let active = true;
    async function loadMonthlyOffers() {
      try {
        const response = await fetch("/api/ofertas", { cache: "no-store" });
        const data = await response.json();
        if (active && data.ok && Array.isArray(data.ofertas)) setMonthlyOffers(data.ofertas);
      } catch {
        if (active) setMonthlyOffers([]);
      }
    }

    loadMonthlyOffers();
    return () => { active = false; };
  }, [chileMonthKey]);

  useEffect(() => {
    let active = true;
    async function loadMonthAvailability() {
      if (!selectedMonth || !branch || !therapist) {
        setAvailabilityByDate({});
        return;
      }

      setLoadingMonthAvailability(true);
      setAvailabilityByDate({});

      try {
        const realMonthDays = monthCalendarDays.filter(Boolean) as Date[];
        const entries = await Promise.all(
          realMonthDays.map(async (itemDate) => {
            const iso = toISODate(itemDate);

            const now = Date.now();
            if (iso < chileDateISO(now)) return [iso, { slots: [], blockedByLeadTime: false }] as const;
            if (wholeDayWithinLeadTime(iso, now)) return [iso, { slots: [], blockedByLeadTime: true }] as const;

            const params = new URLSearchParams({
              area: type,
              fecha: iso,
              sucursal: branch,
              masoterapeuta: therapist
            });

            try {
              const response = await fetch(`/api/disponibilidad?${params.toString()}`, { cache: "no-store" });
              const data = await response.json();
              if (!response.ok || !data.ok || !Array.isArray(data.slots) || data.mode === "local-fallback") return [iso, null] as const;
              return [iso, {
                slots: data.slots.filter((slot: unknown): slot is string => typeof slot === "string"),
                blockedByLeadTime: data.blockedByLeadTime === true
              }] as const;
            } catch {
              return [iso, null] as const;
            }
          })
        );

        if(active) setAvailabilityByDate(Object.fromEntries(entries));
      } finally {
        if(active) setLoadingMonthAvailability(false);
      }
    }

    loadMonthAvailability();
    return () => { active = false; };
  }, [selectedMonth, monthCalendarDays, branch, therapist, type]);

  useEffect(() => {
    if (!date || loadingMonthAvailability) return;
    const status = getDayStatus(date, availabilityByDate[date], clock);
    if (status === "unavailable" || status === "restricted") {
      setDate("");
      setTime("");
      setSlots([]);
    }
  }, [availabilityByDate, date, loadingMonthAvailability, clock]);

  useEffect(() => {
    let active = true;
    async function loadSlots() {
      setTime("");
      setSlots([]);
      setError("");

      if (!date || !branch || !therapist) {
        setSlots([]);
        setLoadingSlots(false);
        return;
      }

      setLoadingSlots(true);

      try {
        const params = new URLSearchParams({
          area: type,
          fecha: date,
          sucursal: branch,
          masoterapeuta: therapist
        });

        const response = await fetch(`/api/disponibilidad?${params.toString()}`, { cache: "no-store" });
        const data = await response.json();

        if (!response.ok || !data.ok || data.mode === "local-fallback") throw new Error("No se pudo consultar la disponibilidad real. Intenta nuevamente.");

        if(active) {
          const fetchedSlots: string[] = Array.isArray(data.slots) ? data.slots.filter((slot: unknown): slot is string => typeof slot === "string") : [];
          setSlots(fetchedSlots);
          setAvailabilityByDate(current => ({ ...current, [date]: { slots: fetchedSlots, blockedByLeadTime: data.blockedByLeadTime === true } }));
        }
      } catch (err: any) {
        if(active) setError(err.message || "No se pudo consultar disponibilidad.");
      } finally {
        if(active) setLoadingSlots(false);
      }
    }

    loadSlots();
    return () => { active = false; };
  }, [date, type, branch, therapist]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmittedMessage("");
    setWhatsappUrl("");

    if (date && time && !hasBookingLeadTime(date, time)) {
      setClock(Date.now());
      setError(BOOKING_LEAD_MESSAGE);
      setTime("");
      return;
    }

    if (!service || !date || !time || loadingSlots || loadingMonthAvailability || !eligibleSlots.includes(time)) {
      setError("Debes seleccionar un servicio, fecha y horario disponible.");
      return;
    }

    setSubmitting(true);

    try {
      const serviceForReservation = buildServiceWithDiscount(service, pricing);

      const response = await fetch("/api/reservas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          area: type,
          servicio: serviceForReservation,
          fecha: date,
          hora: time,
          sucursal: branch,
          masoterapeuta: therapist,
          nombre: name,
          email,
          telefono: phone,
          comentarios: comments
        })
      });

      const data = await response.json();

      if (!response.ok || !data.ok) throw new Error(data.error || "No se pudo guardar la reserva.");

      const message = data.automation?.whatsappMessage || `Hola, soy ${name}. Solicité una reserva para ${type}: ${serviceForReservation}, el día ${formatDateForSummary(date)} a las ${time}, en ${branch} con ${therapist}.`;
      setWhatsappUrl(buildWhatsAppUrl(message));
      setSubmittedMessage("Reserva registrada correctamente. Se prepararon recordatorios de 24 horas y del mismo día.");
      setName("");
      setEmail("");
      setPhone("");
      setComments("");
      setTime("");
      setSlots((current) => current.filter((slot) => slot !== time));
      setAvailabilityByDate((current) => ({ ...current, [date]: {
        slots: slots.filter(slot => slot !== time),
        blockedByLeadTime: current[date]?.blockedByLeadTime || false
      } }));
    } catch (err: any) {
      setClock(Date.now());
      setError(err.message || "No se pudo registrar la reserva.");
    } finally {
      setSubmitting(false);
    }
  }

  function resetSelection(){setDate("");setTime("");setSlots([]);setAvailabilityByDate({});setLoadingMonthAvailability(true);setSubmittedMessage("");setWhatsappUrl("");}
  // Keep the first server/client render identical, even if the page was built
  // in a different month. Availability becomes visible after hydration.
  if (!ready) return <div className="u43-panel" role="status"><h3>{title}</h3><p className="u43-note">Preparando calendario…</p></div>;
  return <div className="u43-agenda-grid">
    <div className="u43-panel u45-booking-panel">
      <h3>{title}</h3>
      <p className="u43-note">Selecciona el mes, marca un día disponible y luego elige el horario.</p>
      <div className="u43-filters">
        <label>Mes<select value={selectedMonth?.key} disabled={submitting} onChange={e=>{setSelectedMonthKey(e.target.value);resetSelection()}}>{monthOptions.map(m=><option value={m.key} key={m.key}>{m.label}</option>)}</select></label>
        <label>Sucursal<select value={branch} disabled={submitting} onChange={e=>{setBranch(e.target.value);resetSelection()}}>{branches.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Masoterapeuta<select value={therapist} disabled={submitting} onChange={e=>{setTherapist(e.target.value);resetSelection()}}>{therapists.map(x=><option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="u45-booking-notice">
        <div><strong>Reserva con 48 horas de anticipación</strong><p>¿Necesitas una sesión antes? Consulta directamente por WhatsApp.</p></div>
        <a href={urgencyUrl} target="_blank" rel="noopener noreferrer">Consultar por WhatsApp →</a>
      </div>
      <div className="u43-cal-slots">
        <div>
          <div className="u43-cal">
            <div className="u43-cal-title">{selectedMonth?.label}</div>
            <div className="u43-cal-grid">
              {['D','L','M','M','J','V','S'].map((d,i)=><span className="u43-weekday" key={i}>{d}</span>)}
              {monthCalendarDays.map((d,i)=>{
                if(!d) return <span key={`empty-${i}`}/>;
                const iso=toISODate(d);
                const status=getDayStatus(iso, availabilityByDate[iso], clock);
                const available=status==="available" && !loadingMonthAvailability;
                const className=status==="restricted"?"u45-restricted":status==="pending"?"pending":status==="unavailable"?"u43-off":"";
                const description=status==="restricted"?"menos de 48 horas; consulta por WhatsApp":status==="pending"?"disponibilidad sin verificar":available?"disponible":"sin agenda";
                return <button key={iso} type="button" className={`u43-day ${className} ${date===iso&&available?'u43-selected':''}`}
                  disabled={!available||submitting} aria-pressed={date===iso&&available} aria-label={`${d.getDate()}, ${description}`}
                  onClick={()=>{if(date!==iso){setDate(iso);setTime("");setSlots([]);setLoadingSlots(true);setSubmittedMessage("");setWhatsappUrl("")}}}>{d.getDate()}</button>;
              })}
            </div>
          </div>
          <div className="u43-legend">
            <span><i className="u43-dot" style={{background:'#83ae8c'}}/>Disponible</span>
            <span><i className="u43-dot" style={{background:'#d9a39b'}}/>Sin agenda</span>
            <span><i className="u43-dot" style={{background:'#c4af8b'}}/>Menos de 48 h / consulta</span>
          </div>
        </div>
        <div>
          <h3 className="u45-slots-heading">Horarios disponibles</h3>
          {loadingMonthAvailability?<p className="u43-note">Revisando disponibilidad…</p>:!date?<p className="u43-note">Selecciona un día verde.</p>:loadingSlots?<p className="u43-note">Cargando horarios…</p>:eligibleSlots.length===0?<p className="u43-note">No hay horarios disponibles con 48 horas de anticipación.</p>:<>
            <p className="u45-slotdate">{formatSelectedDate(date)}</p>
            <div className="u43-slots">{eligibleSlots.map(t=><button className={`u43-slot ${time===t?'u43-on':''}`} type="button" key={t} disabled={submitting} aria-pressed={time===t} onClick={()=>setTime(t)}>{t}</button>)}</div>
            <p className="u43-note u45-slotnote">Bloques de 1 hora.</p>
          </>}
        </div>
      </div>
      {!loadingMonthAvailability&&Object.values(availabilityByDate).some(v=>v===null)&&<p className="u43-note" role="status">No pudimos verificar algunos días (en gris). Cambia de mes o recarga la página para volver a consultar.</p>}
    </div><div className="u43-panel"><h3>Datos de contacto</h3><p className="u43-note">Completa tu solicitud de reserva.</p><form className="u43-formgrid" onSubmit={handleSubmit}><label className="u43-full">Servicio<select required value={service} disabled={submitting} onChange={e=>setService(e.target.value)}><option value="">Selecciona tu servicio</option>{services.map(x=><option key={x} value={x}>{x}</option>)}</select></label><label className="u43-full">Nombre completo<input required autoComplete="name" placeholder="Tu nombre" value={name} onChange={e=>setName(e.target.value)}/></label><label>Correo<input required type="email" autoComplete="email" placeholder="Tu correo" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Teléfono<input required type="tel" autoComplete="tel" placeholder="+56 9 ..." value={phone} onChange={e=>setPhone(e.target.value)}/></label><label className="u43-full">Comentarios<textarea rows={2} placeholder="Opcional" value={comments} onChange={e=>setComments(e.target.value)}/></label><div className="u43-full u43-summary"><strong>Resumen de tu reserva</strong><br/>{service||'Servicio por seleccionar'}<br/>{branch} · {therapist}<br/>{formatDateForSummary(date)} · {time||'Horario por seleccionar'}{pricing.hasDiscount&&<><br/><strong>Oferta {pricing.offerMonthName}: {pricing.discountPercent}% de descuento</strong><br/>{pricing.finalPrice!==null?`Total: ${formatCLP(pricing.finalPrice)} (antes ${formatCLP(pricing.originalPrice)})`:'Descuento sobre valor acordado'}</>}</div><button className="u43-btn u43-full" type="submit" disabled={submitting||loadingSlots||loadingMonthAvailability||!service||!date||!time||!eligibleSlots.includes(time)}>{submitting?'Guardando…':'Solicitar reserva'}</button></form>{submittedMessage&&<div className="u43-success" role="status" style={{marginTop:12}}>{submittedMessage}{whatsappUrl&&<p><a className="u43-btn" href={whatsappUrl} target="_blank" rel="noopener noreferrer">Confirmar por WhatsApp</a></p>}</div>}{error&&<div className="u43-error" role="alert" style={{marginTop:12}}>{error}</div>}</div></div>;
}

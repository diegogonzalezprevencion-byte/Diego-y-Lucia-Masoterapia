// All appointment dates/hours represent the local time in metropolitan Chile.
// Compare absolute timestamps, not calendar-day differences (including DST changes).
export const BOOKING_LEAD_HOURS = 48;
export const BOOKING_LEAD_MS = BOOKING_LEAD_HOURS * 60 * 60 * 1000;
export const BOOKING_LEAD_MESSAGE =
  "Las reservas en línea requieren al menos 48 horas de anticipación. Consulta directamente por WhatsApp.";
export const BOOKING_TIME_ZONE = "America/Santiago";
export const BOOKING_HOURS = Array.from({ length: 13 }, (_, i) => `${String(i + 9).padStart(2, "0")}:00`);

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BOOKING_TIME_ZONE,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});

function chileParts(timestamp: number) {
  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(timestamp)) values[part.type] = part.value;
  return values;
}

export function chileDateISO(timestamp = Date.now()) {
  const p = chileParts(timestamp);
  return `${p.year}-${p.month}-${p.day}`;
}

export function isValidBookingDate(date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
}

export function isBookingHour(hour: unknown): hour is string {
  return typeof hour === "string" && BOOKING_HOURS.includes(hour);
}

export function chileAppointmentTimestamp(date: unknown, hour: unknown): number | null {
  if (!isValidBookingDate(date) || !isBookingHour(hour)) return null;
  // Guess the UTC timestamp, then adjust until its Santiago wall clock matches.
  const wallClock = Date.parse(`${date}T${hour}:00Z`);
  let timestamp = wallClock;
  for (let i = 0; i < 4; i++) {
    const p = chileParts(timestamp);
    const actualWallClock = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
    const delta = wallClock - actualWallClock;
    if (delta === 0) return timestamp;
    timestamp += delta;
  }
  return null;
}

export function hasBookingLeadTime(date: unknown, hour: unknown, now = Date.now()) {
  const timestamp = chileAppointmentTimestamp(date, hour);
  return timestamp !== null && timestamp - now >= BOOKING_LEAD_MS;
}

export function wholeDayWithinLeadTime(date: string, now = Date.now()) {
  return date >= chileDateISO(now) && !hasBookingLeadTime(date, "21:00", now);
}

export function filterBookableSlots(date: string, slots: string[], now = Date.now()) {
  const eligible = slots.filter(slot => hasBookingLeadTime(date, slot, now));
  return {
    slots: eligible,
    blockedByLeadTime: date >= chileDateISO(now) && eligible.length === 0 &&
      (wholeDayWithinLeadTime(date, now) || slots.some(isBookingHour))
  };
}

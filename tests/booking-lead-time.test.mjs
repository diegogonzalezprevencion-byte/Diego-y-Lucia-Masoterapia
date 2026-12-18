// Run with Node.js 22.18+ (Node 24 recommended): node --test tests/booking-lead-time.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  chileDateISO, chileAppointmentTimestamp, hasBookingLeadTime, filterBookableSlots,
  wholeDayWithinLeadTime, BOOKING_LEAD_MS, isValidBookingDate
} from "../lib/bookingLeadTime.ts";

test("Santiago summer and winter hours convert correctly to UTC", () => {
  assert.equal(chileAppointmentTimestamp("2026-12-19", "16:00"), Date.parse("2026-12-19T19:00:00Z"));
  assert.equal(chileAppointmentTimestamp("2026-07-19", "16:00"), Date.parse("2026-07-19T20:00:00Z"));
  assert.equal(chileDateISO(Date.parse("2026-12-18T01:00:00Z")), "2026-12-17");
});

test("48-hour boundary allows exactly 48 hours but rejects one millisecond less", () => {
  const appointment = chileAppointmentTimestamp("2026-12-19", "16:00");
  assert.equal(hasBookingLeadTime("2026-12-19", "16:00", appointment - BOOKING_LEAD_MS), true);
  assert.equal(hasBookingLeadTime("2026-12-19", "16:00", appointment - BOOKING_LEAD_MS + 1), false);
  assert.equal(hasBookingLeadTime("2026-12-19", "16:00", appointment - BOOKING_LEAD_MS - 1), true);
});

test("A date can contain both blocked and permitted hours", () => {
  const now = Date.parse("2026-12-17T19:00:00Z");
  assert.deepEqual(filterBookableSlots("2026-12-19", ["09:00", "15:00", "16:00", "21:00"], now),
    { slots: ["16:00", "21:00"], blockedByLeadTime: false });
  assert.deepEqual(filterBookableSlots("2026-12-19", ["09:00"], now),
    { slots: [], blockedByLeadTime: true });
  assert.deepEqual(filterBookableSlots("2026-12-19", [], now),
    { slots: [], blockedByLeadTime: false });
  assert.equal(wholeDayWithinLeadTime("2026-12-18", now), true);
  assert.equal(wholeDayWithinLeadTime("2026-12-19", now), false);
  assert.deepEqual(filterBookableSlots("2026-12-16", ["21:00"], now),
    { slots: [], blockedByLeadTime: false });
});

test("Elapsed time across the spring DST transition is not two calendar days", () => {
  // Santiago advances the clock on September 6, 2026.
  const now = chileAppointmentTimestamp("2026-09-05", "16:00");
  assert.equal(chileAppointmentTimestamp("2026-09-07", "16:00") - now, 47 * 3600000);
  assert.equal(hasBookingLeadTime("2026-09-07", "16:00", now), false);
  assert.equal(hasBookingLeadTime("2026-09-07", "17:00", now), true);
});

test("Elapsed time across the autumn DST transition is not two calendar days", () => {
  const now = chileAppointmentTimestamp("2026-04-04", "16:00");
  assert.equal(chileAppointmentTimestamp("2026-04-06", "16:00") - now, 49 * 3600000);
  assert.equal(hasBookingLeadTime("2026-04-06", "15:00", now), true);
  assert.equal(hasBookingLeadTime("2026-04-06", "14:00", now), false);
});

test("Invalid dates, times and past bookings are rejected", () => {
  assert.equal(isValidBookingDate("2026-02-30"), false);
  assert.equal(hasBookingLeadTime("2026-12-19", "09:30", 0), false);
  assert.equal(hasBookingLeadTime("2026-12-19", "22:00", 0), false);
  assert.equal(hasBookingLeadTime("2026-12-19", "09:00", Date.parse("2026-12-20T00:00:00Z")), false);
  assert.equal(chileAppointmentTimestamp("2026-13-01", "09:00"), null);
});

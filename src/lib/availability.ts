import { addMinutes } from "date-fns";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";

export interface WorkingDayRule {
  dayOfWeek: number; // 0=Sun .. 6=Sat
  isOpen: boolean;
  startTime: string; // "09:00"
  endTime: string; // "17:30"
  breakStart?: string | null;
  breakEnd?: string | null;
}

export interface BusyInterval {
  startAt: Date;
  endAt: Date; // For bookings, pass bufferEndAt so cleanup buffer is respected!
}

export interface BookingLockCandidate {
  startAt: Date;
  bufferEndAt: Date;
  status: string;
  softLockExpiresAt: Date | null;
}

export interface TimeSlot {
  startIso: string;
  endIso: string;
  bufferEndIso: string;
  label: string; // e.g. "09:30"
}

/**
 * Lazy Soft-Lock Expiry check:
 * Returns true if a booking currently blocks calendar availability at `now`.
 * - CONFIRMED / COMPLETED always block.
 * - PENDING_PAYMENT / PENDING_APPROVAL block ONLY while softLockExpiresAt > now.
 * - CANCELLED / DECLINED / EXPIRED / NO_SHOW do NOT block.
 */
export function isBookingActivelyBlocking(
  booking: BookingLockCandidate,
  now = new Date()
): boolean {
  if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") {
    return true;
  }
  if (booking.status === "PENDING_PAYMENT" || booking.status === "PENDING_APPROVAL") {
    if (!booking.softLockExpiresAt) return true;
    return booking.softLockExpiresAt.getTime() > now.getTime();
  }
  return false;
}

function intervalsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

/**
 * Generates all available start times for a given salon date ("YYYY-MM-DD").
 */
export function computeAvailableSlots(params: {
  dateYmd: string; // "2026-11-28" in salon timezone
  timezone: string; // "Africa/Johannesburg"
  workingDay: WorkingDayRule | null | undefined;
  serviceDurationMinutes: number;
  cleanupBufferMinutes: number;
  slotIntervalMinutes: number;
  minLeadTimeMinutes: number;
  busyIntervals: BusyInterval[];
  now?: Date;
}): TimeSlot[] {
  const {
    dateYmd,
    timezone,
    workingDay,
    serviceDurationMinutes,
    cleanupBufferMinutes,
    slotIntervalMinutes,
    minLeadTimeMinutes,
    busyIntervals,
  } = params;
  const now = params.now ?? new Date();

  if (!workingDay || !workingDay.isOpen) {
    return [];
  }

  const dayStartUtc = fromZonedTime(`${dateYmd}T${workingDay.startTime}:00`, timezone);
  const dayEndUtc = fromZonedTime(`${dateYmd}T${workingDay.endTime}:00`, timezone);

  const allBusy: BusyInterval[] = [...busyIntervals];

  if (workingDay.breakStart && workingDay.breakEnd) {
    allBusy.push({
      startAt: fromZonedTime(`${dateYmd}T${workingDay.breakStart}:00`, timezone),
      endAt: fromZonedTime(`${dateYmd}T${workingDay.breakEnd}:00`, timezone),
    });
  }

  const earliestAllowedStart = addMinutes(now, minLeadTimeMinutes);
  const slots: TimeSlot[] = [];

  let cursor = dayStartUtc;
  while (true) {
    const serviceEnd = addMinutes(cursor, serviceDurationMinutes);
    const bufferEnd = addMinutes(serviceEnd, cleanupBufferMinutes);

    // Service itself must finish by closing time (buffer may spill slightly or stay inside; we keep serviceEnd <= dayEndUtc)
    if (serviceEnd.getTime() > dayEndUtc.getTime()) {
      break;
    }

    if (cursor.getTime() >= earliestAllowedStart.getTime()) {
      const hasConflict = allBusy.some((busy) =>
        intervalsOverlap(cursor, bufferEnd, busy.startAt, busy.endAt)
      );

      if (!hasConflict) {
        slots.push({
          startIso: cursor.toISOString(),
          endIso: serviceEnd.toISOString(),
          bufferEndIso: bufferEnd.toISOString(),
          label: formatInTimeZone(cursor, timezone, "HH:mm"),
        });
      }
    }

    cursor = addMinutes(cursor, slotIntervalMinutes);
  }

  return slots;
}

export function getDayOfWeekInTimezone(dateYmd: string, timezone: string): number {
  const noonUtc = fromZonedTime(`${dateYmd}T12:00:00`, timezone);
  // ISO day of week: 1 (Mon) .. 7 (Sun). Convert to 0 (Sun) .. 6 (Sat).
  const isoDay = Number(formatInTimeZone(noonUtc, timezone, "i"));
  return isoDay === 7 ? 0 : isoDay;
}

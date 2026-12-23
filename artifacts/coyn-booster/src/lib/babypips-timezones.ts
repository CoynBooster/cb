export type BabyPipsSessionId = "SYDNEY" | "TOKYO" | "LONDON" | "NEW_YORK";

export interface HomeTimezoneOption {
  id: string;
  label: string;
  offsetMinutes: number;
}

/**
 * Common trader home timezones for BabyPips.com session conversion.
 * Default is Africa/Johannesburg (UTC+2 / SAST).
 */
export const HOME_TIMEZONES: HomeTimezoneOption[] = [
  { id: "Africa/Johannesburg", label: "Johannesburg (UTC+2)", offsetMinutes: 120 },
  { id: "UTC", label: "UTC / GMT (UTC+0)", offsetMinutes: 0 },
  { id: "Europe/London", label: "London (UTC+0)", offsetMinutes: 0 },
  { id: "America/New_York", label: "New York (UTC-5)", offsetMinutes: -300 },
  { id: "Asia/Dubai", label: "Dubai (UTC+4)", offsetMinutes: 240 },
  { id: "Asia/Kolkata", label: "India / IST (UTC+5:30)", offsetMinutes: 330 },
  { id: "Asia/Singapore", label: "Singapore (UTC+8)", offsetMinutes: 480 },
  { id: "Asia/Tokyo", label: "Tokyo (UTC+9)", offsetMinutes: 540 },
  { id: "Australia/Sydney", label: "Sydney (UTC+10)", offsetMinutes: 600 },
];

export interface BabyPipsDisplaySession {
  id: BabyPipsSessionId;
  label: string;
  utcOpen: number;
  utcClose: number;
}

export const BABYPIPS_DISPLAY_SESSIONS: BabyPipsDisplaySession[] = [
  { id: "SYDNEY", label: "Sydney", utcOpen: 22, utcClose: 7 },
  { id: "TOKYO", label: "Tokyo (Asia)", utcOpen: 0, utcClose: 9 },
  { id: "LONDON", label: "London", utcOpen: 8, utcClose: 17 },
  { id: "NEW_YORK", label: "New York", utcOpen: 13, utcClose: 22 },
];

function formatMinutesOfDay(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatBabyPipsSessionHours(session: BabyPipsDisplaySession, timezoneId: string): string {
  const tz = HOME_TIMEZONES.find((t) => t.id === timezoneId) ?? HOME_TIMEZONES[0];
  const openStr = formatMinutesOfDay(session.utcOpen * 60 + tz.offsetMinutes);
  const closeStr = formatMinutesOfDay(session.utcClose * 60 + tz.offsetMinutes);
  return `${openStr}–${closeStr}`;
}

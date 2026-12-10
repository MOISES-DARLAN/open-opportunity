import type { OpeningRange, OpenStatus, SpecialDay } from "./types";

const weekdayNames = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const weekdayIndex: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const lookAheadDays = 21;

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function isValidTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function addDays(day: string, amount: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + amount)).toISOString().slice(0, 10);
}

export function localClock(date: Date, timeZone: string): { weekday: number; minutes: number; day: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    weekday: weekdayIndex[read("weekday")] ?? 0,
    minutes: Number(read("hour")) * 60 + Number(read("minute")),
    day: `${read("year")}-${read("month")}-${read("day")}`,
  };
}

export function formatTime(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}`;
}

export function formatDay(day: string): string {
  const [, month, date] = day.split("-");
  return `${date}/${month}`;
}

interface Interval {
  start: number;
  end: number;
}

function intervalsAround(ranges: OpeningRange[], specials: SpecialDay[], today: string, weekday: number): Interval[] {
  const byDay = new Map(specials.map((special) => [special.day, special]));
  const intervals: Interval[] = [];
  const push = (offset: number, opens: string, closes: string) => {
    const start = offset * 1440 + toMinutes(opens);
    let end = offset * 1440 + toMinutes(closes);
    if (end <= start) end += 1440;
    intervals.push({ start, end });
  };
  for (let offset = -1; offset <= lookAheadDays; offset++) {
    const special = byDay.get(addDays(today, offset));
    if (special) {
      if (!special.closed) push(offset, special.opens, special.closes);
      continue;
    }
    const dayOfWeek = (((weekday + offset) % 7) + 7) % 7;
    for (const range of ranges) if (range.weekday === dayOfWeek) push(offset, range.opens, range.closes);
  }
  return intervals.sort((a, b) => a.start - b.start);
}

function describeNext(next: Interval, today: string, weekday: number): string {
  const offset = Math.floor(next.start / 1440);
  const opensAt = formatTime(next.start % 1440);
  if (offset === 0) return `hoje às ${opensAt}`;
  if (offset === 1) return `amanhã às ${opensAt}`;
  const name = weekdayNames[(weekday + offset) % 7];
  if (offset < 7) return `${name} às ${opensAt}`;
  return `${name}, ${formatDay(addDays(today, offset))}, às ${opensAt}`;
}

export function openStatus(ranges: OpeningRange[], date: Date, timeZone: string, closedNow: boolean, specials: SpecialDay[] = []): OpenStatus {
  if (ranges.length === 0 && specials.every((special) => special.closed)) return { open: false, label: "Horários ainda não definidos" };
  const clock = localClock(date, timeZone);
  const now = clock.minutes;
  const intervals = intervalsAround(ranges, specials, clock.day, clock.weekday);
  const current = intervals.find((interval) => interval.start <= now && now < interval.end);
  if (current && !closedNow) return { open: true, label: `Aberto até ${formatTime(current.end % 1440)}` };
  if (closedNow && current) return { open: false, label: "Fechado no momento" };
  const next = intervals.find((interval) => interval.start > now);
  const today = specials.find((special) => special.day === clock.day);
  if (today?.closed) {
    const label = today.note ? `Fechado hoje · ${today.note}` : "Fechado hoje";
    return { open: false, label, holiday: true, detail: next ? `Abre ${describeNext(next, clock.day, clock.weekday)}` : undefined };
  }
  if (!next) return { open: false, label: "Fechado" };
  return { open: false, label: `Fechado · abre ${describeNext(next, clock.day, clock.weekday)}` };
}

export function upcomingSpecials(specials: SpecialDay[], date: Date, timeZone: string, days = 14): SpecialDay[] {
  const today = localClock(date, timeZone).day;
  const last = addDays(today, days);
  return specials.filter((special) => special.day >= today && special.day <= last).sort((a, b) => a.day.localeCompare(b.day));
}

function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function nationalHolidays(year: number): { day: string; note: string }[] {
  const pascoa = easter(year);
  const list = [
    { day: `${year}-01-01`, note: "Ano-Novo" },
    { day: addDays(pascoa, -48), note: "Carnaval" },
    { day: addDays(pascoa, -47), note: "Carnaval" },
    { day: addDays(pascoa, -2), note: "Sexta-feira Santa" },
    { day: `${year}-04-21`, note: "Tiradentes" },
    { day: `${year}-05-01`, note: "Dia do Trabalho" },
    { day: addDays(pascoa, 60), note: "Corpus Christi" },
    { day: `${year}-09-07`, note: "Independência" },
    { day: `${year}-10-12`, note: "Nossa Senhora Aparecida" },
    { day: `${year}-11-02`, note: "Finados" },
    { day: `${year}-11-15`, note: "Proclamação da República" },
    { day: `${year}-11-20`, note: "Consciência Negra" },
    { day: `${year}-12-25`, note: "Natal" },
  ];
  return list.sort((a, b) => a.day.localeCompare(b.day));
}

import { toMilliseconds } from "./timeUtils";

export const BUSINESS_TIMEZONE =
  "Asia/Colombo";

const businessDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: BUSINESS_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

export function getBusinessDate(
  value = new Date()
) {
  const time = toMilliseconds(value);
  if (time === null) return "";
  const parts = businessDateFormatter.formatToParts(time);

  const result = Object.fromEntries(
    parts.map((part) => [
      part.type,
      part.value,
    ])
  );

  return `${result.year}-${result.month}-${result.day}`;
}

export function shiftBusinessDate(
  dateKey,
  days
) {
  const date = new Date(
    `${dateKey}T12:00:00+05:30`
  );

  date.setUTCDate(
    date.getUTCDate() + days
  );

  return getBusinessDate(date);
}

export function getBusinessStart(dateKey) {
  return new Date(
    `${dateKey}T00:00:00+05:30`
  );
}

export function getRecentBusinessDays(
  count = 7,
  today = getBusinessDate()
) {
  return Array.from(
    { length: count },

    (_, index) =>
      shiftBusinessDate(
        today,
        index - count + 1
      )
  );
}

export function formatBusinessDay(dateKey) {
  return new Date(
    `${dateKey}T12:00:00+05:30`
  ).toLocaleDateString("en-GB", {
    timeZone: BUSINESS_TIMEZONE,
    day: "numeric",
    month: "short",
  });
}

export function formatBusinessTime(timestamp) {
  const time = toMilliseconds(timestamp);
  if (time === null) return "—";
  const date = new Date(time);

  return date.toLocaleString("en-GB", {
    timeZone: BUSINESS_TIMEZONE,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

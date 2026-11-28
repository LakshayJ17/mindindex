"use client";

import { useSyncExternalStore } from "react";

// Server rendering doesn't know the visitor's time zone, so times are filled
// in by the browser using its own time zone and date style: IST for someone in
// India, local time for everyone else. Before that, a blank space holds the line.
const subscribe = () => () => {};
const useIsClient = () => useSyncExternalStore(subscribe, () => true, () => false);

const UNITS = [
  ["year", 31_536_000_000],
  ["month", 2_592_000_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

function relative(date) {
  const ms = date.getTime() - Date.now();
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(ms) >= size || unit === "minute") return rtf.format(Math.round(ms / size), unit);
  }
  return "";
}

function absolute(date, withTime) {
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

/** format: "datetime" (Nov 28, 9:52 PM), "date" (Nov 28) or "relative" (2 hours ago). */
export default function LocalTime({ iso, format = "datetime", className }) {
  const isClient = useIsClient();
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  let text = " ";
  let title;
  if (isClient) {
    text = format === "relative" ? relative(date) : absolute(date, format === "datetime");
    // dateStyle/timeStyle can't be combined with timeZoneName, so name the parts.
    title = date.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
  }

  return (
    <time dateTime={iso} title={title} className={className}>
      {text}
    </time>
  );
}

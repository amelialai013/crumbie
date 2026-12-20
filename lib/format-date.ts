const pickupDateFormatter = new Intl.DateTimeFormat("en-AU", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Australia/Melbourne",
});

export function formatPickupDate(date: string) {
  const value = new Date(`${date}T12:00:00+10:00`);
  if (Number.isNaN(value.getTime())) return date || "—";
  const parts = pickupDateFormatter.formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")}, ${part("day")} ${part("month")}`;
}

// Admin display: always day, month, year.
export function formatAdminDate(date: string) {
  const value = new Date(`${date}T12:00:00+10:00`);
  if (!date || Number.isNaN(value.getTime())) return date || "—";
  return value.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Melbourne" });
}

export function formatPickupDateYear(date: string) {
  const value = new Date(`${date}T12:00:00+10:00`);
  if (Number.isNaN(value.getTime())) return date || "—";
  return `${formatPickupDate(date)} ${value.toLocaleDateString("en-AU", { year: "numeric", timeZone: "Australia/Melbourne" })}`;
}

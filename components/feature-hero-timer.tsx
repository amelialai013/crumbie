"use client";

import { Fragment, useEffect, useState } from "react";

const units = [
  ["Days", 86400],
  ["Hours", 3600],
  ["Mins", 60],
  ["Secs", 1],
] as const;

const closeFormat = new Intl.DateTimeFormat("en-AU", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Australia/Melbourne",
});

function closeLabel(target: number) {
  const parts = Object.fromEntries(closeFormat.formatToParts(target).map((part) => [part.type, part.value]));
  const time = `${parts.hour}${parts.minute === "00" ? "" : `:${parts.minute}`}${String(parts.dayPeriod).toLowerCase()}`;
  return `${parts.weekday} ${parts.day} ${parts.month}, ${time}`;
}

export default function FeatureHeroTimer({ target }: { target: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // Set after mount so server and client markup match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (now !== null && target <= now) return null;
  const total = now === null ? 0 : Math.max(0, Math.floor((target - now) / 1000));
  return (
    <div className="feature-hero-timer" role="timer" aria-label="Orders close">
      <div className="feature-hero-timer-head">
        Orders close {closeLabel(target)}
      </div>
      <div className="feature-hero-timer-row">
        {units.map(([label, size], index) => (
          <Fragment key={label}>
            <div>
              <b suppressHydrationWarning>{now === null ? "--" : String(index === 0 ? Math.floor(total / size) : Math.floor(total / size) % (index === 1 ? 24 : 60)).padStart(2, "0")}</b>
              <i>{label}</i>
            </div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

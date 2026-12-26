import { formatClock, formatShortDay } from "@/lib/format";

/** `minutes` is how long before the sun, negative when after it. Null for a day without a bird. */
export type SunDay = {
  day: string;
  bird: { at: string; minutes: number } | null;
  isToday: boolean;
};

const LABEL_GAP = 5; // days between two labels, or they run into each other

/** A dot per day, above the line when the bird came before sunrise or sunset. */
export function SunChart({ days }: { days: SunDay[] }) {
  const values = days.flatMap((d) => (d.bird ? [d.bird.minutes] : []));
  const top = Math.max(0, ...values);
  const bottom = Math.min(0, ...values);
  const height = (minutes: number) => ((minutes - bottom) / (top - bottom || 1)) * 100;
  const line = height(0);

  // Name today, and the day that is furthest from the line.
  const today = days.findIndex((d) => d.isToday && d.bird);
  const size = (d: SunDay) => (d.bird ? Math.abs(d.bird.minutes) : -1);
  const furthest = days.reduce((best, d, i) => (size(d) > size(days[best]) ? i : best), 0);
  const hasLabel = (i: number) =>
    i === today || (i === furthest && (today < 0 || Math.abs(today - i) >= LABEL_GAP));

  return (
    <ol className="sun-days" aria-hidden="true">
      {days.map(({ day, bird, isToday }, i) => (
        <li key={day} className={isToday ? "today" : undefined}>
          <div className="sun-plot">
            {bird && (
              <span
                className="stem"
                style={{
                  bottom: `${Math.min(line, height(bird.minutes))}%`,
                  height: `${Math.abs(height(bird.minutes) - line)}%`,
                }}
              />
            )}
            <span className="sun-line" style={{ bottom: `${line}%` }} />
            {bird && (
              <>
                <span className="dot-mark" style={{ bottom: `${height(bird.minutes)}%` }} />
                {hasLabel(i) && (
                  <span
                    className={bird.minutes < 0 ? "dot-label below" : "dot-label"}
                  >
                    {isToday && "vandaag, "}
                    {duration(bird.minutes)}
                  </span>
                )}
              </>
            )}
          </div>
          <span className="hour">{Number(day.slice(8))}</span>
        </li>
      ))}
    </ol>
  );
}

export function SunTable({ days, sun }: { days: SunDay[]; sun: string }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Dag</th>
          <th scope="col">Uur</th>
          <th scope="col">Tegenover {sun}</th>
        </tr>
      </thead>
      <tbody>
        {days.map(({ day, bird }) => (
          <tr key={day}>
            <th scope="row">{formatShortDay(day)}</th>
            <td>{bird ? formatClock(bird.at) : "–"}</td>
            <td>{bird ? compare(bird.minutes) : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function compare(minutes: number): string {
  if (minutes === 0) return "gelijk";
  return `${duration(minutes)} ${minutes > 0 ? "ervoor" : "erna"}`;
}

/** "26 min" or "7 u 27" */
function duration(minutes: number): string {
  const size = Math.abs(minutes);
  if (size < 60) return `${size} min`;
  return `${Math.floor(size / 60)} u ${String(size % 60).padStart(2, "0")}`;
}

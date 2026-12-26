/** Standing bars with the number on top. */
export function Bars({
  bars,
  className = "",
}: {
  bars: { label: string; value: number }[];
  className?: string;
}) {
  const highest = Math.max(...bars.map((b) => b.value));
  return (
    <ol className={`hour-bars ${className}`}>
      {bars.map(({ label, value }) => (
        <li key={label}>
          <span className="hour">{label}</span>
          <span className="column">
            {value > 0 && (
              <>
                {value}
                <span style={{ height: `${(value / highest) * 85}%` }} />
              </>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

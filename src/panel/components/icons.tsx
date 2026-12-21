/**
 * The mark: a "tumbling E" from the optotype charts used in eye exams,
 * drawn on a 5×5 grid like the real thing, with one vermilion stroke.
 */
export function Mark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2" y="2" width="4" height="16" fill="currentColor" />
      <rect x="2" y="2" width="16" height="4" fill="currentColor" />
      <rect x="2" y="8" width="16" height="4" fill="var(--accent)" />
      <rect x="2" y="14" width="16" height="4" fill="currentColor" />
    </svg>
  );
}

const icon = (d: string) =>
  function Icon() {
    return (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d={d} />
      </svg>
    );
  };

export const IconPlay = icon('M4.5 3v10l8-5z');
export const IconPause = icon('M5 3v10M11 3v10');
export const IconStop = icon('M4 4h8v8H4z');
export const IconBook = icon('M2 3h4.5A1.5 1.5 0 0 1 8 4.5V13a1 1 0 0 0-1-1H2zM14 3H9.5A1.5 1.5 0 0 0 8 4.5V13a1 1 0 0 1 1-1h5z');
export const IconMic = icon('M8 2a2 2 0 0 1 2 2v4a2 2 0 0 1-4 0V4a2 2 0 0 1 2-2zM4 8a4 4 0 0 0 8 0M8 12v2');
export const IconHash = icon('M3 6h10M3 10h10M6.5 2.5l-1 11M10.5 2.5l-1 11');
export const IconCopy = icon('M5 5V3h8v8h-2M3 5h8v8H3z');
export const IconSpeak = icon('M3 6h2l3-3v10l-3-3H3zM11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6 6 0 0 1 0 9');
export const IconRefresh = icon('M13 8a5 5 0 1 1-1.5-3.5M13 2.5V5h-2.5');
export const IconPower = icon('M8 2v6M4.4 4.4a5 5 0 1 0 7.2 0');

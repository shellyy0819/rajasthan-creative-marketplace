const FLAKES = 48;

/** Fixed positions, sizes and speeds (a seeded sequence), so the snow is the same on every render and never flickers on hydration. */
const flakes = (() => {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: FLAKES }, (_, i) => ({
    left: `${(rnd() * 100).toFixed(1)}%`,
    size: `${3 + Math.round(rnd() * 3)}px`,
    delay: `${(-rnd() * 24).toFixed(1)}s`,
    time: `${(14 + rnd() * 14).toFixed(1)}s`,
    drift: `${Math.round((rnd() - 0.5) * 120)}px`,
    opacity: (0.45 + rnd() * 0.4).toFixed(2),
    key: i,
  }));
})();

/** Snow falling over the whole site while the Christmas theme is live: fixed, ignores the pointer, hidden for visitors who asked for less motion. */
export function ChristmasSnow() {
  return (
    <div className="xmas-snow" aria-hidden="true">
      {flakes.map(f => (
        <i key={f.key} style={{ left: f.left, width: f.size, height: f.size, opacity: f.opacity, animationDelay: f.delay, animationDuration: f.time, ['--drift' as string]: f.drift }} />
      ))}
    </div>
  );
}

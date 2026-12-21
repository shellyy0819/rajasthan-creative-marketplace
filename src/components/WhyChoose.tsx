const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const REASONS = [
  {
    title: 'Makers near you',
    text: 'Find independent makers and creative workshops in your own city.',
    icon: <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z" /><circle cx="12" cy="10" r="2.5" /></>,
  },
  {
    title: 'Talk to the maker',
    text: 'You deal with the maker yourself. We don’t sit in the middle.',
    icon: <><path d="M4 5h16v10H9l-5 4V5Z" /><path d="M8 9h8M8 12h5" /></>,
  },
  {
    title: 'No commission',
    text: 'Makers keep what they earn, so prices stay fair.',
    icon: <><circle cx="12" cy="12" r="8" /><path d="m9 15 6-6M9.5 9.5h.01M14.5 14.5h.01" /></>,
  },
  {
    title: 'Learn hands-on',
    text: 'Join workshops taught by the artisans who make the work.',
    icon: <><path d="M8 3h8l-1 6a3 3 0 0 0 3 3v1a6 6 0 0 1-12 0v-1a3 3 0 0 0 3-3L8 3Z" /><path d="M12 19v2" /></>,
  },
];

/** Four numbered reasons to use Craftofy, shown on the home page as the last block, just above the footer. */
export function WhyChoose() {
  return (
    <section className="why" aria-labelledby="why-h">
      <div className="why-head">
        <h2 id="why-h">Why Choose Craftofy</h2>
        <p>Your city’s makers, within reach.</p>
      </div>
      <ol>
        {REASONS.map((r, i) => (
          <li key={r.title}>
            <div className="why-top">
              <span className="why-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" {...ICON}>{r.icon}</svg>
            </div>
            <h3>{r.title}</h3>
            <p>{r.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

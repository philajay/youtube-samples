import type { PersonaCard } from '../../../shared/types';

export default function Home({
  personas,
  error,
  onSelect,
}: {
  personas: PersonaCard[] | null;
  error: string | null;
  onSelect: (p: PersonaCard) => void;
}) {
  return (
    <main className="page home">
      <header className="hero">
        <h1>Who do you want to talk to?</h1>
        <p>Pick a friend. They'll start the conversation — and you can show them pictures too.</p>
      </header>

      {error && <p className="error">{error}</p>}
      {!personas && !error && <p className="muted">Loading…</p>}

      {personas && (
        <div className="personas">
          {personas.map((p) => (
            <button
              key={p.id}
              className="persona-card"
              onClick={() => onSelect(p)}
              style={{ ['--accent' as string]: p.accentColor }}
            >
              <img src={p.avatar} alt={p.name} className="persona-avatar" />
              <div className="persona-info">
                <span className="persona-name">{p.name}</span>
                <span className="persona-role">{p.role}</span>
                <span className="persona-tagline">{p.tagline}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      <p className="disclaimer">AI companions — not real people.</p>
    </main>
  );
}

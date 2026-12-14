import { useEffect, useState } from 'react';
import { fetchScenes } from '../api';
import type { SceneCard } from '../../../shared/types';

function title(slug: string): string {
  return slug.replace(/-/g, ' ');
}

export default function Home({ onOpen }: { onOpen: (slug: string) => void }) {
  const [scenes, setScenes] = useState<SceneCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchScenes()
      .then(setScenes)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <main className="page">
      <header className="hero">
        <h1>Narration Practice</h1>
        <p>Pick a picture, describe it aloud in 2–3 sentences, and get feedback on your grammar and vocabulary.</p>
      </header>

      {error && <p className="error">{error}</p>}
      {!scenes && !error && <p className="muted">Loading pictures…</p>}

      {scenes && (
        <div className="grid">
          {scenes.map((scene) => (
            <button key={scene.slug} className="card" onClick={() => onOpen(scene.slug)}>
              <div className="thumb">
                <img src={scene.imageRef} alt={title(scene.slug)} loading="lazy" />
                {scene.placeholder && <span className="badge">placeholder</span>}
              </div>
              <span className="card-title">{title(scene.slug)}</span>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

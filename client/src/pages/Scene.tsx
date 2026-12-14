import { useEffect, useState } from 'react';
import { fetchScene, submitAttempt } from '../api';
import type { AttemptResponse, SceneDetail } from '../../../shared/types';
import Recorder from '../components/Recorder';
import Feedback from '../components/Feedback';
import WordReel from '../components/WordReel';

export default function Scene({ slug, onBack }: { slug: string; onBack: () => void }) {
  const [detail, setDetail] = useState<SceneDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<AttemptResponse | null>(null);

  useEffect(() => {
    setDetail(null);
    setAttempt(null);
    setError(null);
    fetchScene(slug)
      .then(setDetail)
      .catch((e) => setError(e.message));
  }, [slug]);

  async function handleSubmit(audio: Blob) {
    const result = await submitAttempt(slug, audio);
    setAttempt(result);
  }

  return (
    <main className="page">
      <button className="back" onClick={onBack}>
        ← All pictures
      </button>

      {error && <p className="error">{error}</p>}
      {!detail && !error && <p className="muted">Loading…</p>}

      {detail && (
        <>
          <div className="scene-image">
            <img src={detail.scene.imageRef} alt={detail.scene.slug.replace(/-/g, ' ')} />
          </div>
          <p className="prompt">{detail.scene.prompt}</p>

          <Recorder onSubmit={handleSubmit} />

          {attempt && (
            <div className="result">
              <div className="block">
                <h3>What we heard</h3>
                <p className="transcript">{attempt.transcript}</p>
              </div>
              <Feedback feedback={attempt.feedback} />
              {detail.narration && (
                <WordReel words={detail.narration.words} audioUrl={detail.narration.audioUrl} />
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}

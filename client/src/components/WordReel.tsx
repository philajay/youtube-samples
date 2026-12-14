import { useEffect, useRef, useState } from 'react';
import type { Word } from '../../../shared/types';

export default function WordReel({ words, audioUrl }: { words: Word[]; audioUrl: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [idx, setIdx] = useState(-1);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    let raf = 0;

    const tick = () => {
      const t = audio.currentTime;
      let i = -1;
      for (let k = 0; k < words.length; k++) {
        if (t >= words[k].start) i = k;
        else break;
      }
      setIdx(i);
      if (!audio.paused && !audio.ended) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => cancelAnimationFrame(raf);
    const onEnded = () => {
      cancelAnimationFrame(raf);
      setIdx(-1);
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    return () => {
      cancelAnimationFrame(raf);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, [words]);

  return (
    <section className="wordreel">
      <h3>Listen to a model answer</h3>
      <audio ref={audioRef} controls src={audioUrl} />
      <p className="reel">
        {words.map((w, i) => (
          <span key={i} className={i === idx ? 'active' : ''}>
            {w.w}{' '}
          </span>
        ))}
      </p>
    </section>
  );
}

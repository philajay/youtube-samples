import type { Feedback as FB } from '../../../shared/types';

function Score({ label, value }: { label: string; value: number }) {
  return (
    <div className="score">
      <span className="score-label">{label}</span>
      <span className="score-num">
        {value}
        <small>/5</small>
      </span>
    </div>
  );
}

export default function Feedback({ feedback }: { feedback: FB }) {
  return (
    <section className="feedback">
      <div className="scores">
        <Score label="Grammar" value={feedback.grammar.score} />
        <Score label="Vocabulary" value={feedback.vocabulary.score} />
        <div className="score">
          <span className="score-label">Sentences</span>
          <span className="score-num">{feedback.sentenceCount}</span>
        </div>
      </div>

      {feedback.notes.length > 0 && (
        <ul className="notes">
          {feedback.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}

      {feedback.alignment.length > 0 && (
        <div className="block">
          <h3>Structure check</h3>
          <ul className="align">
            {feedback.alignment.map((a, i) => (
              <li key={i}>
                <span className={a.structureOk ? 'ok' : 'miss'}>{a.structureOk ? '✓' : '✗'}</span>{' '}
                <em>{a.structure}</em> — “{a.learner}”
              </li>
            ))}
          </ul>
        </div>
      )}

      {feedback.grammar.errors.length > 0 && (
        <div className="block">
          <h3>Grammar fixes</h3>
          <ul>
            {feedback.grammar.errors.map((e, i) => (
              <li key={i}>
                <code>{e.span}</code> → <strong>{e.fix}</strong>{' '}
                <span className="muted">({e.type})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {feedback.vocabulary.suggestions.length > 0 && (
        <div className="block">
          <h3>Vocabulary</h3>
          <ul>
            {feedback.vocabulary.suggestions.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="encouragement">{feedback.encouragement}</p>
    </section>
  );
}

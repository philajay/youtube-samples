import { useRef, useState } from 'react';

export default function Recorder({
  disabled,
  onSubmit,
}: {
  disabled?: boolean;
  onSubmit: (audio: Blob) => Promise<void>;
}) {
  const [recording, setRecording] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  async function start() {
    setError(null);
    setBlob(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        setBlob(new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' }));
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      recRef.current = mr;
      setRecording(true);
    } catch (e: any) {
      setError(`Microphone access failed: ${e?.message || e}`);
    }
  }

  function stop() {
    recRef.current?.stop();
    setRecording(false);
  }

  async function submit() {
    if (!blob) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(blob);
    } catch (e: any) {
      setError(e?.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="recorder">
      <div className="rec-controls">
        {!recording ? (
          <button onClick={start} disabled={busy || disabled}>
            {blob ? 'Record again' : 'Start recording'}
          </button>
        ) : (
          <button onClick={stop} className="danger">
            Stop
          </button>
        )}
        {blob && !recording && (
          <button onClick={submit} disabled={busy || disabled}>
            {busy ? 'Scoring…' : 'Submit for feedback'}
          </button>
        )}
        {recording && <span className="rec-dot">● recording…</span>}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

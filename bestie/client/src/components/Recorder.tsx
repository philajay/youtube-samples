import { useRef, useState } from 'react';

export default function Recorder({
  disabled,
  onAudio,
}: {
  disabled?: boolean;
  onAudio: (blob: Blob) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  async function start() {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (blob.size > 0) onAudio(blob);
      };
      mr.start();
      recRef.current = mr;
      setRecording(true);
    } catch (e: any) {
      setErr('Microphone access failed: ' + (e?.message || e));
    }
  }

  function stop() {
    recRef.current?.stop();
    setRecording(false);
  }

  return (
    <div className="recorder">
      {!recording ? (
        <button className="btn talk" onClick={start} disabled={disabled}>
          Talk
        </button>
      ) : (
        <button className="btn stop" onClick={stop}>
          Stop &amp; send
        </button>
      )}
      {err && <p className="error small">{err}</p>}
    </div>
  );
}

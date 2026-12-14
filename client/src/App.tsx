import { useState } from 'react';
import Home from './pages/Home';
import Scene from './pages/Scene';

export default function App() {
  const [slug, setSlug] = useState<string | null>(null);
  return slug ? (
    <Scene slug={slug} onBack={() => setSlug(null)} />
  ) : (
    <Home onOpen={(s) => setSlug(s)} />
  );
}

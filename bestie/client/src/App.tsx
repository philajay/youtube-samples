import { useEffect, useState } from 'react';
import { fetchPersonas } from './api';
import type { PersonaCard } from '../../shared/types';
import Home from './pages/Home';
import Chat from './pages/Chat';

export default function App() {
  const [personas, setPersonas] = useState<PersonaCard[] | null>(null);
  const [selected, setSelected] = useState<PersonaCard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchPersonas()
      .then(setPersonas)
      .catch((e) => setError(e.message));
  }, []);

  if (selected) {
    return <Chat persona={selected} onBack={() => setSelected(null)} />;
  }

  return <Home personas={personas} error={error} onSelect={setSelected} />;
}

import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import Town from './Town.jsx';
import './embed.css';

function Preview() {
  const [variant, setVariant] = useState(
    new URLSearchParams(location.search).get('view') === 'town' ? 'town' : 'city',
  );
  const [revision, setRevision] = useState(0);
  return <Town
    key={`${variant}-${revision}`}
    variant={variant}
    onViewChange={setVariant}
    onReset={() => setRevision((n) => n + 1)}
  />;
}

createRoot(document.getElementById('town-root')).render(<Preview />);

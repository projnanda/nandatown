import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import Town from './Town.jsx';
import { useDesktopPreview } from './use-desktop-preview';
import './embed.css';

function Preview() {
  const desktop = useDesktopPreview();
  const [variant, setVariant] = useState(
    new URLSearchParams(location.search).get('view') === 'town' ? 'town' : 'city',
  );
  const [revision, setRevision] = useState(0);
  if (!desktop) {
    return <section className="desktop-required">
      <h1>The next generation of Nanda Town</h1>
      <p>An upcoming conceptual visual mockup, not a working version.</p>
      <p className="town-preview-mobile-notice"><strong>Please view this conceptual preview on a desktop.</strong></p>
      <p className="town-preview-desktop-fallback">Loading the conceptual preview...</p>
    </section>;
  }
  return <Town
    key={`${variant}-${revision}`}
    variant={variant}
    onViewChange={setVariant}
    onReset={() => setRevision((n) => n + 1)}
  />;
}

createRoot(document.getElementById('town-root')).render(<Preview />);

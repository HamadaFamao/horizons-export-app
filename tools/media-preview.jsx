import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import MediaViewer from '@/components/MediaViewer';
import '@/index.css';
const items = [
  { url: '/room-backgrounds/neon.mp4', type: 'video', title: 'Local video one' },
  { url: '/room-backgrounds/luxury.mp4', type: 'video', title: 'Local video two' },
  { url: '/branding/logo-primary.png', type: 'photo', title: 'Famo logo' },
  { url: '/deliberately-missing-media.mp4', type: 'video', title: 'Missing media fixture' },
];
function Preview() {
  const [index, setIndex] = useState(null);
  return <main className="p-6"><h1>Local media verification · no backend requests</h1>
    <button className="p-4 border rounded-xl" onClick={() => setIndex(0)}>Open gallery</button>
    <MediaViewer items={items} index={index} onIndexChange={setIndex} onClose={() => setIndex(null)} />
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview />);

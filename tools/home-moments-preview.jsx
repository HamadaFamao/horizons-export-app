import React from 'react';
import ExploreFamoShowcase from '@/components/home/ExploreFamoShowcase';
import { createRoot } from 'react-dom/client';
import HomeMomentPlaceholder from '@/components/home/HomeMomentPlaceholder';
import '@/index.css';
import '@/pages/home-experience.css';
createRoot(document.getElementById('root')).render(<main style={{maxWidth:720,margin:'24px auto',padding:16}}>
  <h1>Future moments · local presentation review</h1><p>No live activity. No backend requests.</p>
  <ExploreFamoShowcase />
  <ExploreFamoShowcase arabic />
  {['breaking','events','trending','championship','games'].map(kind=><HomeMomentPlaceholder key={kind} kind={kind}/>)}
</main>);

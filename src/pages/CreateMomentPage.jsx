import React from 'react';
import {Link} from 'react-router-dom';
import {Helmet} from 'react-helmet';
import AccountStudioDraft from '@/components/studio/AccountStudioDraft';
import {studioReleasePolicy} from '@/lib/audioStudio/releasePolicy.mjs';
import './create-moment.css';

export default function CreateMomentPage(){
 const release=studioReleasePolicy(import.meta.env);
 return <main className="create-moment-page">
  <Helmet><title>Create a moment — Famo</title></Helmet>
  <header className="moment-page-header"><Link to="/profile">← Back to profile</Link><Link to="/" aria-label="Famo home"><img src="/branding/famo-mark-approved-transparent.png" alt=""/><strong>FAMO</strong></Link></header>
  {release.visible?<AccountStudioDraft publishEnabled={release.publish}/>:<p>This tool is not available yet.</p>}
 </main>;
}

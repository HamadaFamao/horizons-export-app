import React, { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getPrivacy, savePrivacy, privacyApiEnabled } from '@/lib/socialIdentity';
import { PRIVACY_SECTIONS, AUDIENCES, DISCLOSURES, COUNT_SECTIONS, defaultPrivacy, normalizePrivacy } from '@/lib/socialIdentityModel';
import './social-identity.css';

export default function ProfilePrivacySettings() {
  const { user } = useAuth();
  const [settings, setSettings] = useState(defaultPrivacy);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(''); setNotice(''); setSettings(defaultPrivacy());
    (async () => {
      try {
        if (!user?.id) return;
        const stored = privacyApiEnabled ? await getPrivacy() : JSON.parse(localStorage.getItem(`famo:privacy-draft:${user.id}`) || 'null');
        if (!cancelled) setSettings(normalizePrivacy(stored));
      } catch (error) { if (!cancelled) setError(error.message); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [user?.id, retry]);
  const save = async () => {
    if (!user?.id || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      if (privacyApiEnabled) { setSettings(normalizePrivacy(await savePrivacy(settings))); setNotice('Privacy settings saved.'); }
      else { localStorage.setItem(`famo:privacy-draft:${user.id}`, JSON.stringify(settings)); setNotice('Draft saved on this device only. These choices are not active privacy protection.'); }
    } catch (error) { setError(error.message); }
    finally { setSaving(false); }
  };
  return <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6" aria-labelledby="profile-privacy-title">
    <h2 id="profile-privacy-title" className="font-bold text-xl">Profile privacy</h2>
    <p className="text-sm text-slate-500 mt-2">Choose who can see each section. Shared friends means people with an accepted friend in common, not mutual followers.</p>
    {!privacyApiEnabled && <p role="status" className="rounded-xl bg-amber-50 text-amber-900 p-3 my-4 text-sm">Preview · protection is awaiting activation. You can save a draft on this device; it does not hide information from other people.</p>}
    {loading && <p role="status" className="text-sm text-slate-500 my-4">Loading privacy settings…</p>}
    <fieldset aria-busy={loading || saving} disabled={loading || saving || !user?.id || (privacyApiEnabled && !!error)} className="divide-y divide-slate-100 disabled:opacity-60">
      <legend className="sr-only">Section visibility</legend>
      {PRIVACY_SECTIONS.map(([key, label]) => <div key={key} className="py-4 grid gap-2 sm:grid-cols-[1fr_180px_180px] items-center">
        <span className="font-medium text-sm">{label}</span>
        <label className="grid gap-1 min-w-0"><span className="text-xs text-slate-500">Who can see it</span><select aria-label={`${label} audience`} value={settings[key].audience} className="border rounded-xl p-3 text-sm min-w-0" onChange={event => { setNotice(''); setSettings(previous => ({...previous,[key]:{...previous[key],audience:event.target.value}})); }}>{AUDIENCES.map(([value,text]) => <option key={value} value={value}>{text}</option>)}</select></label>
        <label className="grid gap-1 min-w-0"><span className="text-xs text-slate-500">What is shown</span><select aria-label={`${label} display`} value={settings[key].display} className="border rounded-xl p-3 text-sm min-w-0" onChange={event => { setNotice(''); setSettings(previous => ({...previous,[key]:{...previous[key],display:event.target.value}})); }}>{DISCLOSURES.filter(([value]) => value !== 'count' || COUNT_SECTIONS.has(key)).map(([value,text]) => <option key={value} value={value}>{text}</option>)}</select></label>
      </div>)}
    </fieldset>
    {error && <p role="alert" className="text-red-700 text-sm my-3">{error} <button className="underline" onClick={() => setRetry(value => value + 1)}>Reload settings</button></p>}
    {notice && <p role="status" className="text-sm my-3 text-slate-700">{notice}</p>}
    <button className="social-action mt-3" disabled={loading || saving || !user?.id || (privacyApiEnabled && !!error)} onClick={save}>{saving ? 'Saving…' : privacyApiEnabled ? 'Save profile privacy' : 'Save draft on this device'}</button>
  </section>;
}

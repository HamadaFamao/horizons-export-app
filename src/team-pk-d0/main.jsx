import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, CameraOff, Check, ChevronDown, Crown, Gift, Heart, HelpCircle, MessageCircle, Radio, ShieldAlert, Sparkles, Users, X } from 'lucide-react';
import './team-pk-arena-d0.css';

const people = [
  { id: 'joe', name: 'Joe', slot: 'A1', team: 'A', contribution: 12400, avatar: 'J', tone: 'amber' },
  { id: 'hamada', name: 'Hamada', slot: 'A2', team: 'A', contribution: 8100, avatar: 'H', tone: 'rose' },
  { id: 'lala', name: 'Lala', slot: 'B1', team: 'B', contribution: 10900, avatar: 'L', tone: 'violet' },
  { id: 'hayah', name: 'Hayah', slot: 'B2', team: 'B', contribution: 6300, avatar: 'H', tone: 'teal' },
];
const gifts = [
  { name: 'Rose', icon: '🌹', points: 100 },
  { name: 'Heart', icon: '💝', points: 500 },
  { name: 'Star', icon: '⭐', points: 1200 },
  { name: 'Crown', icon: '👑', points: 5000 },
];
const states = [
  { id: 'live', label: 'All cameras on' },
  { id: 'camera-off', label: 'A1 camera off' },
  { id: 'reconnecting', label: 'B2 reconnecting' },
  { id: 'countdown', label: '3 · 2 · 1 preview' },
  { id: 'final10', label: 'Final 10' },
  { id: 'zero', label: 'Timer expired' },
];

function Avatar({ person, small = false }) {
  return <span className={`d0-avatar d0-avatar-${person.tone}${small ? ' is-small' : ''}`} aria-hidden="true">{person.avatar}</span>;
}

function MockHost({ person, state }) {
  const cameraOff = (state === 'camera-off' && person.id === 'joe') || (state === 'reconnecting' && person.id === 'hayah');
  const reconnecting = state === 'reconnecting' && person.id === 'hayah';
  return (
    <article className={`d0-host d0-host-${person.team.toLowerCase()}${cameraOff ? ' is-off' : ''}`} aria-label={`${person.slot} ${person.name}${reconnecting ? ', reconnecting' : cameraOff ? ', camera off' : ', presentation preview'}`}>
      <div className={`d0-mock-scene scene-${person.id}`}>
        <div className="d0-scene-glow" />
        {!cameraOff ? <div className={`d0-mock-portrait portrait-${person.id}`}><span className="d0-portrait-head" /><span className="d0-portrait-body" /></div> : <div className="d0-off-content"><Avatar person={person} /><span>{reconnecting ? 'Reconnecting…' : 'Camera off'}</span></div>}
        <span className="d0-mock-label">MOCK MEDIA</span>
        {reconnecting && <span className="d0-reconnect-pill"><span /> Reconnecting</span>}
      </div>
      <div className="d0-host-meta">
        <span className="d0-host-identity"><Avatar person={person} small /><span><b>{person.name}</b><small>{person.slot}</small></span></span>
        <span className="d0-contribution"><small>received</small><b>{(person.contribution / 1000).toFixed(1)}k</b></span>
      </div>
    </article>
  );
}

function ArenaFixture() {
  const [fixture, setFixture] = useState('live');
  const [score, setScore] = useState('a-leads');
  const [supporters, setSupporters] = useState('small');
  const [giftEvent, setGiftEvent] = useState('none');
  const [recipient, setRecipient] = useState(null);
  const [giftSheet, setGiftSheet] = useState(false);
  const [result, setResult] = useState('none');
  const [controlsOpen, setControlsOpen] = useState(true);
  const [notice, setNotice] = useState('');
  const [countdownValue, setCountdownValue] = useState(null);
  const [leadCue, setLeadCue] = useState('');

  useEffect(() => {
    if (fixture !== 'countdown') {
      setCountdownValue(null);
      return undefined;
    }
    let value = 3;
    setCountdownValue(value);
    const interval = window.setInterval(() => {
      value -= 1;
      setCountdownValue(value > 0 ? value : 'GO');
      if (value <= 0) {
        window.clearInterval(interval);
        window.setTimeout(() => setCountdownValue(null), 700);
      }
    }, 850);
    return () => window.clearInterval(interval);
  }, [fixture]);

  useEffect(() => {
    const cue = score === 'tie' ? 'Scores level' : score === 'close' ? 'One point between teams' : score === 'b-leads' ? 'Team B takes the lead' : 'Team A takes the lead';
    setLeadCue(cue);
    const timeout = window.setTimeout(() => setLeadCue(''), 1800);
    return () => window.clearTimeout(timeout);
  }, [score]);

  const scores = useMemo(() => {
    if (score === 'b-leads') return [29400, 32200];
    if (score === 'tie') return [30600, 30600];
    if (score === 'close') return [30600, 30550];
    return [32200, 29400];
  }, [score]);

  const timer = fixture === 'final10' ? '00:08' : fixture === 'zero' ? '00:00' : '02:34';
  const leadLabel = score === 'tie' ? 'All even' : score === 'close' ? 'A narrow lead' : score === 'b-leads' ? 'Team B leads' : 'Team A leads';
  const activeGift = giftEvent === 'cross' ? { from: people[0], to: people[2], gift: gifts[1] } : giftEvent === 'gift' ? { from: people[1], to: people[0], gift: gifts[0] } : null;
  const supporterNames = supporters === 'many' ? ['Mina', 'Sam', 'Nour', 'Rana', 'Ali'] : ['Mina', 'Sam'];
  const resultTitle = result === 'tie' ? 'A shared finish' : result === 'b' ? 'Team B takes it' : 'Team A takes it';

  const chooseFixture = (id) => { setFixture(id); if (id !== 'final10' && id !== 'zero') setResult('none'); };
  const previewGift = () => {
    if (!recipient) { setNotice('Choose a Host before previewing this Gift.'); return; }
    setNotice(`Presentation only · ${gifts[0].name} preview addressed to ${recipient.name}. No Gift was sent.`);
    window.setTimeout(() => setNotice(''), 3200);
  };

  return (
    <main className="d0-page">
      <div className="d0-labbar"><span><Sparkles size={14} /> QA PRESENTATION FIXTURE <b>· MOCK ONLY</b></span><span>No Live, media, Gift, score, balance or PK state is connected.</span></div>
      <div className="d0-shell">
        <header className="d0-topbar">
          <button className="d0-icon-button" aria-label="Exit presentation fixture" onClick={() => { window.location.href = '/'; }}><ArrowLeft size={19} /></button>
          <div className="d0-title"><span>FAMO <i>·</i> TEAM ARENA</span><small>2 vs 2 <b>Presentation concept</b></small></div>
          <button className="d0-icon-button" aria-label="Fixture information" onClick={() => setNotice('All participants, scores and media are local presentation fixtures only.')}><HelpCircle size={18} /></button>
        </header>

        <section className={`d0-scoreboard${fixture === 'final10' ? ' is-final10' : ''}`} aria-label="Mock Team PK score">
          <div className="d0-team-score team-a-score"><span className="d0-score-side">TEAM A <b>LEADS</b></span><strong>{scores[0].toLocaleString()}</strong><small>Joe + Hamada</small></div>
          <div className="d0-clock"><span>{fixture === 'final10' ? <><Sparkles size={12} /> FINAL 10</> : 'BATTLE'}</span><strong>{timer}</strong><small>{fixture === 'zero' ? 'Time complete' : '5 min round'}</small></div>
          <div className="d0-team-score team-b-score"><span className="d0-score-side">TEAM B <b>{score === 'b-leads' ? 'LEADS' : 'VS'}</b></span><strong>{scores[1].toLocaleString()}</strong><small>Lala + Hayah</small></div>
          <div className="d0-lead-note" aria-live="polite">{leadLabel}</div>
          {leadCue && <div className="d0-lead-toast" role="status">{leadCue}</div>}
        </section>

        <section className="d0-arena" aria-label="Four Host mock arena">
          <div className="d0-team-column team-a-column">
            <div className="d0-team-heading"><span className="d0-team-mark">A</span><span><b>TEAM A</b><small>Joe · Hamada</small></span><span className="d0-team-points">{scores[0].toLocaleString()} <small>pts</small></span></div>
            <div className="d0-host-pair"><MockHost person={people[0]} state={fixture} /><MockHost person={people[1]} state={fixture} /></div>
          </div>
          <div className="d0-arena-divider"><span>VS</span></div>
          <div className="d0-team-column team-b-column">
            <div className="d0-team-heading"><span className="d0-team-mark">B</span><span><b>TEAM B</b><small>Lala · Hayah</small></span><span className="d0-team-points">{scores[1].toLocaleString()} <small>pts</small></span></div>
            <div className="d0-host-pair"><MockHost person={people[2]} state={fixture} /><MockHost person={people[3]} state={fixture} /></div>
          </div>
          {activeGift && <div className="d0-gift-activity" role="status"><Avatar person={activeGift.from} small /><b>{activeGift.from.name}</b><span>{activeGift.gift.icon} {activeGift.gift.name}</span><span className="d0-activity-arrow">→</span><Avatar person={activeGift.to} small /><span>{activeGift.to.name}</span><strong>+{activeGift.gift.points} Team {activeGift.to.team}</strong><button aria-label="Dismiss Gift activity" onClick={() => setGiftEvent('none')}><X size={13} /></button></div>}
          {countdownValue !== null && <div className="d0-countdown-overlay" role="status" aria-live="assertive"><span>VISUAL COUNT-IN · NO BATTLE</span><strong key={countdownValue}>{countdownValue}</strong></div>}
        </section>

        <section className="d0-lower-row">
          <button className="d0-supporter-stack" onClick={() => setNotice(`Supporters are a presentation fixture. Top supporter: ${supporterNames[0]} → ${activeGift?.to.name || people[0].name} · 8,240 coins.`)} aria-label={`Open ${supporterNames.length} mock supporters`}>
            <span className="d0-overlap-avatars">{supporterNames.slice(0, 3).map((name, i) => <i key={name} className={`d0-supporter-avatar s${i}`}>{name[0]}</i>)}</span>
            <span className="d0-supporter-copy"><b><Crown size={12} /> {supporterNames[0]}</b><small>Top supporter → {activeGift?.to.name || people[0].name} · {supporters === 'many' ? '+18' : '2 supporters'}</small></span>
          </button>
          <div className="d0-live-status"><span className="d0-live-dot" /> ARENA CONCEPT <small>MOCK 00:42</small></div>
        </section>

        <footer className="d0-bottom-bar">
          <div className="d0-chat-preview"><span className="d0-chat-avatar">M</span><span><b>Mina</b> Team A! ✨</span><span className="d0-chat-avatar second">S</span><span><b>Sam</b> close one</span></div>
          <div className="d0-composer"><button aria-label="Open mock chat reactions" onClick={() => setNotice('Chat is a visual placeholder in this prototype.')}><MessageCircle size={17} /></button><span>Say something kind…</span><button className="d0-small-heart" aria-label="Mock reaction" onClick={() => setNotice('Reaction is preview only.')}><Heart size={17} /></button><button className="d0-gift-entry" onClick={() => setGiftSheet(true)}><Gift size={17} /> Gift</button></div>
        </footer>

        {notice && <div className="d0-notice" role="status"><ShieldAlert size={16} />{notice}<button aria-label="Close notice" onClick={() => setNotice('')}><X size={14} /></button></div>}

        {giftSheet && <div className="d0-sheet-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setGiftSheet(false); }}>
          <section className="d0-gift-sheet" role="dialog" aria-modal="true" aria-labelledby="d0-gift-title">
            <header><div><span className="d0-sheet-kicker">PRESENTATION ONLY</span><h2 id="d0-gift-title">Choose a Host</h2></div><button className="d0-icon-button" aria-label="Close Gifts" onClick={() => setGiftSheet(false)}><X size={18} /></button></header>
            <p className="d0-sheet-copy">Your selection is explicit. Cross-team recipients are allowed in this concept.</p>
            {['A', 'B'].map((team) => <div className={`d0-recipient-group group-${team.toLowerCase()}`} key={team}><h3>TEAM {team}</h3><div>{people.filter((person) => person.team === team).map((person) => <button className={`d0-recipient${recipient?.id === person.id ? ' is-selected' : ''}`} key={person.id} aria-pressed={recipient?.id === person.id} onClick={() => { setRecipient(person); setNotice(''); }}><Avatar person={person} small /><span><b>{person.name}</b><small>{person.slot}</small></span>{recipient?.id === person.id && <Check size={16} />}</button>)}</div></div>)}
            <div className="d0-selected-recipient">{recipient ? <><Avatar person={recipient} small /><span>Send preview to <b>{recipient.name}</b></span><em>TEAM {recipient.team}</em></> : <span>Select a recipient to continue</span>}</div>
            <div className="d0-gift-catalog">{gifts.map((item) => <button key={item.name} aria-label={`${item.name}, ${item.points} points, visual only`} onClick={() => setNotice(recipient ? `${item.icon} ${item.name} preview selected for ${recipient.name}. No Gift was sent.` : 'Choose a Host first. No Gift was sent.')}><span>{item.icon}</span><b>{item.name}</b><small>Preview</small></button>)}</div>
            <button className="d0-preview-gift" onClick={previewGift} disabled={!recipient}><Sparkles size={15} /> Preview Gift activity <span>No send</span></button>
          </section>
        </div>}

        {result !== 'none' && <div className="d0-result-backdrop"><section className="d0-result" role="dialog" aria-modal="true" aria-label="Mock match result">
          <button className="d0-result-dismiss" onClick={() => setResult('none')} aria-label="Dismiss result"><X size={18} /></button>
          <span className="d0-result-eyebrow"><Crown size={14} /> PRESENTATION CONCEPT</span><h2>{resultTitle}</h2><p>Five minutes · friendly competition</p>
          <div className="d0-result-teams"><article className={result === 'a' ? 'is-winner' : ''}><strong>TEAM A <b>{scores[0].toLocaleString()}</b></strong>{people.filter((person) => person.team === 'A').map((person) => <span key={person.id}><Avatar person={person} small />{person.name}<small>{person.contribution.toLocaleString()}</small></span>)}</article><i>VS</i><article className={result === 'b' ? 'is-winner' : ''}><strong>TEAM B <b>{scores[1].toLocaleString()}</b></strong>{people.filter((person) => person.team === 'B').map((person) => <span key={person.id}><Avatar person={person} small />{person.name}<small>{person.contribution.toLocaleString()}</small></span>)}</article></div>
          <div className="d0-top-supporter"><Crown size={14} /> TOP SUPPORTER <b>Mina · 8,240</b></div><button className="d0-future-rematch" disabled><Users size={15} /> Rematch <small>Future concept</small></button><button className="d0-return" onClick={() => setResult('none')}>Return to Arena preview</button>
        </section></div>}
      </div>

      <section className="d0-fixture-panel" aria-label="Presentation fixture controls">
        <button className="d0-fixture-toggle" aria-expanded={controlsOpen} onClick={() => setControlsOpen(!controlsOpen)}><span><Sparkles size={15} /> Fixture controls <small>Local display states only</small></span><ChevronDown size={17} className={controlsOpen ? 'is-open' : ''} /></button>
        {controlsOpen && <div className="d0-fixture-controls">
          <div className="d0-control-group"><label>MEDIA STATE</label><div className="d0-chip-row">{states.map((item) => <button className={fixture === item.id ? 'is-active' : ''} key={item.id} onClick={() => chooseFixture(item.id)}>{item.id === 'camera-off' ? <CameraOff size={13} /> : item.id === 'reconnecting' ? <Radio size={13} /> : null}{item.label}</button>)}</div></div>
          <div className="d0-control-group"><label>SCORE TREATMENT</label><div className="d0-chip-row">{[['a-leads', 'Team A leads'], ['b-leads', 'Team B leads'], ['tie', 'Tie'], ['close', 'Close']].map(([id, label]) => <button className={score === id ? 'is-active' : ''} key={id} onClick={() => setScore(id)}>{label}</button>)}</div></div>
          <div className="d0-control-group"><label>ACTIVITY + SUPPORTERS</label><div className="d0-chip-row">{[['none', 'No Gift activity'], ['gift', 'Gift activity'], ['cross', 'Cross-side Gift'], ['small', 'Few supporters'], ['many', 'Many supporters']].map(([id, label]) => <button className={(id === giftEvent || id === supporters) ? 'is-active' : ''} key={id} onClick={() => id === 'small' || id === 'many' ? setSupporters(id) : setGiftEvent(id)}>{label}</button>)}</div></div>
          <div className="d0-control-group"><label>RESULT CONCEPT</label><div className="d0-chip-row">{[['none', 'Arena'], ['a', 'Team A wins'], ['b', 'Team B wins'], ['tie', 'Tie result']].map(([id, label]) => <button className={result === id ? 'is-active' : ''} key={`result-${id}`} onClick={() => { setResult(id); if (id === 'a') setScore('a-leads'); if (id === 'b') setScore('b-leads'); if (id === 'tie') setScore('tie'); }}>{label}</button>)}</div></div>
          <p className="d0-fixture-warning"><ShieldAlert size={13} /> Mock imagery and scores only. Controls do not contact Famo, LiveKit, Gifts or PK services.</p>
        </div>}
      </section>
      <span className="d0-build-label">D0 · FOUR-HOST ARENA CONCEPT · FOUR-HOST STAGE 2 UNVERIFIED</span>
    </main>
  );
}

if (import.meta.env.DEV) {
  createRoot(document.getElementById('team-pk-arena-d0-root')).render(<ArenaFixture />);
} else {
  createRoot(document.getElementById('team-pk-arena-d0-root')).render(<main className="d0-unavailable">QA presentation fixtures are available only in local development.</main>);
}

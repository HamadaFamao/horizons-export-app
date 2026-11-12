import React, { useId } from 'react';
import './famo-empty-state.css';

export default function FamoEmptyState({ title, children, compact = false, action }) {
  const gradient = useId();
  return <div className={`famo-empty ${compact ? 'famo-empty--compact' : ''}`}>
    <svg viewBox="0 0 180 120" aria-hidden="true" focusable="false">
      <defs><linearGradient id={gradient} x2="1" y2="1"><stop stopColor="#8b7bea"/><stop offset="1" stopColor="#eca4c7"/></linearGradient></defs>
      <ellipse cx="90" cy="105" rx="55" ry="8" fill="#eeebfa"/>
      <rect x="28" y="22" width="83" height="65" rx="20" fill={`url(#${gradient})`} transform="rotate(-8 70 54)"/>
      <path d="m50 80-4 18 25-13" fill="#9b81e5"/>
      <rect x="79" y="42" width="71" height="53" rx="18" fill="#fff" stroke="#dcd6f5" strokeWidth="2"/>
      <path d="M107 59c-8-7-17 4-9 11l15 12 15-12c8-7-1-18-9-11l-6 5Z" fill={`url(#${gradient})`}/>
      <path d="M148 15v12m-6-6h12M24 68v8m-4-4h8" stroke="#ad99db" strokeWidth="3" strokeLinecap="round"/>
      <circle cx="63" cy="48" r="4" fill="white"/><circle cx="82" cy="46" r="4" fill="white"/>
    </svg>
    <h3>{title}</h3><p>{children}</p>{action}
  </div>;
}

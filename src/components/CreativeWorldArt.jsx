import React, { useEffect, useId, useRef } from 'react';
import './creative-world-life.css';

// Original lightweight vector scenes. Each world has its own illustrated subject.
export default function CreativeWorldArt({ world }) {
  const uid = useId().replace(/:/g, '');
  const art = useRef(null);
  useEffect(() => {
    const node = art.current;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let observer;
    const stop = () => { observer?.disconnect(); node.removeAttribute('data-alive'); };
    const watch = () => {
      stop();
      if (preference.matches || document.hidden || !window.IntersectionObserver) return;
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .5)) {
          node.setAttribute('data-alive', 'true');
          observer.disconnect();
        }
      }, {threshold:.5});
      observer.observe(node);
    };
    // A single living moment per mount; changing visibility cancels it, never replays it.
    const cancel = () => { if (document.hidden || preference.matches) stop(); };
    watch();
    preference.addEventListener('change', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => { stop(); preference.removeEventListener('change', cancel); document.removeEventListener('visibilitychange', cancel); };
  }, [world.id]);
  const moments = {
    story:<><path className="world-page" d="M160 139Q208 109 255 139L246 185Q200 164 160 187Z" fill="#fffaf0" stroke="#ded0eb" strokeWidth="1"/><path className="world-glint" d="M215 85L218 94L227 97L218 100L215 109L212 100L203 97L212 94Z" fill="#fff9d4"/></>,
    podcast:<g className="world-sound" fill="none" stroke="#fff6e8" strokeWidth="3" strokeLinecap="round"><path d="M119 87Q106 105 119 124M201 87Q214 105 201 124"/><path d="M108 80Q87 106 108 133M212 80Q233 106 212 133"/></g>,
    gaming:<g className="world-glint" fill="#fff7cf"><circle cx="216" cy="118" r="7"/><circle cx="232" cy="134" r="7"/></g>,
    live:<path className="world-light" d="M131 65L97 166H223L189 65Z" fill="#fff7e3"/>,
    cooking:<path className="world-steam" d="M130 59Q116 43 131 29M160 56Q145 37 161 20M190 59Q204 42 190 27" fill="none" stroke="#fffaf1" strokeWidth="4" strokeLinecap="round"/>,
    music:<g className="world-note" fill="#fff8e7"><path d="M244 96V71L261 67V91" fill="none" stroke="#fff8e7" strokeWidth="3"/><ellipse cx="240" cy="97" rx="5" ry="4"/><ellipse cx="257" cy="92" rx="5" ry="4"/></g>,
    travel:<><path className="world-cloud" d="M145 58Q136 44 151 43Q155 27 169 38Q185 33 187 46Q202 46 195 58Z" fill="#fffdf2"/><path className="world-bird" d="M164 77Q169 70 176 77Q182 70 188 77" fill="none" stroke={world.color} strokeWidth="2" strokeLinecap="round"/></>,
    daily:<g className="world-light" fill="#fff2bd"><rect x="120" y="94" width="25" height="24" rx="4"/><rect x="177" y="94" width="25" height="24" rx="4"/></g>,
    funny:<g className="world-note" fill="#fff9db"><path d="M225 78L228 86L236 89L228 92L225 100L222 92L214 89L222 86Z"/><circle cx="79" cy="78" r="3"/></g>,
    competitions:<path className="world-shine" d="M125 61L142 61L177 131L165 138Z" fill="#fffdf0"/>,
  };
  const scenes = {
    story: <><path d="M65 139Q111 109 160 138Q208 109 255 139L246 185Q200 164 160 187Q116 164 74 185Z" fill="#fffaf0"/><path d="M160 139V184M76 150Q117 129 146 149M176 149Q209 132 243 150" fill="none" stroke={world.color} strokeWidth="3"/><path d="M123 121L123 67L145 67L145 51L163 34L181 51L181 67L199 67V121Z" fill={world.color}/><path d="M116 68L134 43L152 68M173 68L191 43L209 68" fill="#b08bd1"/><path d="M151 122V98Q161 85 171 98V122" fill="#ffedac"/><circle cx="236" cy="55" r="18" fill="#fff4bb"/></>,
    podcast: <><path d="M89 120V95Q89 34 160 34Q231 34 231 95V120" fill="none" stroke={world.color} strokeWidth="13"/><rect x="77" y="89" width="29" height="57" rx="14" fill="#fff4e6"/><rect x="214" y="89" width="29" height="57" rx="14" fill="#fff4e6"/><rect x="140" y="68" width="40" height="73" rx="20" fill={world.color}/><path d="M128 114V123Q128 153 160 153Q192 153 192 123V114M160 154V179M139 180H181" fill="none" stroke={world.color} strokeWidth="6" strokeLinecap="round"/><path d="M152 82H168M152 93H168M152 104H168" stroke="#f8d8ac" strokeWidth="3"/></>,
    gaming: <><path d="M114 91Q82 86 75 124L66 158Q65 181 86 180L115 157H205L234 180Q255 181 254 158L245 124Q238 86 206 91Z" fill={world.color}/><path d="M105 112V140M91 126H119" stroke="#f7edfd" strokeWidth="8" strokeLinecap="round"/><circle cx="216" cy="118" r="7" fill="#eab8e8"/><circle cx="232" cy="134" r="7" fill="#b7e1d6"/><path d="M147 58L160 34L173 58L160 80Z" fill="#fff0b8"/><path d="M79 64H97M88 55V73M225 52H239M232 45V59" stroke="#fff" strokeWidth="4" strokeLinecap="round"/></>,
    live: <><ellipse cx="160" cy="181" rx="95" ry="13" fill={world.color} opacity=".25"/><path d="M116 47L70 171H250L204 47Z" fill="#fff3ce" opacity=".65"/><rect x="131" y="47" width="58" height="37" rx="12" fill={world.color}/><circle cx="160" cy="65" r="9" fill="#ffe8bd"/><rect x="151" y="104" width="18" height="38" rx="9" fill={world.color}/><path d="M139 128Q139 151 160 151Q181 151 181 128M160 151V175M143 177H177" fill="none" stroke={world.color} strokeWidth="5" strokeLinecap="round"/><path d="M86 70Q68 89 86 107M234 70Q252 89 234 107" fill="none" stroke={world.color} strokeWidth="4" opacity=".7"/></>,
    cooking: <><path d="M78 119H242L228 168Q224 181 208 181H111Q96 181 92 168Z" fill={world.color}/><path d="M78 133H62Q43 147 81 152M242 133H258Q277 147 239 152" fill="none" stroke={world.color} strokeWidth="7"/><path d="M94 107Q104 68 145 66V58H175V66Q216 68 226 107Z" fill="#fffaf0"/><path d="M95 107H226" stroke={world.color} strokeWidth="4"/><path d="M130 47Q119 35 132 22M160 42Q150 27 163 14M191 48Q202 35 191 23" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round"/><path d="M121 133Q128 141 136 133" fill="none" stroke="#f9d388" strokeWidth="4"/></>,
    music: <><circle cx="143" cy="114" r="69" fill={world.color}/><circle cx="143" cy="114" r="51" fill="none" stroke="#cde8d7" strokeWidth="2" opacity=".5"/><circle cx="143" cy="114" r="34" fill="none" stroke="#cde8d7" strokeWidth="2" opacity=".5"/><circle cx="143" cy="114" r="18" fill="#fff0c0"/><circle cx="143" cy="114" r="4" fill={world.color}/><path d="M211 133V57L250 46V119M211 72L250 61" fill="none" stroke="#fff8e7" strokeWidth="9"/><ellipse cx="201" cy="136" rx="16" ry="11" fill="#fff8e7"/><ellipse cx="240" cy="122" rx="16" ry="11" fill="#fff8e7"/></>,
    travel: <><circle cx="218" cy="52" r="22" fill="#fff0bd"/><path d="M36 181L116 61L190 181Z" fill={world.color}/><path d="M139 181L221 85L285 181Z" fill="#91b7ae"/><path d="M95 94L116 61L141 102L122 92L113 104Z" fill="#fffdf2"/><path d="M136 184Q143 162 169 151Q188 143 177 124" fill="none" stroke="#f9e3b5" strokeWidth="9"/><path d="M51 62L78 56L64 38L74 35L96 52L119 48L125 55L99 64L84 84L75 85L80 67L59 70Z" fill="#fffdf2"/></>,
    daily: <><path d="M102 88L161 40L220 88V178H102Z" fill="#fff7e7"/><path d="M89 92L161 32L233 92" fill="none" stroke={world.color} strokeWidth="10" strokeLinejoin="round"/><rect x="145" y="122" width="32" height="56" rx="16" fill={world.color}/><rect x="120" y="94" width="25" height="24" rx="4" fill="#e6b66f"/><rect x="177" y="94" width="25" height="24" rx="4" fill="#e6b66f"/><path d="M66 179V127M65 154Q31 136 44 116Q73 114 65 154M68 143Q89 111 101 128Q97 150 68 151" fill="#91ae91" stroke="#65836d" strokeWidth="3"/><path d="M244 168Q231 146 244 138Q257 130 263 143Q274 133 282 145Q287 158 263 174Z" fill="#d59487"/></>,
    funny: <><circle cx="157" cy="113" r="70" fill="#ffda6f"/><path d="M119 101Q130 83 141 101M174 101Q185 83 196 101" fill="none" stroke={world.color} strokeWidth="6" strokeLinecap="round"/><path d="M119 124Q158 142 196 124Q190 170 158 170Q127 170 119 124Z" fill={world.color}/><path d="M133 132H183L177 144H139Z" fill="#fffaf0"/><path d="M62 72L53 48M240 87L262 74M234 41L244 22" stroke="#fff" strokeWidth="6" strokeLinecap="round"/><circle cx="66" cy="134" r="11" fill="#e6a99b"/><path d="M217 170L231 158L242 177Z" fill="#95bcb2"/></>,
    competitions: <><path d="M112 54H208L197 112Q185 145 160 145Q134 145 123 112Z" fill="#fff1bf"/><path d="M112 66H86Q80 106 124 113M208 66H234Q240 106 196 113" fill="none" stroke="#fff1bf" strokeWidth="10"/><path d="M160 144V165M132 181H188L181 165H139Z" fill={world.color} stroke={world.color} strokeWidth="7" strokeLinejoin="round"/><path d="M160 69L167 83L183 85L171 96L174 112L160 104L146 112L149 96L137 85L153 83Z" fill={world.color}/><path d="M72 40L79 55M250 36L242 51M49 111L63 109" stroke="#fff" strokeWidth="4" strokeLinecap="round"/></>,
  };
  return <svg ref={art} className="creative-world-art" data-world={world.id} viewBox="0 0 320 210" aria-hidden="true" focusable="false">
    <defs><linearGradient id={uid} x2="0" y2="1"><stop stopColor={world.sky}/><stop offset="1" stopColor={world.wash}/></linearGradient></defs>
    <path d="M41 185V98A119 89 0 0 1 279 98V185Z" fill={`url(#${uid})`}/>
    <circle cx="66" cy="85" r="5" fill="#fff" opacity=".8"/><circle cx="254" cy="127" r="4" fill="#fff" opacity=".75"/>
    <ellipse cx="160" cy="186" rx="112" ry="10" fill={world.color} opacity=".09"/>
    <g className="creative-world-scene">{scenes[world.id]}</g>
    <g className="world-living-details">{moments[world.id]}</g>
  </svg>;
}

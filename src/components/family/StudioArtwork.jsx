import React, { useEffect, useId, useRef } from 'react';
import { observeStudioAtmosphere } from '@/lib/studioAtmosphere';

export default function StudioArtwork() {
  const art = useRef(null);
  const uid = useId().replace(/:/g, '');
  const paint = name => `url(#${uid}-${name})`;
  useEffect(() => observeStudioAtmosphere(art.current), []);

  return (
    <svg ref={art} className="studio-art" viewBox="0 0 720 560" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${uid}-wall`} x1="163" y1="55" x2="587" y2="421" gradientUnits="userSpaceOnUse"><stop stopColor="#F9EEDD"/><stop offset="1" stopColor="#DFC5AA"/></linearGradient>
        <linearGradient id={`${uid}-window`} x1="180" y1="90" x2="233" y2="316" gradientUnits="userSpaceOnUse"><stop stopColor="#ADC2B1"/><stop offset="1" stopColor="#D7D7B1"/></linearGradient>
        <linearGradient id={`${uid}-floor`} x1="299" y1="349" x2="401" y2="511" gradientUnits="userSpaceOnUse"><stop stopColor="#D5BDA0"/><stop offset="1" stopColor="#F6E6CC"/></linearGradient>
        <linearGradient id={`${uid}-table`} x1="207" y1="346" x2="490" y2="404" gradientUnits="userSpaceOnUse"><stop stopColor="#CE9E72"/><stop offset="1" stopColor="#AA7452"/></linearGradient>
        <radialGradient id={`${uid}-light`}><stop stopColor="#FFE6A8" stopOpacity=".85"/><stop offset="1" stopColor="#FFE6A8" stopOpacity="0"/></radialGradient>
        <filter id={`${uid}-shadow`} x="-40%" y="-100%" width="180%" height="300%"><feGaussianBlur stdDeviation="13"/></filter>
      </defs>
      <ellipse cx="363" cy="508" rx="237" ry="20" fill="#856647" opacity=".16" filter={paint('shadow')}/>
      <path d="M91 365V187C91 98 166 48 279 48H401C531 48 605 114 605 221V391L374 506Z" fill={paint('wall')}/>
      <path d="M91 365L374 506L605 391L352 302Z" fill={paint('floor')}/>
      <path d="M119 334V185C119 121 153 82 208 82C260 82 285 124 285 185V367Z" fill="#C9B398"/>
      <path d="M135 334V187C135 133 161 98 207 98C250 98 270 137 270 185V361Z" fill={paint('window')}/>
      <circle cx="236" cy="164" r="27" fill="#FFF0C6"/>
      <path d="M135 258C163 209 197 277 222 247C242 228 258 240 270 258V361L135 334Z" fill="#98A985"/>
      <path d="M135 302C178 253 211 326 270 279V361L135 334Z" fill="#738F75"/>
      <path d="M202 99V348M135 229L270 255" stroke="#EEDFCA" strokeWidth="8"/>
      <path d="M135 334L270 361L427 435L254 397Z" fill="#FFF0CA" opacity=".65"/>
      <path d="M295 84V366" stroke="#D7BFA2" strokeWidth="2" opacity=".6"/>
      <path d="M323 141L445 161V277L323 252Z" fill="#B69872"/>
      <path d="M331 150L437 169V268L331 245Z" fill="#D8C3A0"/>
      <path d="M345 164L384 171L379 215L340 207Z" fill="#FAF0D9"/>
      <path d="M349 196Q360 174 377 199" stroke="#AAAB80" strokeWidth="8"/>
      <circle cx="370" cy="178" r="5" fill="#CB916B"/>
      <path d="M393 178L421 183L420 209L391 203Z" fill="#D79B7E"/>
      <path d="M387 216L425 223L421 248L383 240Z" fill="#E9D18D"/>
      <path d="M397 229L414 232M395 235L408 237" stroke="#A39369" strokeWidth="2"/>
      <circle cx="364" cy="168" r="2.5" fill="#8B705A"/><circle cx="408" cy="182" r="2.5" fill="#8B705A"/>
      <g transform="translate(503 134) rotate(8)">
        <circle r="39" fill="#AE9272"/><circle r="33" fill="#F8EBD5"/>
        <path d="M0-27V-23M27 0H23M0 27V23M-27 0H-23" stroke="#B19B7C" strokeWidth="2"/>
        <path d="M0 0L-12-10M0 0L8-19" stroke="#6F7761" strokeWidth="3" strokeLinecap="round"/>
        <g className="studio-clock-hand"><path d="M0 5V-26" stroke="#B17959" strokeWidth="1.5" strokeLinecap="round"/></g>
        <circle r="3" fill="#B17959"/>
      </g>
      <path d="M455 274L560 294L562 303L455 283Z" fill="#AA8764"/>
      <path d="M470 240L485 243V279L470 276Z" fill="#82957B"/><path d="M487 230L499 233V282L487 279Z" fill="#C9896C"/><path d="M500 246L515 249V285L500 282Z" fill="#E5D4AC"/>
      <path d="M541 271V247" stroke="#74856A" strokeWidth="3"/><path d="M541 258Q520 243 526 233Q544 232 541 258M541 250Q547 232 559 236Q560 250 541 250" fill="#8B9C77"/>
      <path d="M531 262H550L548 289L534 286Z" fill="#BD9272"/>
      <ellipse cx="346" cy="438" rx="164" ry="43" transform="rotate(12 346 438)" fill="#B8BC96"/>
      <ellipse cx="346" cy="438" rx="150" ry="34" transform="rotate(12 346 438)" stroke="#DAD9B8" strokeWidth="2"/>
      <path d="M179 358V389M270 373V413" stroke="#886A4D" strokeWidth="8" strokeLinecap="round"/>
      <path d="M164 305Q161 289 183 293L267 314Q282 318 281 337L277 372L169 346Z" fill="#BC7C60"/>
      <path d="M168 332L281 361L265 382L154 353Z" fill="#D49776"/>
      <path d="M156 326Q145 321 143 334L142 353Q142 362 154 366L171 370V340Z" fill="#C78A69"/>
      <path d="M261 353Q252 348 250 361L250 382Q249 392 261 393L278 389V368Z" fill="#AD6D52"/>
      <path d="M183 304L216 313L208 340L176 331Z" fill="#ECD8B3"/>
      <path d="M239 377L225 466M464 402L477 477M404 343L411 423" stroke="#926B4F" strokeWidth="11" strokeLinecap="round"/>
      <path d="M224 349Q202 355 207 370Q210 378 225 382L439 423Q478 428 504 411L527 392Q541 377 519 369L317 328Q287 323 266 332Z" fill="#A27353"/>
      <path d="M224 343Q202 349 207 364Q210 372 225 376L439 417Q478 422 504 405L527 386Q541 371 519 363L317 322Q287 317 266 326Z" fill={paint('table')}/>
      <path d="M239 365L432 403M276 337L487 384" stroke="#DDB489" strokeWidth="1.5" opacity=".4"/>
      <ellipse className="studio-lamp-glow" cx="440" cy="335" rx="88" ry="76" fill={paint('light')}/>
      <ellipse cx="468" cy="355" rx="24" ry="9" fill="#52694F"/>
      <path d="M469 351V281L436 245" stroke="#607353" strokeWidth="6" strokeLinecap="round"/>
      <circle cx="469" cy="281" r="6" fill="#71805B"/>
      <path d="M417 234Q429 225 441 234L460 264L409 270Z" fill="#7B895F"/>
      <ellipse cx="435" cy="267" rx="26" ry="6" transform="rotate(-6 435 267)" fill="#FFE4A7"/>
      <path d="M269 345L307 342L353 353L347 378L305 366L267 369Z" fill="#E9DFC5"/>
      <path d="M270 341L307 338L353 349L347 374L305 362L267 365Z" fill="#FFF1D6"/>
      <path d="M307 339L305 362M315 349L341 355M314 355L331 359M277 350L297 347M276 356L292 353" stroke="#B6B498" strokeWidth="1.5"/>
      <path className="studio-notebook-page" d="M307 338Q329 334 353 349L347 374Q327 359 305 362Z" fill="#FFF7E5" stroke="#E9D9B9" strokeWidth=".8"/>
      <path d="M359 370L386 354" stroke="#728362" strokeWidth="4" strokeLinecap="round"/><path d="M355 373L360 367L363 371Z" fill="#F1D7AE"/>
      <ellipse cx="404" cy="371" rx="19" ry="7" fill="#E6C6A0"/>
      <path d="M391 348V366Q403 376 416 367V350Z" fill="#EED8B9"/><path d="M416 352Q433 349 428 364Q425 370 415 365" stroke="#EED8B9" strokeWidth="5"/>
      <ellipse cx="403" cy="349" rx="13" ry="5" fill="#F7E4C9"/><ellipse cx="403" cy="350" rx="10" ry="3" fill="#96704E"/>
      <g className="studio-steam" stroke="#FFFAEB" strokeWidth="2.5" strokeLinecap="round"><path d="M399 338Q392 329 400 320"/><path d="M409 335Q417 325 409 313"/></g>
      <path d="M566 430V340" stroke="#718360" strokeWidth="4"/>
      <path d="M566 389C532 390 528 363 535 354C558 357 567 371 566 389Z" fill="#8B9B72"/>
      <path d="M566 370C562 342 582 324 597 329C600 352 583 368 566 370Z" fill="#6C8564"/>
      <path d="M566 348C547 331 552 307 563 303C580 318 577 337 566 348Z" fill="#8D9E77"/>
      <path d="M568 408C575 380 599 377 608 386C600 406 584 412 568 408Z" fill="#718460"/>
      <path d="M543 417L589 426L583 468Q559 479 549 459Z" fill="#C4906F"/><ellipse cx="566" cy="421" rx="24" ry="8" transform="rotate(11 566 421)" fill="#DCAD88"/>
      <ellipse cx="360" cy="469" rx="40" ry="13" fill="#B68D60"/><path d="M321 456V472Q361 496 399 473V457Z" fill="#C19B71"/><ellipse cx="360" cy="453" rx="40" ry="15" fill="#D8B88D"/>
    </svg>
  );
}

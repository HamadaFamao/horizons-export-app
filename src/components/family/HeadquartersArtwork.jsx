import React from 'react';

// A quiet, shared living space. Decorative SVG keeps the entrance light and local.
export default function HeadquartersArtwork() {
  return (
    <svg className="family-hq-art" viewBox="0 0 600 470" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="hq-wall" x1="120" y1="50" x2="480" y2="420" gradientUnits="userSpaceOnUse"><stop stopColor="#FAF1DF"/><stop offset="1" stopColor="#DECDAF"/></linearGradient>
        <linearGradient id="hq-sky" x1="345" y1="65" x2="345" y2="300" gradientUnits="userSpaceOnUse"><stop stopColor="#A9C0AD"/><stop offset="1" stopColor="#DAE0BE"/></linearGradient>
        <linearGradient id="hq-floor" x1="290" y1="284" x2="330" y2="442" gradientUnits="userSpaceOnUse"><stop stopColor="#E1D3B8"/><stop offset="1" stopColor="#F4EBD9"/></linearGradient>
        <linearGradient id="hq-sofa" x1="137" y1="273" x2="247" y2="372" gradientUnits="userSpaceOnUse"><stop stopColor="#D28B6A"/><stop offset="1" stopColor="#A45D46"/></linearGradient>
        <filter id="hq-shadow" x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur stdDeviation="11"/></filter>
      </defs>
      <ellipse cx="315" cy="424" rx="208" ry="19" fill="#223E33" opacity=".16" filter="url(#hq-shadow)"/>
      <path d="M106 319V161C106 70 183 28 292 28H335C441 28 504 101 504 186V338L319 426Z" fill="url(#hq-wall)"/>
      <path d="M106 319L319 426L504 338L302 265Z" fill="url(#hq-floor)"/>
      <path d="M305 270V148C305 99 333 72 370 72C411 72 438 103 438 148V314Z" fill="#BFAE8F"/>
      <path d="M319 273V149C319 109 340 87 371 87C404 87 424 113 424 149V307Z" fill="url(#hq-sky)"/>
      <circle cx="392" cy="138" r="23" fill="#FFF2CA" opacity=".9"/>
      <path d="M319 227C350 171 374 242 424 205V307L319 273Z" fill="#92AA86"/>
      <path d="M319 248C346 213 385 263 424 235V307L319 273Z" fill="#667F64"/>
      <path d="M367 87V290M319 202L424 224" stroke="#EAE0C8" strokeWidth="8"/>
      <path d="M319 273L424 307L329 373L210 323Z" fill="#FFF5D3" opacity=".55"/>
      <path d="M164 160L238 177V246L164 228Z" fill="#AD9371"/>
      <path d="M170 168L232 182V237L170 222Z" fill="#FFF5E4"/>
      <path d="M180 215C198 192 205 232 224 212" stroke="#A0AD8A" strokeWidth="9"/>
      <circle cx="212" cy="192" r="7" fill="#D9A57A"/>
      <ellipse cx="299" cy="356" rx="124" ry="44" transform="rotate(13 299 356)" fill="#C6BC96"/>
      <ellipse cx="299" cy="356" rx="111" ry="36" transform="rotate(13 299 356)" stroke="#E4D9BC" strokeWidth="2"/>
      <path d="M145 331V360M246 369V391" stroke="#6A5943" strokeWidth="9" strokeLinecap="round"/>
      <path d="M137 275C137 258 148 253 162 258L255 289C267 293 271 307 271 317V364L145 323Z" fill="url(#hq-sofa)"/>
      <path d="M133 309L251 349V376L133 337Z" fill="#B77154"/>
      <path d="M144 299L260 336L247 352L132 314Z" fill="#DF9B75"/>
      <path d="M130 293C124 289 117 293 117 302V327C117 335 124 340 132 340L143 337V307C143 301 137 295 130 293Z" fill="#C2805F"/>
      <path d="M254 327C247 324 242 329 242 337V366C242 374 251 379 258 375L268 369V340C268 334 261 329 254 327Z" fill="#A96048"/>
      <path d="M166 274L195 284L191 311L161 301Z" fill="#F7EAD0"/>
      <path d="M207 288L236 298L231 324L202 314Z" fill="#79917B"/>
      <path d="M288 353L282 396M339 352L345 384" stroke="#8B6145" strokeWidth="9" strokeLinecap="round"/>
      <ellipse cx="313" cy="343" rx="58" ry="23" fill="#AD7D56"/>
      <ellipse cx="313" cy="338" rx="58" ry="23" fill="#D6AC7B"/>
      <path d="M292 328L319 332L310 343L283 337Z" fill="#F5EDD9"/>
      <path d="M292 326L320 330L310 339L283 335Z" fill="#789080"/>
      <ellipse cx="333" cy="331" rx="8" ry="4" fill="#FFF2DC"/>
      <path d="M325 330V339C325 344 341 345 341 339V330" fill="#F5E5C8"/>
      <path d="M341 333C351 331 351 343 341 340" stroke="#F5E5C8" strokeWidth="3"/>
      <path d="M426 346V278" stroke="#667750" strokeWidth="4"/>
      <path d="M427 311C390 313 389 280 397 272C416 277 427 291 427 311Z" fill="#708565"/>
      <path d="M427 293C425 266 445 249 459 253C460 277 446 290 427 293Z" fill="#7D936F"/>
      <path d="M426 278C405 262 411 241 420 235C437 247 437 268 426 278Z" fill="#577158"/>
      <path d="M427 325C430 300 452 291 464 299C459 319 443 328 427 325Z" fill="#566F54"/>
      <path d="M407 336L447 345L441 374C431 381 416 376 412 369Z" fill="#BB855F"/>
      <ellipse cx="427" cy="340" rx="20" ry="7" transform="rotate(12 427 340)" fill="#D4A17A"/>
      <path d="M274 29V100" stroke="#8E836A" strokeWidth="2"/>
      <path d="M245 124C247 89 296 93 302 134Z" fill="#C9AD77"/>
      <ellipse cx="273" cy="128" rx="29" ry="7" transform="rotate(10 273 128)" fill="#FFF1C5"/>
      <path d="M479 346L506 339" stroke="#D6C5A6" strokeWidth="3"/>
    </svg>
  );
}

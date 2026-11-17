import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'gifts', 'lottie');
fs.mkdirSync(OUT_DIR, { recursive: true });

const FPS = 60;
const SIZE = 512;
const CENTER = 256;

// ---------------------------------------------------------------------------
// Bodymovin 5.7.4 Primitives & Keyframe Helpers
// ---------------------------------------------------------------------------
function hexRgb(hex) {
  const clean = String(hex || '#FFFFFF').replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, 'F').slice(0, 6);
  const num = Number.parseInt(full, 16);
  return [
    Number((((num >> 16) & 255) / 255).toFixed(4)),
    Number((((num >> 8) & 255) / 255).toFixed(4)),
    Number(((num & 255) / 255).toFixed(4)),
  ];
}

function rgba(hex) {
  return [...hexRgb(hex), 1];
}

function stat(val) {
  return { a: 0, k: val };
}

function kf1D(points, ease = { ix: 0.22, iy: 1, ox: 0.36, oy: 0 }) {
  const frames = [];
  for (let i = 0; i < points.length; i += 1) {
    const [t, val] = points[i];
    if (i < points.length - 1) {
      const [, nextVal] = points[i + 1];
      frames.push({
        t,
        s: [val],
        e: [nextVal],
        i: { x: [ease.ix], y: [ease.iy] },
        o: { x: [ease.ox], y: [ease.oy] },
      });
    } else {
      frames.push({ t, s: [val] });
    }
  }
  return { a: 1, k: frames };
}

function kfVec(points, ease = { ix: 0.22, iy: 1, ox: 0.36, oy: 0 }) {
  const dims = points[0][1].length;
  const iArr = { x: Array(dims).fill(ease.ix), y: Array(dims).fill(ease.iy) };
  const oArr = { x: Array(dims).fill(ease.ox), y: Array(dims).fill(ease.oy) };
  const frames = [];
  for (let i = 0; i < points.length; i += 1) {
    const [t, vec] = points[i];
    if (i < points.length - 1) {
      const [, nextVec] = points[i + 1];
      const entry = { t, s: vec, e: nextVec, i: iArr, o: oArr };
      if (dims === 3) {
        entry.to = [0, 0, 0];
        entry.ti = [0, 0, 0];
      }
      frames.push(entry);
    } else {
      frames.push({ t, s: vec });
    }
  }
  return { a: 1, k: frames };
}

function shapeTr({ p = [0, 0], a = [0, 0], s = [100, 100], r = 0, o = 100 } = {}) {
  return {
    ty: 'tr',
    p: Array.isArray(p) ? stat(p) : p,
    a: Array.isArray(a) ? stat(a) : a,
    s: Array.isArray(s) ? stat(s) : s,
    r: typeof r === 'number' ? stat(r) : r,
    o: typeof o === 'number' ? stat(o) : o,
    sk: stat(0),
    sa: stat(0),
    nm: 'Transform',
  };
}

function group(nm, items, trOpts = {}) {
  const it = [...items, shapeTr(trOpts)];
  return {
    ty: 'gr',
    it,
    nm,
    np: it.length,
    cix: 2,
    bm: 0,
    hd: false,
  };
}

function ellipse(nm, w, h, pos = [0, 0]) {
  return {
    ty: 'el',
    d: 1,
    s: Array.isArray(w) ? w : stat([w, h]),
    p: Array.isArray(pos) && typeof pos[0] === 'number' ? stat(pos) : pos,
    nm,
  };
}

function rect(nm, w, h, r = 0, pos = [0, 0]) {
  return {
    ty: 'rc',
    d: 1,
    s: stat([w, h]),
    p: stat(pos),
    r: stat(r),
    nm,
  };
}

function star(nm, pts, outerR, innerR, pos = [0, 0], rot = 0, isPolygon = false) {
  const item = {
    ty: 'sr',
    sy: isPolygon ? 2 : 1,
    d: 1,
    pt: stat(pts),
    p: stat(pos),
    r: typeof rot === 'number' ? stat(rot) : rot,
    or: stat(outerR),
    os: stat(0),
    nm,
  };
  if (!isPolygon) {
    item.ir = stat(innerR);
    item.is = stat(0);
  }
  return item;
}

function pathShape(nm, vertices, inTangents, outTangents, closed = true) {
  return {
    ty: 'sh',
    d: 1,
    ks: stat({
      i: inTangents || vertices.map(() => [0, 0]),
      o: outTangents || vertices.map(() => [0, 0]),
      v: vertices,
      c: closed,
    }),
    nm,
  };
}

function fill(hex, opacity = 100) {
  return {
    ty: 'fl',
    c: stat(rgba(hex)),
    o: typeof opacity === 'number' ? stat(opacity) : opacity,
    r: 1,
    bm: 0,
    nm: 'Fill',
  };
}

function gradFill(stops, start = [-80, -80], end = [80, 80], radial = false, opacity = 100) {
  const flat = [];
  for (const [offset, hex] of stops) {
    flat.push(offset, ...hexRgb(hex));
  }
  return {
    ty: 'gf',
    o: typeof opacity === 'number' ? stat(opacity) : opacity,
    r: 1,
    bm: 0,
    t: radial ? 2 : 1,
    s: stat(start),
    e: stat(end),
    g: { p: stops.length, k: stat(flat) },
    nm: 'GradientFill',
  };
}

function stroke(hex, width = 6, opacity = 100) {
  return {
    ty: 'st',
    c: stat(rgba(hex)),
    o: typeof opacity === 'number' ? stat(opacity) : opacity,
    w: typeof width === 'number' ? stat(width) : width,
    lc: 2,
    lj: 2,
    ml: 4,
    bm: 0,
    nm: 'Stroke',
  };
}

function shapeLayer(ind, nm, opFrames, ks, shapes) {
  return {
    ddd: 0,
    ind,
    ty: 4,
    nm,
    sr: 1,
    ks: {
      o: ks.o ?? stat(100),
      r: ks.r ?? stat(0),
      p: ks.p ?? stat([CENTER, CENTER, 0]),
      a: ks.a ?? stat([0, 0, 0]),
      s: ks.s ?? stat([100, 100, 100]),
    },
    ao: 0,
    shapes,
    ip: 0,
    op: opFrames,
    st: 0,
    bm: 0,
  };
}

// Standard entrance -> float/pulse -> smooth exit transform for centerpiece
function heroKs(opFrames, { floatAmp = 8, tiltAmp = 3, baseScale = 100 } = {}) {
  const enter = 26;
  const exitStart = opFrames - 24;
  const mid1 = Math.round(enter + (exitStart - enter) * 0.33);
  const mid2 = Math.round(enter + (exitStart - enter) * 0.67);
  const oversh = Math.round(baseScale * 1.13);
  const settle = Math.round(baseScale * 0.97);
  const peak = Math.round(baseScale * 1.04);

  return {
    o: kf1D([
      [0, 0],
      [10, 100],
      [exitStart, 100],
      [opFrames, 0],
    ]),
    p: kfVec([
      [0, [CENTER, CENTER + 38, 0]],
      [18, [CENTER, CENTER - 8, 0]],
      [enter, [CENTER, CENTER, 0]],
      [mid1, [CENTER, CENTER - floatAmp, 0]],
      [mid2, [CENTER, CENTER + Math.round(floatAmp * 0.5), 0]],
      [exitStart, [CENTER, CENTER - 4, 0]],
      [opFrames, [CENTER, CENTER - 30, 0]],
    ]),
    s: kfVec([
      [0, [24, 24, 100]],
      [16, [oversh, oversh, 100]],
      [24, [settle, settle, 100]],
      [enter + 6, [baseScale, baseScale, 100]],
      [mid1, [peak, peak, 100]],
      [mid2, [baseScale, baseScale, 100]],
      [exitStart, [peak, peak, 100]],
      [opFrames, [48, 48, 100]],
    ]),
    r: kf1D([
      [0, -tiltAmp * 2],
      [18, tiltAmp],
      [mid1, -tiltAmp],
      [mid2, tiltAmp],
      [exitStart, 0],
      [opFrames, tiltAmp],
    ]),
  };
}

// Glowing pulsing aura + shockwave rings behind centerpiece
function buildBackdropLayers(startInd, opFrames, primary, secondary, accent, tier) {
  const isGrand = tier === 'grand';
  const maxR = isGrand ? 420 : tier === 'medium' ? 360 : 310;
  const pulseMax = isGrand ? 118 : 108;
  const mid = Math.round(opFrames * 0.5);

  const aura = shapeLayer(
    startInd,
    'Backdrop Aura',
    opFrames,
    {
      o: kf1D([
        [0, 0],
        [18, isGrand ? 75 : 58],
        [mid, isGrand ? 90 : 68],
        [opFrames - 22, isGrand ? 72 : 55],
        [opFrames, 0],
      ]),
      s: kfVec([
        [0, [40, 40, 100]],
        [24, [100, 100, 100]],
        [mid, [pulseMax, pulseMax, 100]],
        [opFrames - 20, [98, 98, 100]],
        [opFrames, [60, 60, 100]],
      ]),
    },
    [
      group('OuterGlow', [
        ellipse('GlowOuter', maxR, maxR),
        gradFill(
          [
            [0, primary],
            [0.55, secondary],
            [1, primary],
          ],
          [-maxR * 0.4, -maxR * 0.4],
          [maxR * 0.4, maxR * 0.4],
          true,
          36
        ),
      ]),
      group('InnerGlow', [
        ellipse('GlowInner', Math.round(maxR * 0.66), Math.round(maxR * 0.66)),
        fill(accent, 28),
      ]),
    ]
  );

  const ringWave = shapeLayer(
    startInd + 1,
    'Pulse Ring Wave',
    opFrames,
    {
      o: kf1D([
        [6, 0],
        [20, 82],
        [75, 0],
        [76, 0],
        [92, 65],
        [opFrames - 18, 0],
        [opFrames, 0],
      ]),
      s: kfVec([
        [6, [36, 36, 100]],
        [75, [132, 132, 100]],
        [76, [44, 44, 100]],
        [opFrames - 18, [136, 136, 100]],
        [opFrames, [140, 140, 100]],
      ]),
      r: kf1D([
        [0, 0],
        [opFrames, isGrand ? 180 : 90],
      ]),
    },
    [
      group('RingHalo', [
        ellipse('RingCircle', Math.round(maxR * 0.8), Math.round(maxR * 0.8)),
        stroke(accent, isGrand ? 6 : 4, 85),
      ]),
      group('DashedPolys', [
        star('RingGem1', 4, 14, 6, [0, -Math.round(maxR * 0.4)]),
        fill('#FFFFFF', 95),
      ]),
      group('DashedPolys2', [
        star('RingGem2', 4, 14, 6, [0, Math.round(maxR * 0.4)]),
        fill(accent, 95),
      ]),
    ]
  );

  return [ringWave, aura];
}

// Orbiting & bursting sparkle particles
function buildSparkleLayers(startInd, opFrames, accent, secondary, count = 8) {
  const layers = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    const distStart = 45 + (i % 3) * 18;
    const distEnd = 155 + (i % 3) * 32;
    const sx = Math.round(CENTER + Math.cos(angle) * distStart);
    const sy = Math.round(CENTER + Math.sin(angle) * distStart);
    const ex = Math.round(CENTER + Math.cos(angle + 0.55) * distEnd);
    const ey = Math.round(CENTER + Math.sin(angle + 0.55) * distEnd - 18);
    const delay = 8 + (i % 4) * 12;
    const peakT = Math.min(opFrames - 30, delay + 46);
    const endT = Math.min(opFrames - 4, delay + 115);
    const starSize = i % 2 === 0 ? 18 : 13;
    const col = i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? accent : secondary;

    layers.push(
      shapeLayer(
        startInd + i,
        `Sparkle Particle ${i + 1}`,
        opFrames,
        {
          o: kf1D([
            [0, 0],
            [delay, 0],
            [delay + 14, 100],
            [peakT, 92],
            [endT, 0],
            [opFrames, 0],
          ]),
          p: kfVec([
            [0, [sx, sy, 0]],
            [delay, [sx, sy, 0]],
            [peakT, [Math.round((sx + ex) * 0.5), Math.round((sy + ey) * 0.5) - 10, 0]],
            [endT, [ex, ey, 0]],
            [opFrames, [ex, ey, 0]],
          ]),
          s: kfVec([
            [0, [10, 10, 100]],
            [delay, [10, 10, 100]],
            [delay + 18, [120, 120, 100]],
            [peakT, [85, 85, 100]],
            [endT, [20, 20, 100]],
            [opFrames, [10, 10, 100]],
          ]),
          r: kf1D([
            [delay, 0],
            [endT, i % 2 === 0 ? 180 : -180],
          ]),
        },
        [
          group(`Spark${i}`, [
            i % 3 === 2
              ? ellipse('SparkDot', starSize, starSize)
              : star('SparkStar', 4, starSize, Math.round(starSize * 0.4)),
            fill(col, 100),
          ]),
        ]
      )
    );
  }
  return layers;
}

// ---------------------------------------------------------------------------
// Thematic Centerpiece Builders (each returns an array of shape layers)
// ---------------------------------------------------------------------------
function heartPath(scale = 1, cy = 0) {
  const s = scale;
  return pathShape(
    'HeartCurve',
    [
      [0, cy + 56 * s],
      [-64 * s, cy - 12 * s],
      [-34 * s, cy - 58 * s],
      [0, cy - 28 * s],
      [34 * s, cy - 58 * s],
      [64 * s, cy - 12 * s],
    ],
    [
      [26 * s, -18 * s],
      [0, 26 * s],
      [-24 * s, 0],
      [-14 * s, -18 * s],
      [-18 * s, -16 * s],
      [0, -24 * s],
    ],
    [
      [-26 * s, -18 * s],
      [0, -24 * s],
      [18 * s, -16 * s],
      [14 * s, -18 * s],
      [24 * s, 0],
      [0, 26 * s],
    ],
    true
  );
}

function buildThemeLayers(theme, spec, opFrames) {
  const { primary, secondary, accent } = spec;
  const hero = heroKs(opFrames, { floatAmp: 9, tiltAmp: 3.5 });

  switch (theme) {
    case 'rose':
    case 'tulip': {
      const stem = group('StemAndLeaves', [
        pathShape(
          'Stem',
          [
            [0, 12],
            [-4, 58],
            [2, 104],
          ],
          [
            [0, 0],
            [-2, -16],
            [0, -16],
          ],
          [
            [0, 16],
            [4, 18],
            [0, 0],
          ],
          false
        ),
        stroke('#10B981', 11),
      ]);
      const leafL = group('LeafLeft', [
        pathShape(
          'LeafL',
          [
            [-2, 64],
            [-54, 42],
            [-36, 76],
          ],
          [
            [-14, -14],
            [-14, 14],
            [18, 6],
          ],
          [
            [-24, -14],
            [16, 10],
            [12, -8],
          ]
        ),
        fill('#34D399'),
        stroke('#065F46', 3),
      ]);
      const leafR = group('LeafRight', [
        pathShape(
          'LeafR',
          [
            [2, 74],
            [52, 52],
            [36, 86],
          ],
          [
            [14, -14],
            [14, 14],
            [-18, 6],
          ],
          [
            [24, -14],
            [-16, 10],
            [-12, -8],
          ]
        ),
        fill('#10B981'),
        stroke('#065F46', 3),
      ]);
      const bloom = group('BloomPetals', [
        ellipse('BackPetalL', 58, 74, [-24, -22]),
        fill(secondary),
        ellipse('BackPetalR', 58, 74, [24, -22]),
        fill(secondary),
        ellipse('CenterPetal', 64, 82, [0, -28]),
        gradFill([
          [0, '#FFE4E6'],
          [0.45, primary],
          [1, secondary],
        ]),
        stroke('#FFF1F2', 4),
        ellipse('InnerSwirl', 28, 34, [0, -34]),
        fill(accent, 75),
      ]);
      const dew = group('DewDrop', [
        ellipse('Dew', 12, 16, [18, -32]),
        fill('#FFFFFF', 90),
      ]);
      return [shapeLayer(20, 'Floral Centerpiece', opFrames, hero, [stem, leafL, leafR, bloom, dew])];
    }

    case 'bouquet': {
      const wrap = group('VelvetWrap', [
        pathShape(
          'Cone',
          [
            [-64, -10],
            [64, -10],
            [22, 106],
            [-22, 106],
          ],
          null,
          null,
          true
        ),
        gradFill([
          [0, '#FAF5FF'],
          [1, secondary],
        ]),
        stroke(accent, 4),
      ]);
      const ribbon = group('GoldRibbon', [
        rect('RibbonBand', 58, 16, 8, [0, 56]),
        fill(accent),
        ellipse('RibbonKnot', 20, 20, [0, 56]),
        fill('#FEF08A'),
      ]);
      const roses = group('BouquetRoses', [
        ellipse('RoseL', 54, 54, [-36, -24]),
        fill(primary),
        stroke('#FFE4E6', 3),
        ellipse('RoseR', 54, 54, [36, -24]),
        fill(secondary),
        stroke('#FFE4E6', 3),
        ellipse('RoseTop', 58, 58, [0, -52]),
        fill(primary),
        stroke('#FFF1F2', 3.5),
        ellipse('RoseFront', 52, 52, [0, -8]),
        fill('#FB7185'),
        stroke('#FFE4E6', 3),
      ]);
      return [shapeLayer(20, 'Bouquet Centerpiece', opFrames, hero, [wrap, ribbon, roses])];
    }

    case 'coffee': {
      const steamLayer = shapeLayer(
        21,
        'Coffee Steam',
        opFrames,
        {
          o: kf1D([
            [12, 0],
            [36, 85],
            [Math.round(opFrames * 0.6), 75],
            [opFrames - 18, 0],
          ]),
          p: kfVec([
            [12, [CENTER, CENTER - 50, 0]],
            [Math.round(opFrames * 0.5), [CENTER + 6, CENTER - 74, 0]],
            [opFrames - 18, [CENTER - 4, CENTER - 96, 0]],
          ]),
        },
        [
          group('SteamWisp1', [
            pathShape('W1', [[-28, 0], [-20, -24], [-32, -48]], [[0, 10], [8, 10], [0, 10]], [[0, -10], [-8, -10], [0, -10]], false),
            stroke(accent, 6, 85),
          ]),
          group('SteamWisp2', [
            pathShape('W2', [[0, 6], [8, -22], [-2, -52]], [[0, 10], [8, 10], [0, 10]], [[0, -10], [-8, -10], [0, -10]], false),
            stroke('#FFFBEB', 6, 90),
          ]),
          group('SteamWisp3', [
            pathShape('W3', [[28, 0], [34, -24], [24, -46]], [[0, 10], [8, 10], [0, 10]], [[0, -10], [-8, -10], [0, -10]], false),
            stroke(accent, 6, 85),
          ]),
        ]
      );
      const cupLayer = shapeLayer(20, 'Coffee Cup', opFrames, hero, [
        group('Saucer', [
          ellipse('SaucerDisc', 180, 34, [0, 66]),
          gradFill([
            [0, accent],
            [1, secondary],
          ]),
          stroke('#FFFBEB', 3),
        ]),
        group('Handle', [
          ellipse('HandleRing', 46, 46, [66, 8]),
          stroke(accent, 11),
        ]),
        group('CupBody', [
          pathShape(
            'CupPath',
            [
              [-64, -28],
              [64, -28],
              [48, 56],
              [-48, 56],
            ],
            [
              [0, 0],
              [0, 0],
              [14, 0],
              [-14, 0],
            ],
            [
              [0, 0],
              [0, 0],
              [-14, 0],
              [14, 0],
            ]
          ),
          gradFill([
            [0, '#FFFBEB'],
            [0.5, primary],
            [1, secondary],
          ]),
          stroke('#78350F', 5),
        ]),
        group('CoffeeRim', [
          ellipse('Crema', 118, 22, [0, -28]),
          fill('#451A03'),
          stroke(accent, 4),
        ]),
      ]);
      return [cupLayer, steamLayer];
    }

    case 'heart':
    case 'love-letter': {
      if (theme === 'love-letter') {
        const env = shapeLayer(20, 'Love Envelope', opFrames, hero, [
          group('EnvelopeBody', [
            rect('EnvCard', 190, 130, 18, [0, 10]),
            gradFill([
              [0, '#FFF1F2'],
              [1, '#FFE4E6'],
            ]),
            stroke(primary, 6),
          ]),
          group('Flap', [
            pathShape(
              'EnvFlap',
              [
                [-86, -46],
                [0, 18],
                [86, -46],
              ],
              null,
              null,
              false
            ),
            stroke(primary, 6),
          ]),
          group('WaxSeal', [
            ellipse('Seal', 46, 46, [0, 14]),
            fill(secondary),
            stroke(accent, 4),
            heartPath(0.28, 12),
            fill('#FFF1F2'),
          ]),
        ]);
        const popHeart = shapeLayer(
          21,
          'Floating Seal Heart',
          opFrames,
          {
            o: kf1D([
              [18, 0],
              [34, 100],
              [opFrames - 22, 100],
              [opFrames, 0],
            ]),
            p: kfVec([
              [18, [CENTER, CENTER - 10, 0]],
              [48, [CENTER, CENTER - 72, 0]],
              [Math.round(opFrames * 0.65), [CENTER + 8, CENTER - 84, 0]],
              [opFrames, [CENTER, CENTER - 110, 0]],
            ]),
            s: kfVec([
              [18, [30, 30, 100]],
              [44, [95, 95, 100]],
              [opFrames, [60, 60, 100]],
            ]),
          },
          [
            group('PopHeart', [
              heartPath(0.58, 0),
              fill(primary),
              stroke('#FFF1F2', 4),
            ]),
          ]
        );
        return [env, popHeart];
      }
      return [
        shapeLayer(20, 'Heart Centerpiece', opFrames, hero, [
          group('MainHeart', [
            heartPath(1.45, 0),
            gradFill([
              [0, '#FFE4E6'],
              [0.45, primary],
              [1, secondary],
            ]),
            stroke('#FFF1F2', 5),
          ]),
          group('HeartHighlight', [
            ellipse('Glint', 24, 14, [-32, -26]),
            fill('#FFFFFF', 75),
          ]),
        ]),
      ];
    }

    case 'butterfly':
    case 'phoenix':
    case 'pegasus': {
      const wingScale = kfVec([
        [0, [100, 100, 100]],
        [24, [55, 104, 100]],
        [48, [104, 98, 100]],
        [72, [58, 104, 100]],
        [96, [102, 98, 100]],
        [120, [58, 104, 100]],
        [144, [102, 100, 100]],
        [opFrames, [80, 100, 100]],
      ]);
      const wingL = group(
        'WingLeft',
        [
          pathShape(
            'WL',
            [
              [-6, -6],
              [-112, -78],
              [-124, -12],
              [-48, 22],
              [-88, 72],
              [-14, 48],
            ],
            [
              [0, 0],
              [34, -26],
              [-6, -34],
              [-24, 6],
              [-20, -18],
              [-26, 22],
            ],
            [
              [-36, -54],
              [-34, 24],
              [18, 26],
              [-32, 18],
              [28, 18],
              [0, 0],
            ]
          ),
          gradFill([
            [0, '#FFFBEB'],
            [0.5, primary],
            [1, secondary],
          ]),
          stroke('#FFFFFF', 4),
        ],
        { s: wingScale }
      );
      const wingR = group(
        'WingRight',
        [
          pathShape(
            'WR',
            [
              [6, -6],
              [112, -78],
              [124, -12],
              [48, 22],
              [88, 72],
              [14, 48],
            ],
            [
              [0, 0],
              [-34, -26],
              [6, -34],
              [24, 6],
              [20, -18],
              [26, 22],
            ],
            [
              [36, -54],
              [34, 24],
              [-18, 26],
              [32, 18],
              [-28, 18],
              [0, 0],
            ]
          ),
          gradFill([
            [0, '#FFFBEB'],
            [0.5, primary],
            [1, secondary],
          ]),
          stroke('#FFFFFF', 4),
        ],
        { s: wingScale }
      );
      const body = group('CrestBody', [
        ellipse('Torso', 24, 96, [0, 8]),
        fill(secondary),
        stroke(accent, 4),
        ellipse('CrestHead', 30, 30, [0, -44]),
        fill(accent),
        star('CrestGem', 4, 14, 6, [0, -44]),
        fill('#FFFFFF'),
      ]);
      return [shapeLayer(20, 'Winged Centerpiece', opFrames, hero, [wingL, wingR, body])];
    }

    case 'chocolate': {
      return [
        shapeLayer(20, 'Chocolate Box', opFrames, hero, [
          group('ChocBox', [
            rect('BoxBase', 164, 164, 26, [0, 10]),
            gradFill([
              [0, '#78350F'],
              [1, '#451A03'],
            ]),
            stroke(accent, 6),
          ]),
          group('ChocRibbons', [
            rect('RibbonV', 22, 164, 4, [0, 10]),
            fill(primary),
            rect('RibbonH', 164, 22, 4, [0, 10]),
            fill(primary),
          ]),
          group('RibbonBow', [
            ellipse('BowL', 44, 26, [-26, -80]),
            fill(accent),
            stroke('#FFFBEB', 3),
            ellipse('BowR', 44, 26, [26, -80]),
            fill(accent),
            stroke('#FFFBEB', 3),
            ellipse('BowCenter', 24, 24, [0, -78]),
            fill(primary),
          ]),
          group('TruffleSpots', [
            ellipse('T1', 22, 22, [-38, -28]),
            fill(accent, 90),
            ellipse('T2', 22, 22, [38, -28]),
            fill(accent, 90),
            ellipse('T3', 22, 22, [-38, 48]),
            fill(accent, 90),
            ellipse('T4', 22, 22, [38, 48]),
            fill(accent, 90),
          ]),
        ]),
      ];
    }

    case 'wand':
    case 'shooting-star': {
      const spinStar = shapeLayer(
        21,
        'Spinning Star Head',
        opFrames,
        {
          ...hero,
          r: kf1D([
            [0, -45],
            [opFrames, 240],
          ]),
        },
        [
          group('StarHead', [
            star('HeroStar', 5, 68, 30, [24, -24]),
            gradFill([
              [0, '#FFFFFF'],
              [0.5, accent],
              [1, primary],
            ]),
            stroke('#FFFBEB', 4),
          ]),
        ]
      );
      const trailLayer = shapeLayer(20, 'Wand Trail', opFrames, hero, [
        group('HandleOrTrail', [
          pathShape(
            'DiagonalBeam',
            [
              [-92, 86],
              [22, -24],
            ],
            null,
            null,
            false
          ),
          stroke(secondary, 14),
        ]),
        group('SecondaryTrail', [
          pathShape(
            'Beam2',
            [
              [-108, 48],
              [-14, -36],
            ],
            null,
            null,
            false
          ),
          stroke(accent, 8, 80),
        ]),
      ]);
      return [trailLayer, spinStar];
    }

    case 'perfume': {
      return [
        shapeLayer(20, 'Oud Perfume Bottle', opFrames, hero, [
          group('BottleCap', [
            rect('CapNeck', 54, 34, 8, [0, -74]),
            gradFill([
              [0, '#FFFBEB'],
              [1, primary],
            ]),
            stroke(secondary, 4),
            ellipse('CapCrown', 30, 18, [0, -96]),
            fill(accent),
          ]),
          group('GlassBottle', [
            rect('Flask', 132, 136, 36, [0, 14]),
            gradFill([
              [0, '#FEF3C7'],
              [0.55, accent],
              [1, secondary],
            ]),
            stroke(primary, 6),
          ]),
          group('GoldPlaque', [
            rect('LabelPlate', 78, 56, 12, [0, 16]),
            fill('#451A03'),
            stroke(accent, 3),
            star('LabelStar', 4, 16, 7, [0, 16]),
            fill(accent),
          ]),
        ]),
      ];
    }

    case 'feather': {
      return [
        shapeLayer(20, 'Crystal Feather', opFrames, hero, [
          group('PlumeBody', [
            pathShape(
              'FeatherShape',
              [
                [-82, 86],
                [-14, -42],
                [84, -84],
                [46, 18],
                [-34, 62],
              ],
              [
                [0, 0],
                [-26, 40],
                [-40, -14],
                [26, -34],
                [28, 22],
              ],
              [
                [-38, -28],
                [30, -44],
                [8, 36],
                [-26, 32],
                [-22, 14],
              ]
            ),
            gradFill([
              [0, '#FFFFFF'],
              [0.45, primary],
              [1, secondary],
            ]),
            stroke('#E0F2FE', 4),
          ]),
          group('QuillShaft', [
            pathShape(
              'Quill',
              [
                [-96, 98],
                [76, -76],
              ],
              null,
              null,
              false
            ),
            stroke('#FFFFFF', 6),
          ]),
        ]),
      ];
    }

    case 'lantern': {
      return [
        shapeLayer(20, 'Crescent Lantern', opFrames, hero, [
          group('ChainTop', [
            pathShape(
              'Chain',
              [
                [0, -124],
                [0, -84],
              ],
              null,
              null,
              false
            ),
            stroke(accent, 6),
            ellipse('TopRing', 24, 24, [0, -106]),
            stroke(accent, 5),
          ]),
          group('LanternDome', [
            pathShape(
              'Dome',
              [
                [-44, -64],
                [0, -96],
                [44, -64],
              ],
              [
                [0, 0],
                [-22, 0],
                [0, 0],
              ],
              [
                [14, -22],
                [22, 0],
                [0, 0],
              ]
            ),
            fill(secondary),
            stroke(accent, 4),
          ]),
          group('LanternGlass', [
            pathShape(
              'Body',
              [
                [-52, -64],
                [52, -64],
                [66, 4],
                [44, 80],
                [-44, 80],
                [-66, 4],
              ]
            ),
            gradFill([
              [0, secondary],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke(accent, 5),
          ]),
          group('FlameCore', [
            rect('WindowPane', 56, 84, 18, [0, 8]),
            fill('#FEF08A'),
            stroke(secondary, 4),
            ellipse('InnerFlame', 22, 34, [0, 12]),
            fill('#FFFFFF', 90),
          ]),
        ]),
      ];
    }

    case 'headphones': {
      const eqPulse = kfVec([
        [0, [85, 85, 100]],
        [30, [118, 118, 100]],
        [60, [88, 88, 100]],
        [90, [118, 118, 100]],
        [120, [88, 88, 100]],
        [150, [116, 116, 100]],
        [opFrames, [90, 90, 100]],
      ]);
      const eqLayer = shapeLayer(
        21,
        'Audio Wave Pulse',
        opFrames,
        {
          o: kf1D([
            [10, 0],
            [26, 85],
            [opFrames - 22, 80],
            [opFrames, 0],
          ]),
          s: eqPulse,
        },
        [
          group('SoundRing', [
            ellipse('Wave1', 210, 210, [0, 6]),
            stroke(primary, 4, 70),
          ]),
        ]
      );
      const gearLayer = shapeLayer(20, 'Neon Headphones', opFrames, hero, [
        group('HeadbandArc', [
          pathShape(
            'Arc',
            [
              [-82, 22],
              [-72, -56],
              [0, -88],
              [72, -56],
              [82, 22],
            ],
            [
              [0, 0],
              [-14, 34],
              [-46, 0],
              [-32, -32],
              [0, -34],
            ],
            [
              [-6, -38],
              [26, -34],
              [46, 0],
              [14, 34],
              [0, 0],
            ],
            false
          ),
          stroke(primary, 16),
        ]),
        group('EarCupL', [
          rect('CupL', 38, 78, 18, [-84, 34]),
          gradFill([
            [0, secondary],
            [1, accent],
          ]),
          stroke('#E0F2FE', 4),
        ]),
        group('EarCupR', [
          rect('CupR', 38, 78, 18, [84, 34]),
          gradFill([
            [0, accent],
            [1, secondary],
          ]),
          stroke('#E0F2FE', 4),
        ]),
      ]);
      return [eqLayer, gearLayer];
    }

    case 'chest': {
      return [
        shapeLayer(20, 'Lucky Treasure Chest', opFrames, hero, [
          group('ChestBase', [
            rect('ChestBox', 180, 104, 16, [0, 26]),
            gradFill([
              [0, '#B45309'],
              [1, '#78350F'],
            ]),
            stroke(accent, 6),
          ]),
          group('ChestLid', [
            pathShape(
              'Lid',
              [
                [-86, -24],
                [-72, -74],
                [72, -74],
                [86, -24],
              ]
            ),
            gradFill([
              [0, accent],
              [1, secondary],
            ]),
            stroke('#FFFBEB', 5),
          ]),
          group('GoldTrim', [
            rect('BandH', 184, 16, 4, [0, -18]),
            fill(accent),
            rect('LockPlate', 38, 44, 10, [0, -8]),
            fill('#FEF08A'),
            stroke('#78350F', 4),
          ]),
          group('CoinsGlow', [
            ellipse('Coin1', 28, 28, [-36, -30]),
            fill('#FDE047'),
            ellipse('Coin2', 28, 28, [36, -30]),
            fill('#FDE047'),
            ellipse('Coin3', 32, 32, [0, -34]),
            fill('#FFFFFF'),
          ]),
        ]),
      ];
    }

    case 'music-box': {
      const notesLayer = shapeLayer(
        21,
        'Floating Music Notes',
        opFrames,
        {
          o: kf1D([
            [16, 0],
            [32, 100],
            [opFrames - 22, 95],
            [opFrames, 0],
          ]),
          p: kfVec([
            [16, [CENTER, CENTER - 10, 0]],
            [Math.round(opFrames * 0.55), [CENTER + 8, CENTER - 44, 0]],
            [opFrames, [CENTER - 6, CENTER - 72, 0]],
          ]),
        },
        [
          group('NoteGroup', [
            ellipse('NoteHead1', 20, 16, [-16, 12]),
            fill('#FFFFFF'),
            rect('Stem1', 5, 36, 2, [-8, -6]),
            fill('#FFFFFF'),
            ellipse('NoteHead2', 20, 16, [18, 6]),
            fill(accent),
            rect('Stem2', 5, 36, 2, [26, -12]),
            fill(accent),
            pathShape('Beam', [[-8, -24], [26, -30]], null, null, false),
            stroke('#FFFFFF', 6),
          ]),
        ]
      );
      const boxLayer = shapeLayer(20, 'Crystal Music Box', opFrames, hero, [
        group('CrystalDome', [
          ellipse('Globe', 132, 132, [0, -18]),
          gradFill(
            [
              [0, '#FFFFFF'],
              [0.5, primary],
              [1, secondary],
            ],
            [-50, -60],
            [50, 40],
            true,
            78
          ),
          stroke('#E0F2FE', 5),
        ]),
        group('BasePedestal', [
          rect('Pedestal', 142, 48, 14, [0, 64]),
          gradFill([
            [0, secondary],
            [1, '#1E3A8A'],
          ]),
          stroke(accent, 4),
        ]),
      ]);
      return [boxLayer, notesLayer];
    }

    case 'golden-mic': {
      return [
        shapeLayer(20, '24K Golden Mic', opFrames, hero, [
          group('Stand', [
            pathShape(
              'Cradle',
              [
                [-58, 0],
                [-46, 56],
                [0, 74],
                [46, 56],
                [58, 0],
              ],
              [
                [0, 0],
                [-14, -22],
                [-32, 0],
                [-18, 22],
                [0, 0],
              ],
              [
                [0, 32],
                [18, 22],
                [32, 0],
                [14, -22],
                [0, 0],
              ],
              false
            ),
            stroke(secondary, 10),
            rect('Pole', 12, 42, 4, [0, 92]),
            fill(secondary),
            rect('Base', 86, 16, 8, [0, 114]),
            fill(accent),
          ]),
          group('MicCapsule', [
            rect('MicHead', 68, 112, 34, [0, -24]),
            gradFill([
              [0, '#FFFBEB'],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke('#FFFBEB', 5),
            rect('GrillLine1', 50, 5, 2, [0, -44]),
            fill('#78350F', 50),
            rect('GrillLine2', 54, 5, 2, [0, -26]),
            fill('#78350F', 50),
            rect('GrillLine3', 50, 5, 2, [0, -8]),
            fill('#78350F', 50),
          ]),
        ]),
      ];
    }

    case 'necklace': {
      return [
        shapeLayer(20, 'Sapphire Necklace', opFrames, hero, [
          group('Chain', [
            pathShape(
              'ChainCurve',
              [
                [-82, -62],
                [-56, -4],
                [0, 22],
                [56, -4],
                [82, -62],
              ],
              [
                [0, 0],
                [-16, -24],
                [-34, 0],
                [-16, 24],
                [0, 0],
              ],
              [
                [0, 34],
                [16, 24],
                [34, 0],
                [16, -24],
                [0, 0],
              ],
              false
            ),
            stroke('#E2E8F0', 8),
          ]),
          group('PendantGem', [
            pathShape(
              'DiamondDrop',
              [
                [0, 18],
                [46, 56],
                [0, 106],
                [-46, 56],
              ]
            ),
            gradFill([
              [0, '#E0F2FE'],
              [0.45, primary],
              [1, secondary],
            ]),
            stroke('#FFFFFF', 5),
            pathShape(
              'InnerFacet',
              [
                [0, 34],
                [22, 56],
                [0, 86],
                [-22, 56],
              ]
            ),
            fill('#BAE6FD', 60),
          ]),
        ]),
      ];
    }

    case 'fireworks': {
      const burstScale = kfVec([
        [0, [20, 20, 100]],
        [24, [118, 118, 100]],
        [52, [96, 96, 100]],
        [88, [122, 122, 100]],
        [130, [94, 94, 100]],
        [opFrames - 24, [115, 115, 100]],
        [opFrames, [40, 40, 100]],
      ]);
      const burstLayer = shapeLayer(
        20,
        'Fireworks Burst',
        opFrames,
        {
          ...hero,
          s: burstScale,
          r: kf1D([
            [0, 0],
            [opFrames, 90],
          ]),
        },
        [
          group('StarBurstOuter', [
            star('Rays12', 12, 128, 34, [0, 0]),
            gradFill([
              [0, '#FFFFFF'],
              [0.5, primary],
              [1, secondary],
            ]),
          ]),
          group('StarBurstInner', [
            star('Rays8', 8, 86, 26, [0, 0], 22),
            fill(accent, 95),
          ]),
          group('CenterFlare', [
            ellipse('Flare', 36, 36, [0, 0]),
            fill('#FFFFFF'),
          ]),
        ]
      );
      return [burstLayer];
    }

    case 'lamp': {
      return [
        shapeLayer(20, 'Magic Genie Lamp', opFrames, hero, [
          group('PedestalFoot', [
            rect('BaseFoot', 74, 22, 10, [-6, 68]),
            fill(secondary),
            stroke(accent, 4),
          ]),
          group('LampBody', [
            pathShape(
              'GenieVessel',
              [
                [-108, -16],
                [-46, 18],
                [56, 18],
                [88, -22],
                [56, 54],
                [-56, 54],
              ],
              [
                [0, 0],
                [-24, -18],
                [-20, 0],
                [-12, 18],
                [24, 0],
                [-26, 0],
              ],
              [
                [26, 10],
                [22, 0],
                [18, -18],
                [-14, 22],
                [-26, 0],
                [-24, -22],
              ]
            ),
            gradFill([
              [0, '#FFFBEB'],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke('#FFFBEB', 4),
          ]),
          group('LampHandle', [
            ellipse('HandleArc', 36, 44, [82, 8]),
            stroke(accent, 9),
          ]),
          group('SpoutFlame', [
            ellipse('Flame', 24, 34, [-110, -34]),
            fill('#38BDF8'),
            ellipse('FlameCore', 12, 20, [-110, -32]),
            fill('#FFFFFF'),
          ]),
        ]),
      ];
    }

    case 'ring': {
      return [
        shapeLayer(20, 'Diamond Ring', opFrames, hero, [
          group('RingBand', [
            ellipse('Band', 128, 128, [0, 28]),
            stroke('#E2E8F0', 18),
          ]),
          group('BandHighlight', [
            ellipse('BandTrim', 128, 128, [0, 28]),
            stroke(primary, 6),
          ]),
          group('SolitaireGem', [
            pathShape(
              'CrownGem',
              [
                [-42, -52],
                [-22, -82],
                [22, -82],
                [42, -52],
                [0, -14],
              ]
            ),
            gradFill([
              [0, '#FFFFFF'],
              [0.45, primary],
              [1, accent],
            ]),
            stroke('#FFFFFF', 4),
          ]),
        ]),
      ];
    }

    case 'crown': {
      return [
        shapeLayer(20, 'VIP Golden Crown', opFrames, hero, [
          group('CrownBody', [
            pathShape(
              'CrownPoints',
              [
                [-86, 48],
                [-102, -48],
                [-46, -6],
                [0, -78],
                [46, -6],
                [102, -48],
                [86, 48],
              ]
            ),
            gradFill([
              [0, '#FFFBEB'],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke('#FEF9C3', 5),
          ]),
          group('CrownBase', [
            rect('BaseBand', 176, 32, 12, [0, 62]),
            fill(secondary),
            stroke(accent, 4),
          ]),
          group('CrownJewels', [
            ellipse('OrbL', 18, 18, [-102, -54]),
            fill('#FEF08A'),
            ellipse('OrbC', 22, 22, [0, -84]),
            fill('#FEF08A'),
            ellipse('OrbR', 18, 18, [102, -54]),
            fill('#FEF08A'),
            pathShape(
              'CenterRuby',
              [
                [0, -24],
                [18, 0],
                [0, 24],
                [-18, 0],
              ]
            ),
            fill('#EF4444'),
            stroke('#FECACA', 3),
          ]),
        ]),
      ];
    }

    case 'cake': {
      return [
        shapeLayer(20, 'Royal Celebration Cake', opFrames, hero, [
          group('BottomTier', [
            rect('Tier1', 188, 56, 16, [0, 68]),
            gradFill([
              [0, '#FFF1F2'],
              [1, secondary],
            ]),
            stroke(accent, 4),
          ]),
          group('MidTier', [
            rect('Tier2', 142, 48, 14, [0, 18]),
            gradFill([
              [0, '#FFE4E6'],
              [1, primary],
            ]),
            stroke('#FFF1F2', 4),
          ]),
          group('TopTier', [
            rect('Tier3', 96, 40, 12, [0, -24]),
            fill('#FFFBEB'),
            stroke(accent, 4),
          ]),
          group('Candles', [
            rect('C1', 10, 32, 4, [-24, -58]),
            fill(accent),
            rect('C2', 10, 38, 4, [0, -62]),
            fill(primary),
            rect('C3', 10, 32, 4, [24, -58]),
            fill(accent),
            ellipse('F1', 12, 18, [-24, -82]),
            fill('#FEF08A'),
            ellipse('F2', 14, 22, [0, -88]),
            fill('#FFFFFF'),
            ellipse('F3', 12, 18, [24, -82]),
            fill('#FEF08A'),
          ]),
        ]),
      ];
    }

    case 'gazelle': {
      return [
        shapeLayer(20, 'Golden Gazelle', opFrames, hero, [
          group('Antlers', [
            pathShape(
              'Horns',
              [
                [26, -34],
                [14, -74],
                [38, -98],
              ],
              null,
              null,
              false
            ),
            stroke(accent, 8),
            pathShape(
              'Horn2',
              [
                [38, -32],
                [46, -68],
                [72, -88],
              ],
              null,
              null,
              false
            ),
            stroke(primary, 7),
          ]),
          group('GazelleBody', [
            pathShape(
              'Silhouette',
              [
                [-86, 46],
                [-52, -12],
                [18, -22],
                [46, -62],
                [76, -48],
                [56, -24],
                [44, 18],
                [64, 78],
                [44, 78],
                [24, 30],
                [-34, 30],
                [-54, 78],
                [-76, 78],
              ]
            ),
            gradFill([
              [0, '#FFFBEB'],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke('#FEF3C7', 4),
          ]),
          group('GroundStreak', [
            rect('Streak', 180, 10, 5, [0, 88]),
            fill(accent, 85),
          ]),
        ]),
      ];
    }

    case 'bugatti': {
      const wheelRot = kf1D([
        [0, 0],
        [opFrames, 720],
      ]);
      return [
        shapeLayer(20, 'Golden Bugatti', opFrames, hero, [
          group('SpeedStreaks', [
            rect('S1', 84, 7, 4, [-124, 18]),
            fill(accent, 85),
            rect('S2', 64, 6, 3, [-132, 36]),
            fill('#FFFFFF', 75),
          ]),
          group('CarChassis', [
            pathShape(
              'HyperBody',
              [
                [-124, 36],
                [-100, -10],
                [-44, -28],
                [-8, -54],
                [56, -54],
                [98, -16],
                [128, 6],
                [122, 36],
              ]
            ),
            gradFill([
              [0, '#FFFBEB'],
              [0.45, primary],
              [1, secondary],
            ]),
            stroke('#FFFBEB', 4),
          ]),
          group('CabinGlass', [
            pathShape(
              'Cabin',
              [
                [-34, -22],
                [-2, -46],
                [48, -46],
                [78, -20],
              ]
            ),
            fill('#0F172A'),
            stroke(accent, 3),
          ]),
          group('Headlight', [
            rect('Beam', 26, 10, 5, [114, 12]),
            fill('#FEF08A'),
          ]),
          group(
            'WheelFront',
            [
              ellipse('TireF', 50, 50, [68, 40]),
              fill('#0F172A'),
              stroke(accent, 5),
              star('RimF', 5, 16, 8, [68, 40]),
              fill(accent),
            ],
            { r: wheelRot }
          ),
          group(
            'WheelRear',
            [
              ellipse('TireR', 50, 50, [-68, 40]),
              fill('#0F172A'),
              stroke(accent, 5),
              star('RimR', 5, 16, 8, [-68, 40]),
              fill(accent),
            ],
            { r: wheelRot }
          ),
        ]),
      ];
    }

    case 'dragon': {
      return [
        shapeLayer(20, 'Cyber Imperial Dragon', opFrames, hero, [
          group('DragonWing', [
            pathShape(
              'Wing',
              [
                [-12, -16],
                [-96, -86],
                [-114, -22],
                [-62, -6],
                [-86, 36],
                [-20, 26],
              ]
            ),
            gradFill([
              [0, primary],
              [1, secondary],
            ]),
            stroke('#E0F2FE', 3.5),
          ]),
          group('DragonBody', [
            pathShape(
              'Serpent',
              [
                [-82, 74],
                [-46, 12],
                [-2, -52],
                [56, -74],
                [98, -46],
                [52, -26],
                [92, -6],
                [44, 24],
                [-14, 16],
                [-34, 74],
              ]
            ),
            gradFill([
              [0, '#E0F2FE'],
              [0.45, secondary],
              [1, primary],
            ]),
            stroke(primary, 4),
          ]),
          group('DragonEyeAndFlame', [
            ellipse('Eye', 14, 14, [48, -52]),
            fill('#FDE047'),
            star('Breath', 4, 24, 10, [114, -18]),
            fill(primary),
          ]),
        ]),
      ];
    }

    case 'jet': {
      return [
        shapeLayer(20, 'Emperor Private Jet', opFrames, hero, [
          group('Afterburner', [
            ellipse('JetTrail1', 64, 14, [-126, 16]),
            fill(accent, 90),
            ellipse('JetTrail2', 42, 10, [-132, 16]),
            fill('#FFFFFF'),
          ]),
          group('BackWing', [
            pathShape(
              'TailFin',
              [
                [-92, 6],
                [-116, -48],
                [-76, -42],
                [-44, 4],
              ]
            ),
            fill(secondary),
            stroke(accent, 3),
          ]),
          group('Fuselage', [
            pathShape(
              'PlaneBody',
              [
                [-108, 20],
                [-56, -6],
                [64, -14],
                [122, 6],
                [82, 26],
                [-86, 28],
              ]
            ),
            gradFill([
              [0, '#FFFFFF'],
              [0.6, '#CBD5E1'],
              [1, secondary],
            ]),
            stroke(accent, 4),
          ]),
          group('MainWing', [
            pathShape(
              'SweepWing',
              [
                [-18, 12],
                [-54, 72],
                [-12, 74],
                [38, 14],
              ]
            ),
            fill('#E2E8F0'),
            stroke(accent, 3),
          ]),
          group('Cockpit', [
            pathShape(
              'Glass',
              [
                [66, -10],
                [98, 2],
                [72, 6],
              ]
            ),
            fill('#0EA5E9'),
          ]),
        ]),
      ];
    }

    case 'yacht': {
      const waveSlide = kfVec([
        [0, [-12, 0]],
        [60, [14, 0]],
        [120, [-12, 0]],
        [180, [14, 0]],
        [opFrames, [0, 0]],
      ]);
      return [
        shapeLayer(20, 'Luxury Yacht', opFrames, hero, [
          group('UpperDeck', [
            pathShape(
              'Bridge',
              [
                [-52, -16],
                [-32, -52],
                [46, -52],
                [68, -16],
              ]
            ),
            fill('#FFFFFF'),
            stroke(primary, 4),
            rect('BridgeWin', 52, 14, 6, [10, -34]),
            fill('#0C4A6E'),
          ]),
          group('MidDeck', [
            pathShape(
              'Deck2',
              [
                [-82, 12],
                [-58, -18],
                [72, -18],
                [94, 12],
              ]
            ),
            fill('#F8FAFC'),
            stroke(secondary, 4),
          ]),
          group('Hull', [
            pathShape(
              'YachtHull',
              [
                [-116, 12],
                [118, 12],
                [90, 56],
                [-86, 56],
              ]
            ),
            gradFill([
              [0, '#FFFFFF'],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke('#065F46', 4),
            rect('GoldStripe', 176, 8, 4, [0, 30]),
            fill(accent),
          ]),
          group(
            'OceanWaves',
            [
              pathShape(
                'Waves',
                [
                  [-128, 72],
                  [-84, 60],
                  [-40, 72],
                  [4, 60],
                  [48, 72],
                  [92, 60],
                  [132, 72],
                ],
                null,
                null,
                false
              ),
              stroke('#38BDF8', 9),
            ],
            { p: waveSlide }
          ),
        ]),
      ];
    }

    case 'meteor':
    case 'galaxy': {
      const orbitRot = kf1D([
        [0, -24],
        [opFrames, 156],
      ]);
      const orbitLayer = shapeLayer(
        21,
        'Orbital Rings',
        opFrames,
        {
          ...hero,
          r: orbitRot,
        },
        [
          group('OrbitA', [
            ellipse('RingA', 240, 82, [0, 0]),
            stroke(accent, 9),
          ]),
          group('OrbitB', [
            ellipse('RingB', 196, 68, [0, 0]),
            stroke(primary, 6, 85),
          ]),
          group('OrbitMoon', [
            ellipse('Moon', 24, 24, [118, 0]),
            fill('#FFFFFF'),
          ]),
        ]
      );
      const coreLayer = shapeLayer(20, 'Celestial Core', opFrames, hero, [
        group('PlanetCore', [
          ellipse('Core', 112, 112, [0, 0]),
          gradFill(
            [
              [0, '#FFFFFF'],
              [0.45, primary],
              [1, secondary],
            ],
            [-40, -40],
            [40, 40],
            true
          ),
          stroke('#FFFFFF', 5),
        ]),
      ]);
      return [coreLayer, orbitLayer];
    }

    case 'palace': {
      return [
        shapeLayer(20, 'Royal Palace', opFrames, hero, [
          group('SideTowers', [
            rect('TowerL', 36, 92, 6, [-78, 22]),
            fill('#FEF3C7'),
            stroke(secondary, 4),
            rect('TowerR', 36, 92, 6, [78, 22]),
            fill('#FEF3C7'),
            stroke(secondary, 4),
            pathShape('DomeL', [[-98, -24], [-78, -58], [-58, -24]]),
            fill(primary),
            pathShape('DomeR', [[58, -24], [78, -58], [98, -24]]),
            fill(primary),
          ]),
          group('CenterHall', [
            rect('Hall', 120, 86, 8, [0, 26]),
            gradFill([
              [0, '#FFFFFF'],
              [1, '#E0E7FF'],
            ]),
            stroke(secondary, 5),
            pathShape(
              'GrandDome',
              [
                [-46, -16],
                [0, -96],
                [46, -16],
              ],
              [
                [0, 0],
                [-32, 0],
                [0, 0],
              ],
              [
                [0, -44],
                [32, 0],
                [0, 0],
              ]
            ),
            gradFill([
              [0, '#FEF08A'],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke('#FFFBEB', 4),
          ]),
          group('PortalAndPlinth', [
            pathShape('ArchDoor', [[-20, 70], [-20, 32], [0, 14], [20, 32], [20, 70]]),
            fill('#312E81'),
            rect('GoldPlinth', 206, 20, 10, [0, 78]),
            fill(accent),
          ]),
        ]),
      ];
    }

    case 'throne': {
      return [
        shapeLayer(20, 'Sovereign Golden Throne', opFrames, hero, [
          group('ThroneBack', [
            pathShape(
              'Backrest',
              [
                [-64, 66],
                [-64, -56],
                [0, -104],
                [64, -56],
                [64, 66],
              ]
            ),
            gradFill([
              [0, '#B91C1C'],
              [1, '#7F1D1D'],
            ]),
            stroke(accent, 9),
          ]),
          group('ArmRests', [
            rect('ArmL', 26, 62, 10, [-74, 34]),
            fill(accent),
            stroke('#78350F', 3),
            rect('ArmR', 26, 62, 10, [74, 34]),
            fill(accent),
            stroke('#78350F', 3),
            rect('SeatCushion', 136, 36, 10, [0, 48]),
            fill(primary),
            stroke(accent, 4),
          ]),
          group('ThroneCrest', [
            ellipse('CrestGem', 28, 28, [0, -56]),
            fill('#EF4444'),
            stroke('#FDE68A', 4),
            star('TopFinial', 4, 20, 9, [0, -112]),
            fill('#FEF08A'),
          ]),
        ]),
      ];
    }

    default:
      return [
        shapeLayer(20, 'Gift Centerpiece', opFrames, hero, [
          group('DefaultStar', [
            star('Emblem', 6, 86, 46, [0, 0]),
            gradFill([
              [0, '#FFFFFF'],
              [0.5, primary],
              [1, secondary],
            ]),
            stroke(accent, 5),
          ]),
        ]),
      ];
  }
}

// ---------------------------------------------------------------------------
// Complete 37-Gift Lottie Catalog Definition
// ---------------------------------------------------------------------------
const LOTTIE_GIFTS = [
  // Small gifts (<100) -> 3.0s (180 frames)
  { slug: 'rose', name: 'Rose', tier: 'small', seconds: 3.0, theme: 'rose', primary: '#F43F5E', secondary: '#9F1239', accent: '#FDE047', sparkles: 6 },
  { slug: 'famo-espresso', name: 'Arabic Coffee', tier: 'small', seconds: 3.0, theme: 'coffee', primary: '#F59E0B', secondary: '#92400E', accent: '#FDE68A', sparkles: 6 },
  { slug: 'famo-velvet-tulip', name: 'Velvet Tulip', tier: 'small', seconds: 3.0, theme: 'tulip', primary: '#FB7185', secondary: '#BE123C', accent: '#FDE047', sparkles: 6 },
  { slug: 'famo-sparkle-heart', name: 'Sparkle Heart', tier: 'small', seconds: 3.0, theme: 'heart', primary: '#F472B6', secondary: '#DB2777', accent: '#FDE047', sparkles: 7 },
  { slug: 'famo-gold-butterfly', name: 'Golden Butterfly', tier: 'small', seconds: 3.0, theme: 'butterfly', primary: '#FBBF24', secondary: '#B45309', accent: '#FEF08A', sparkles: 7 },
  { slug: 'famo-swiss-choc', name: 'Luxury Chocolate', tier: 'small', seconds: 3.0, theme: 'chocolate', primary: '#F59E0B', secondary: '#78350F', accent: '#FDE68A', sparkles: 6 },
  { slug: 'famo-star-wand', name: 'Starlight Wand', tier: 'small', seconds: 3.0, theme: 'wand', primary: '#A855F7', secondary: '#6D28D9', accent: '#FDE047', sparkles: 8 },
  { slug: 'famo-oud-perfume', name: 'Royal Oud Perfume', tier: 'small', seconds: 3.0, theme: 'perfume', primary: '#F59E0B', secondary: '#78350F', accent: '#FDE68A', sparkles: 7 },
  { slug: 'famo-love-letter', name: 'Golden Love Note', tier: 'small', seconds: 3.0, theme: 'love-letter', primary: '#F43F5E', secondary: '#9F1239', accent: '#FDE047', sparkles: 6 },
  { slug: 'famo-crystal-feather', name: 'Crystal Feather', tier: 'small', seconds: 3.0, theme: 'feather', primary: '#38BDF8', secondary: '#0284C7', accent: '#E0F2FE', sparkles: 7 },
  { slug: 'famo-moon-lantern', name: 'Crescent Lantern', tier: 'small', seconds: 3.0, theme: 'lantern', primary: '#FBBF24', secondary: '#92400E', accent: '#FEF08A', sparkles: 7 },

  // Medium gifts (100-999 + VIP Velvet Bouquet) -> 3.5s-4.0s (210-240 frames)
  { slug: 'vip-velvet-bouquet', name: 'VIP Velvet Bouquet', tier: 'medium', seconds: 3.5, theme: 'bouquet', primary: '#FB7185', secondary: '#7E22CE', accent: '#FDE047', sparkles: 9 },
  { slug: 'famo-royal-bouquet', name: 'Imperial Rose Bouquet', tier: 'medium', seconds: 3.5, theme: 'bouquet', primary: '#F43F5E', secondary: '#9F1239', accent: '#FDE047', sparkles: 8 },
  { slug: 'famo-neon-headphones', name: 'Neon DJ Headphones', tier: 'medium', seconds: 3.5, theme: 'headphones', primary: '#22D3EE', secondary: '#9333EA', accent: '#EC4899', sparkles: 8 },
  { slug: 'famo-lucky-chest', name: 'Lucky Treasure Chest', tier: 'medium', seconds: 3.5, theme: 'chest', primary: '#FBBF24', secondary: '#92400E', accent: '#FDE047', sparkles: 9 },
  { slug: 'famo-music-box', name: 'Crystal Music Box', tier: 'medium', seconds: 3.5, theme: 'music-box', primary: '#60A5FA', secondary: '#1D4ED8', accent: '#BAE6FD', sparkles: 8 },
  { slug: 'famo-shooting-star', name: 'Twin Shooting Stars', tier: 'medium', seconds: 3.5, theme: 'shooting-star', primary: '#818CF8', secondary: '#4F46E5', accent: '#FDE047', sparkles: 9 },
  { slug: 'famo-golden-mic', name: '24K Golden Mic', tier: 'medium', seconds: 3.8, theme: 'golden-mic', primary: '#FBBF24', secondary: '#B45309', accent: '#FEF08A', sparkles: 9 },
  { slug: 'famo-sapphire-necklace', name: 'Sapphire Necklace', tier: 'medium', seconds: 3.8, theme: 'necklace', primary: '#38BDF8', secondary: '#0369A1', accent: '#E0F2FE', sparkles: 9 },
  { slug: 'famo-fireworks-symph', name: 'Neon Fireworks', tier: 'medium', seconds: 4.0, theme: 'fireworks', primary: '#EC4899', secondary: '#8B5CF6', accent: '#FDE047', sparkles: 10 },
  { slug: 'famo-lucky-lamp', name: 'Magic Genie Lamp', tier: 'medium', seconds: 4.0, theme: 'lamp', primary: '#F59E0B', secondary: '#92400E', accent: '#38BDF8', sparkles: 9 },
  { slug: 'famo-platinum-ring', name: 'Platinum Diamond Ring', tier: 'medium', seconds: 4.0, theme: 'ring', primary: '#7DD3FC', secondary: '#0284C7', accent: '#FFFFFF', sparkles: 10 },

  // Grand / VIP fallback gifts (>=1000) -> 4.0s (240 frames)
  { slug: 'royal-cake', name: 'Royal Cake', tier: 'grand', seconds: 4.0, theme: 'cake', primary: '#FB7185', secondary: '#DB2777', accent: '#FBBF24', sparkles: 11 },
  { slug: 'golden-gazelle', name: 'Golden Gazelle', tier: 'grand', seconds: 4.0, theme: 'gazelle', primary: '#FBBF24', secondary: '#92400E', accent: '#FEF08A', sparkles: 11 },
  { slug: 'vip-golden-crown', name: 'VIP Golden Crown', tier: 'grand', seconds: 4.0, theme: 'crown', primary: '#FBBF24', secondary: '#B45309', accent: '#FEF08A', sparkles: 11 },
  { slug: 'vip-emerald-yacht', name: 'VIP Emerald Yacht', tier: 'grand', seconds: 4.0, theme: 'yacht', primary: '#34D399', secondary: '#047857', accent: '#FBBF24', sparkles: 11 },
  { slug: 'vip-celestial-palace', name: 'VIP Celestial Palace', tier: 'grand', seconds: 4.0, theme: 'palace', primary: '#818CF8', secondary: '#4F46E5', accent: '#FBBF24', sparkles: 12 },
  { slug: 'famo-gold-bugatti', name: 'Golden Bugatti', tier: 'grand', seconds: 4.0, theme: 'bugatti', primary: '#FBBF24', secondary: '#92400E', accent: '#FEF08A', sparkles: 10 },
  { slug: 'famo-golden-phoenix', name: 'Phoenix Rebirth', tier: 'grand', seconds: 4.0, theme: 'phoenix', primary: '#FB923C', secondary: '#C2410C', accent: '#FEF08A', sparkles: 12 },
  { slug: 'famo-cyber-dragon', name: 'Cyber Imperial Dragon', tier: 'grand', seconds: 4.0, theme: 'dragon', primary: '#22D3EE', secondary: '#7C3AED', accent: '#FDE047', sparkles: 11 },
  { slug: 'famo-emperor-jet', name: 'Emperor Private Jet', tier: 'grand', seconds: 4.0, theme: 'jet', primary: '#E2E8F0', secondary: '#475569', accent: '#F59E0B', sparkles: 10 },
  { slug: 'famo-diamond-pegasus', name: 'Diamond Pegasus', tier: 'grand', seconds: 4.0, theme: 'pegasus', primary: '#93C5FD', secondary: '#1D4ED8', accent: '#FFFFFF', sparkles: 12 },
  { slug: 'famo-super-yacht', name: 'Imperial Super Yacht', tier: 'grand', seconds: 4.0, theme: 'yacht', primary: '#38BDF8', secondary: '#0369A1', accent: '#FBBF24', sparkles: 11 },
  { slug: 'famo-galaxy-meteor', name: 'Celestial Meteor', tier: 'grand', seconds: 4.0, theme: 'meteor', primary: '#C084FC', secondary: '#6D28D9', accent: '#38BDF8', sparkles: 12 },
  { slug: 'famo-royal-palace', name: 'Royal Crystal Palace', tier: 'grand', seconds: 4.0, theme: 'palace', primary: '#FBBF24', secondary: '#B45309', accent: '#FEF08A', sparkles: 12 },
  { slug: 'famo-imperial-throne', name: 'Sovereign Throne', tier: 'grand', seconds: 4.0, theme: 'throne', primary: '#EF4444', secondary: '#78350F', accent: '#FBBF24', sparkles: 12 },
  { slug: 'famo-universe-galaxy', name: 'Famo Sovereign Galaxy', tier: 'grand', seconds: 4.0, theme: 'galaxy', primary: '#38BDF8', secondary: '#312E81', accent: '#FDE047', sparkles: 12 },
];

function buildLottie(spec) {
  const opFrames = Math.round(spec.seconds * FPS);
  const backdrop = buildBackdropLayers(1, opFrames, spec.primary, spec.secondary, spec.accent, spec.tier);
  const center = buildThemeLayers(spec.theme, spec, opFrames);
  const sparkles = buildSparkleLayers(40, opFrames, spec.accent, spec.primary, spec.sparkles);

  // Bodymovin renders layers top-to-bottom (first item in array is on top)
  const layers = [...sparkles, ...center, ...backdrop];

  return {
    v: '5.7.4',
    fr: FPS,
    ip: 0,
    op: opFrames,
    w: SIZE,
    h: SIZE,
    nm: spec.slug,
    ddd: 0,
    assets: [],
    layers,
  };
}

function validateLottie(doc, fileName) {
  if (doc.v !== '5.7.4') throw new Error(`${fileName}: invalid version ${doc.v}`);
  if (doc.w !== 512 || doc.h !== 512) throw new Error(`${fileName}: invalid dimensions`);
  if (!Array.isArray(doc.layers) || doc.layers.length < 4) {
    throw new Error(`${fileName}: expected >= 4 layers`);
  }
  const serialized = JSON.stringify(doc);
  if (serialized.includes('NaN') || serialized.includes('null')) {
    throw new Error(`${fileName}: contains NaN or null`);
  }
  const reparsed = JSON.parse(serialized);
  if (!reparsed.layers.every((l) => l.ty === 4 && Array.isArray(l.shapes) && l.shapes.length > 0)) {
    throw new Error(`${fileName}: invalid shape layer structure`);
  }
}

function main() {
  for (const spec of LOTTIE_GIFTS) {
    const doc = buildLottie(spec);
    validateLottie(doc, `${spec.slug}.json`);
    const outPath = path.join(OUT_DIR, `${spec.slug}.json`);
    fs.writeFileSync(outPath, JSON.stringify(doc), 'utf8');
  }
  console.log(`Generated & validated ${LOTTIE_GIFTS.length} Bodymovin 5.7.4 Lottie JSON files in ${OUT_DIR}`);
}

main();

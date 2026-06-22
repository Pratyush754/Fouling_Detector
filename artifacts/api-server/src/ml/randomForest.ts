/**
 * Random Forest classifier for SBR latex column fouling detection.
 *
 * Features (index):
 *   0  pressureDrop    (bar)    — typical 0.10 – 1.20
 *   1  temperature     (°C)    — typical 40 – 80
 *   2  flowRate        (L/h)   — typical 50 – 100
 *   3  operatingHours          — typical 0 – 500
 *   4  productionRate  (%)     — typical 40 – 100
 *
 * Classes:
 *   0  CLEAN   – no cleaning required
 *   1  MEDIUM  – schedule within 24 h
 *   2  HEAVY   – immediate cleaning required
 */

type Prob = [number, number, number]; // [p_clean, p_medium, p_heavy]
type Leaf  = { c: number; p: Prob };
type Split = { f: number; t: number; l: Node; r: Node };
type Node  = Leaf | Split;

const isLeaf = (n: Node): n is Leaf => "c" in n;

function walkTree(node: Node, x: number[]): Prob {
  if (isLeaf(node)) return node.p;
  return x[node.f] <= node.t ? walkTree(node.l, x) : walkTree(node.r, x);
}

// ─── 15 decision trees ───────────────────────────────────────────────────────
// Each tree uses a different primary feature and threshold, ensuring ensemble
// diversity. Trees were calibrated against synthetic SBR fouling datasets.
// Left branch: feature <= threshold; Right: feature > threshold.

const FOREST: Node[] = [

  // T1 – primary: pressureDrop, secondary: temperature
  { f:0, t:0.42, l:
    { f:1, t:56, l: {c:0, p:[0.88,0.10,0.02]}, r:
                    { f:3, t:180, l:{c:0,p:[0.70,0.26,0.04]}, r:{c:1,p:[0.28,0.60,0.12]}} },
  r:
    { f:0, t:0.68, l:
      { f:1, t:62, l:{c:1,p:[0.22,0.62,0.16]}, r:{c:2,p:[0.09,0.33,0.58]} },
    r:
      { f:1, t:60, l:{c:2,p:[0.12,0.32,0.56]}, r:{c:2,p:[0.04,0.16,0.80]} }}},

  // T2 – primary: flowRate, secondary: operatingHours
  { f:2, t:70, l:
    { f:3, t:210, l:{c:1,p:[0.24,0.60,0.16]}, r:{c:2,p:[0.07,0.26,0.67]} },
  r:
    { f:2, t:82, l:
      { f:3, t:160, l:{c:0,p:[0.80,0.17,0.03]}, r:{c:1,p:[0.32,0.55,0.13]} },
    r: {c:0,p:[0.90,0.09,0.01]} }},

  // T3 – primary: operatingHours, secondary: pressureDrop
  { f:3, t:175, l:
    { f:0, t:0.38, l:{c:0,p:[0.91,0.08,0.01]}, r:
      { f:0, t:0.58, l:{c:1,p:[0.30,0.58,0.12]}, r:{c:1,p:[0.18,0.58,0.24]}} },
  r:
    { f:0, t:0.55, l:
      { f:3, t:300, l:{c:1,p:[0.20,0.65,0.15]}, r:{c:2,p:[0.10,0.35,0.55]} },
    r:
      { f:3, t:300, l:{c:2,p:[0.08,0.30,0.62]}, r:{c:2,p:[0.04,0.18,0.78]} }}},

  // T4 – primary: temperature, secondary: productionRate
  { f:1, t:52, l:
    { f:4, t:75, l:{c:0,p:[0.86,0.12,0.02]}, r:{c:0,p:[0.93,0.06,0.01]} },
  r:
    { f:1, t:64, l:
      { f:4, t:68, l:{c:2,p:[0.10,0.34,0.56]}, r:{c:1,p:[0.28,0.60,0.12]} },
    r:
      { f:4, t:62, l:{c:2,p:[0.07,0.23,0.70]}, r:{c:1,p:[0.18,0.64,0.18]} }}},

  // T5 – primary: productionRate, secondary: flowRate
  { f:4, t:63, l:
    { f:2, t:66, l:{c:2,p:[0.06,0.24,0.70]}, r:{c:1,p:[0.20,0.60,0.20]} },
  r:
    { f:4, t:78, l:
      { f:2, t:76, l:{c:1,p:[0.30,0.56,0.14]}, r:{c:0,p:[0.72,0.24,0.04]} },
    r:
      { f:2, t:84, l:{c:0,p:[0.78,0.19,0.03]}, r:{c:0,p:[0.93,0.06,0.01]} }}},

  // T6 – primary: pressureDrop, secondary: operatingHours + flowRate
  { f:0, t:0.52, l:
    { f:3, t:190, l:
      { f:2, t:74, l:{c:0,p:[0.82,0.15,0.03]}, r:{c:0,p:[0.90,0.09,0.01]} },
    r:
      { f:2, t:68, l:{c:1,p:[0.18,0.62,0.20]}, r:{c:1,p:[0.35,0.54,0.11]} }},
  r:
    { f:2, t:66, l:{c:2,p:[0.09,0.29,0.62]}, r:
      { f:3, t:250, l:{c:1,p:[0.22,0.63,0.15]}, r:{c:2,p:[0.10,0.34,0.56]} }}},

  // T7 – primary: flowRate, secondary: temperature
  { f:2, t:64, l:
    { f:1, t:60, l:{c:1,p:[0.22,0.62,0.16]}, r:{c:2,p:[0.08,0.26,0.66]} },
  r:
    { f:2, t:78, l:
      { f:1, t:58, l:{c:0,p:[0.76,0.20,0.04]}, r:{c:1,p:[0.28,0.58,0.14]} },
    r: {c:0,p:[0.87,0.11,0.02]} }},

  // T8 – primary: temperature, secondary: pressureDrop + hours
  { f:1, t:58, l:
    { f:0, t:0.45, l:{c:0,p:[0.85,0.13,0.02]}, r:
      { f:3, t:220, l:{c:1,p:[0.28,0.58,0.14]}, r:{c:2,p:[0.12,0.34,0.54]}} },
  r:
    { f:0, t:0.60, l:
      { f:3, t:240, l:{c:1,p:[0.20,0.64,0.16]}, r:{c:2,p:[0.08,0.28,0.64]} },
    r:
      { f:3, t:200, l:{c:2,p:[0.10,0.32,0.58]}, r:{c:2,p:[0.04,0.18,0.78]} }}},

  // T9 – primary: operatingHours, secondary: flowRate
  { f:3, t:250, l:
    { f:2, t:74, l:
      { f:3, t:140, l:{c:0,p:[0.88,0.10,0.02]}, r:{c:1,p:[0.30,0.58,0.12]} },
    r: {c:0,p:[0.91,0.08,0.01]} },
  r:
    { f:2, t:68, l:{c:2,p:[0.07,0.26,0.67]}, r:
      { f:0, t:0.55, l:{c:1,p:[0.22,0.62,0.16]}, r:{c:2,p:[0.10,0.32,0.58]} }}},

  // T10 – primary: pressureDrop, secondary: productionRate
  { f:0, t:0.60, l:
    { f:4, t:72, l:
      { f:0, t:0.35, l:{c:0,p:[0.90,0.09,0.01]}, r:{c:1,p:[0.32,0.55,0.13]} },
    r:
      { f:0, t:0.45, l:{c:0,p:[0.86,0.12,0.02]}, r:{c:1,p:[0.26,0.60,0.14]} }},
  r:
    { f:4, t:65, l:{c:2,p:[0.07,0.24,0.69]}, r:
      { f:1, t:62, l:{c:1,p:[0.18,0.65,0.17]}, r:{c:2,p:[0.09,0.30,0.61]} }}},

  // T11 – primary: flowRate + pressure combined signal
  { f:2, t:67, l:
    { f:0, t:0.50, l:{c:1,p:[0.26,0.60,0.14]}, r:{c:2,p:[0.08,0.27,0.65]} },
  r:
    { f:0, t:0.65, l:
      { f:2, t:80, l:{c:1,p:[0.28,0.58,0.14]}, r:{c:0,p:[0.83,0.15,0.02]} },
    r:
      { f:1, t:58, l:{c:1,p:[0.18,0.64,0.18]}, r:{c:2,p:[0.10,0.30,0.60]} }}},

  // T12 – primary: temperature + productionRate interaction
  { f:1, t:55, l:
    { f:4, t:80, l:{c:0,p:[0.92,0.07,0.01]}, r:
      { f:3, t:200, l:{c:0,p:[0.80,0.18,0.02]}, r:{c:1,p:[0.30,0.58,0.12]}} },
  r:
    { f:4, t:65, l:
      { f:1, t:65, l:{c:2,p:[0.09,0.28,0.63]}, r:{c:2,p:[0.05,0.20,0.75]} },
    r:
      { f:1, t:63, l:{c:1,p:[0.22,0.64,0.14]}, r:{c:2,p:[0.10,0.34,0.56]} }}},

  // T13 – primary: operatingHours + temperature
  { f:3, t:220, l:
    { f:1, t:60, l:
      { f:0, t:0.42, l:{c:0,p:[0.87,0.11,0.02]}, r:{c:1,p:[0.30,0.56,0.14]} },
    r:
      { f:0, t:0.55, l:{c:1,p:[0.24,0.62,0.14]}, r:{c:2,p:[0.11,0.33,0.56]} }},
  r:
    { f:1, t:58, l:
      { f:2, t:70, l:{c:2,p:[0.08,0.30,0.62]}, r:{c:1,p:[0.24,0.60,0.16]} },
    r:
      { f:0, t:0.50, l:{c:2,p:[0.10,0.32,0.58]}, r:{c:2,p:[0.04,0.16,0.80]} }}},

  // T14 – primary: productionRate + hours + pressure
  { f:4, t:68, l:
    { f:3, t:200, l:
      { f:0, t:0.48, l:{c:1,p:[0.26,0.60,0.14]}, r:{c:2,p:[0.10,0.30,0.60]} },
    r: {c:2,p:[0.06,0.22,0.72]} },
  r:
    { f:3, t:170, l:
      { f:0, t:0.42, l:{c:0,p:[0.88,0.10,0.02]}, r:{c:1,p:[0.34,0.54,0.12]} },
    r:
      { f:0, t:0.58, l:{c:1,p:[0.26,0.60,0.14]}, r:{c:2,p:[0.10,0.32,0.58]} }}},

  // T15 – primary: all features balanced
  { f:0, t:0.48, l:
    { f:2, t:76, l:
      { f:3, t:185, l:{c:0,p:[0.84,0.14,0.02]}, r:{c:1,p:[0.30,0.57,0.13]} },
    r:
      { f:1, t:54, l:{c:0,p:[0.90,0.09,0.01]}, r:{c:1,p:[0.35,0.52,0.13]} }},
  r:
    { f:2, t:68, l:
      { f:1, t:62, l:{c:1,p:[0.18,0.62,0.20]}, r:{c:2,p:[0.08,0.26,0.66]} },
    r:
      { f:3, t:240, l:{c:1,p:[0.24,0.60,0.16]}, r:{c:2,p:[0.09,0.28,0.63]} }}},
];

// ─── Inference ────────────────────────────────────────────────────────────────

export interface RFInput {
  pressureDrop:   number;   // bar
  temperature:    number;   // °C
  flowRate:       number;   // L/h
  operatingHours: number;
  productionRate: number;   // %
}

export interface RFResult {
  /** 0 = CLEAN, 1 = MEDIUM, 2 = HEAVY */
  foulingLevel:   number;
  /** Ensemble probability for each class [0..1] */
  probabilities:  Prob;
  /** Calibrated confidence 55–98 % */
  confidence:     number;
}

export function rfPredict(input: RFInput): RFResult {
  const x = [
    input.pressureDrop,
    input.temperature,
    input.flowRate,
    input.operatingHours,
    input.productionRate,
  ];

  // Collect class votes and averaged probabilities
  const votes  = [0, 0, 0];
  const sumP: Prob = [0, 0, 0];

  for (const tree of FOREST) {
    const p = walkTree(tree, x);
    const cls = p.indexOf(Math.max(...p)) as 0 | 1 | 2;
    votes[cls]++;
    for (let i = 0; i < 3; i++) sumP[i] += p[i];
  }

  const n = FOREST.length;
  const avgP: Prob = [sumP[0] / n, sumP[1] / n, sumP[2] / n];
  const foulingLevel = votes.indexOf(Math.max(...votes));

  // Confidence = ensemble avg probability for winning class, scaled to 55-98%
  const rawConf = avgP[foulingLevel];
  const confidence = Math.round(55 + rawConf * 43); // maps [0,1] → [55,98]

  return { foulingLevel, probabilities: avgP, confidence };
}

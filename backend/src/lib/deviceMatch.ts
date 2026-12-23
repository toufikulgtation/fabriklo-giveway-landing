/**
 * Hardware-signal device matching (one device = one registration).
 *
 * A website cannot read a true hardware identifier (IMEI, MAC, serial), and
 * each browser is isolated, so the open-source browser fingerprint changes
 * when the same person switches Chrome -> Edge. Instead the frontend sends
 * hardware-bound signals that stay the same across browsers on one machine
 * (GPU, screen, CPU cores, fonts, canvas/audio rendering traits, timezone…).
 * We compare a new registration's signals against stored ones and compute a
 * weighted similarity score (0-100):
 *
 *   score >= 85  -> treated as the same device: registration is blocked
 *                   before OTP with the normal "already registered" reply.
 *   70 <= score < 85 -> allowed, but flagged `possible_same_device` in
 *                   riskFlags so an admin can review before the draw.
 *   score < 70   -> treated as a different device.
 *
 * Honest limits: this is probabilistic. Two identical office PCs / the same
 * phone model can produce very similar signals (false positive), and a
 * determined user with signal-spoofing tools can evade it. It reliably
 * catches casual duplicates: browser change, incognito, cookie clearing,
 * and SIM/number change on the same device.
 */

export interface DeviceSignals {
  webglVendor?: string | null;
  webglRenderer?: string | null;
  webglMaxTextureSize?: number | null;
  canvasHash?: string | null;
  audioHash?: string | null;
  fontsHash?: string | null;
  screenWidth?: number | null;
  screenHeight?: number | null;
  colorDepth?: number | null;
  pixelRatio?: number | null;
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
  timezone?: string | null;
  timezoneOffset?: number | null;
  languages?: string[] | null;
  platform?: string | null;
  maxTouchPoints?: number | null;
}

export const DEVICE_MATCH_BLOCK_SCORE = 85;
export const DEVICE_MATCH_FLAG_SCORE = 70;

/** Minimum total weight of comparable signals before a block is allowed. */
const MIN_COMPARABLE_WEIGHT_FOR_BLOCK = 60;

function norm(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** 1 when equal, partial credit for one string containing the other. */
function stringSimilarity(a: string | null | undefined, b: string | null | undefined): number | null {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return null;
  if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) return 0.7;
  // Token overlap (e.g. GPU strings that differ only in driver suffix).
  const xt = new Set(x.split(/[^a-z0-9]+/).filter(Boolean));
  const yt = new Set(y.split(/[^a-z0-9]+/).filter(Boolean));
  if (xt.size === 0 || yt.size === 0) return 0;
  let shared = 0;
  for (const t of xt) if (yt.has(t)) shared++;
  const jaccard = shared / (xt.size + yt.size - shared);
  return jaccard >= 0.6 ? 0.6 : 0;
}

/**
 * GPU renderer strings differ by browser wrapper, not by hardware:
 * Chrome/Edge report "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11…)"
 * while Firefox reports "Intel(R) UHD Graphics 620". Strip the wrapper and
 * driver noise, then compare the remaining model tokens.
 */
function gpuCoreTokens(value: string | null | undefined): Set<string> {
  const cleaned = norm(value)
    .replace(/angle|direct3d\d*|d3d\d+|vs_\d+_\d+|ps_\d+_\d+|opengl|vulkan|metal|google inc\.?|\(r\)|\(tm\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ");
  return new Set(cleaned.split(" ").filter((t) => t.length > 1));
}

function gpuSimilarity(a: string | null | undefined, b: string | null | undefined): number | null {
  if (!norm(a) || !norm(b)) return null;
  const x = gpuCoreTokens(a);
  const y = gpuCoreTokens(b);
  if (x.size === 0 || y.size === 0) return stringSimilarity(a, b);
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  const containment = shared / Math.min(x.size, y.size);
  if (containment >= 0.99) return 1;
  if (containment >= 0.75) return 0.85;
  if (containment >= 0.5) return 0.5;
  return 0;
}

/** OS platform aliases reported differently per browser (Win32 vs Windows). */
function platformSimilarity(a: string | null | undefined, b: string | null | undefined): number | null {
  const canon = (v: string | null | undefined) => {
    const s = norm(v);
    if (!s) return "";
    if (s.startsWith("win")) return "windows";
    if (s.startsWith("mac")) return "macos";
    if (s.includes("android")) return "android";
    if (s.includes("iphone") || s.includes("ipad") || s.includes("ios")) return "ios";
    if (s.startsWith("linux")) return "linux";
    return s;
  };
  const x = canon(a);
  const y = canon(b);
  if (!x || !y) return null;
  return x === y ? 1 : 0;
}

function exact<T>(a: T | null | undefined, b: T | null | undefined): number | null {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  return a === b ? 1 : 0;
}

function nearNumber(a: number | null | undefined, b: number | null | undefined, tolerance: number): number | null {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  return Math.abs(a - b) <= tolerance ? 1 : 0;
}

/** Screen geometry; a rotated phone (w/h swapped) still counts as a match. */
function screenSimilarity(a: DeviceSignals, b: DeviceSignals): number | null {
  if (!a.screenWidth || !a.screenHeight || !b.screenWidth || !b.screenHeight) return null;
  const same = a.screenWidth === b.screenWidth && a.screenHeight === b.screenHeight;
  const swapped = a.screenWidth === b.screenHeight && a.screenHeight === b.screenWidth;
  let score = same ? 1 : swapped ? 0.9 : 0;
  if (score > 0 && a.colorDepth && b.colorDepth && a.colorDepth !== b.colorDepth) score *= 0.8;
  return score;
}

function languageSimilarity(a: string[] | null | undefined, b: string[] | null | undefined): number | null {
  if (!a?.length || !b?.length) return null;
  const primary = (list: string[]) => norm(list[0]).split("-")[0];
  if (primary(a) !== primary(b)) return 0;
  const setA = new Set(a.map(norm));
  const setB = new Set(b.map(norm));
  let shared = 0;
  for (const l of setA) if (setB.has(l)) shared++;
  return shared === Math.max(setA.size, setB.size) ? 1 : 0.7;
}

interface WeightedSignal {
  weight: number;
  similarity: number | null;
}

/**
 * Weighted similarity between two signal sets, 0-100.
 * Signals missing on either side are excluded and the remaining weights are
 * renormalised, so e.g. Firefox (no deviceMemory) is not penalised. If too
 * little comparable weight exists, the score is capped below the block
 * threshold so thin data can flag but never hard-block.
 */
export function scoreDeviceSignals(a: DeviceSignals, b: DeviceSignals): number {
  const signals: WeightedSignal[] = [
    { weight: 26, similarity: gpuSimilarity(a.webglRenderer, b.webglRenderer) },
    { weight: 4, similarity: stringSimilarity(a.webglVendor, b.webglVendor) },
    { weight: 3, similarity: exact(a.webglMaxTextureSize, b.webglMaxTextureSize) },
    // Canvas/audio rendering can differ between browser engines on the same
    // hardware, so they carry less weight than GPU/screen/fonts.
    { weight: 10, similarity: exact(a.canvasHash, b.canvasHash) },
    { weight: 6, similarity: exact(a.audioHash, b.audioHash) },
    { weight: 10, similarity: exact(a.fontsHash, b.fontsHash) },
    { weight: 12, similarity: screenSimilarity(a, b) },
    { weight: 6, similarity: exact(a.hardwareConcurrency, b.hardwareConcurrency) },
    { weight: 4, similarity: exact(a.deviceMemory, b.deviceMemory) },
    { weight: 5, similarity: exact(a.timezone, b.timezone) },
    { weight: 2, similarity: exact(a.timezoneOffset, b.timezoneOffset) },
    { weight: 4, similarity: languageSimilarity(a.languages, b.languages) },
    { weight: 3, similarity: platformSimilarity(a.platform, b.platform) },
    { weight: 2, similarity: nearNumber(a.maxTouchPoints, b.maxTouchPoints, 0) },
    { weight: 1, similarity: nearNumber(a.pixelRatio, b.pixelRatio, 0.01) },
  ];

  let earned = 0;
  let comparable = 0;
  for (const s of signals) {
    if (s.similarity === null) continue;
    comparable += s.weight;
    earned += s.weight * s.similarity;
  }
  if (comparable === 0) return 0;
  let score = Math.round((earned / comparable) * 100);
  if (comparable < MIN_COMPARABLE_WEIGHT_FOR_BLOCK) {
    score = Math.min(score, DEVICE_MATCH_BLOCK_SCORE - 1);
  }
  return score;
}

export interface DeviceMatchCandidate {
  id: number;
  deviceSignals: unknown;
}

/** Highest score against any candidate; 0 when there is nothing to compare. */
export function bestDeviceMatchScore(signals: DeviceSignals, candidates: DeviceMatchCandidate[]): number {
  let best = 0;
  for (const candidate of candidates) {
    if (!candidate.deviceSignals || typeof candidate.deviceSignals !== "object") continue;
    const score = scoreDeviceSignals(signals, candidate.deviceSignals as DeviceSignals);
    if (score > best) best = score;
    if (best >= 100) break;
  }
  return best;
}

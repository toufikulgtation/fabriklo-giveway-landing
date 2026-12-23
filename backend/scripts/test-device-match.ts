/**
 * Simulation test for hardware-signal device matching.
 * Run: npx tsx scripts/test-device-match.ts
 *
 * 1. Same Windows laptop, Chrome then Edge (minor signal differences:
 *    language list order, pixel ratio rounding) -> must score >= 85 (block).
 * 2. Same laptop, Chrome then Firefox (no deviceMemory, canvas/audio hash
 *    differ slightly by engine) -> should still flag or block (>= 70).
 * 3. A different Android phone -> must score < 70 (allow).
 * 4. A different Windows laptop (different GPU/screen/cores) -> < 70.
 */
import { scoreDeviceSignals, DeviceSignals } from "../src/lib/deviceMatch";

const laptopChrome: DeviceSignals = {
  webglVendor: "Google Inc. (Intel)",
  webglRenderer: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)",
  webglMaxTextureSize: 16384,
  canvasHash: "a1b2c3d4e5f60708",
  audioHash: "1122334455667788",
  fontsHash: "99aabbccddeeff00",
  screenWidth: 1920,
  screenHeight: 1080,
  colorDepth: 24,
  pixelRatio: 1.25,
  hardwareConcurrency: 8,
  deviceMemory: 8,
  timezone: "Asia/Dhaka",
  timezoneOffset: -360,
  languages: ["en-US", "en", "bn"],
  platform: "Windows",
  maxTouchPoints: 0,
};

// Same machine in Edge: identical hardware, tiny browser-level differences.
const laptopEdge: DeviceSignals = {
  ...laptopChrome,
  languages: ["en-US", "en"],
  pixelRatio: 1.25,
};

// Same machine in Firefox: no deviceMemory, engine-specific canvas/audio,
// platform string differs, WebGL renderer reported without ANGLE wrapper.
const laptopFirefox: DeviceSignals = {
  ...laptopChrome,
  webglVendor: "Intel",
  webglRenderer: "Intel(R) UHD Graphics 620",
  canvasHash: "0f0e0d0c0b0a0908",
  audioHash: "8877665544332211",
  deviceMemory: null,
  platform: "Win32",
  languages: ["en-US", "en"],
};

const androidPhone: DeviceSignals = {
  webglVendor: "Qualcomm",
  webglRenderer: "Adreno (TM) 640",
  webglMaxTextureSize: 16384,
  canvasHash: "1234567890abcdef",
  audioHash: "fedcba0987654321",
  fontsHash: "0011223344556677",
  screenWidth: 412,
  screenHeight: 915,
  colorDepth: 24,
  pixelRatio: 2.625,
  hardwareConcurrency: 8,
  deviceMemory: 8,
  timezone: "Asia/Dhaka",
  timezoneOffset: -360,
  languages: ["en-GB", "en"],
  platform: "Linux armv8l",
  maxTouchPoints: 5,
};

const otherLaptop: DeviceSignals = {
  webglVendor: "Google Inc. (AMD)",
  webglRenderer: "ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)",
  webglMaxTextureSize: 16384,
  canvasHash: "aaaa5555bbbb6666",
  audioHash: "7777888899990000",
  fontsHash: "1234123412341234",
  screenWidth: 1366,
  screenHeight: 768,
  colorDepth: 24,
  pixelRatio: 1,
  hardwareConcurrency: 4,
  deviceMemory: 4,
  timezone: "Asia/Dhaka",
  timezoneOffset: -360,
  languages: ["en-US", "en"],
  platform: "Windows",
  maxTouchPoints: 0,
};

const cases: { name: string; a: DeviceSignals; b: DeviceSignals; expect: string; pass: (s: number) => boolean }[] = [
  { name: "Same laptop Chrome -> Edge", a: laptopChrome, b: laptopEdge, expect: ">= 85 (block)", pass: (s) => s >= 85 },
  { name: "Same laptop Chrome -> Firefox", a: laptopChrome, b: laptopFirefox, expect: ">= 70 (flag/block)", pass: (s) => s >= 70 },
  { name: "Laptop vs Android phone", a: laptopChrome, b: androidPhone, expect: "< 70 (allow)", pass: (s) => s < 70 },
  { name: "Laptop vs different laptop", a: laptopChrome, b: otherLaptop, expect: "< 70 (allow)", pass: (s) => s < 70 },
];

let failed = 0;
for (const c of cases) {
  const score = scoreDeviceSignals(c.a, c.b);
  const ok = c.pass(score);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.name}: score=${score}  expected ${c.expect}`);
}
if (failed > 0) {
  console.error(`\n${failed} case(s) failed.`);
  process.exit(1);
}
console.log("\nAll device-match simulation cases passed.");

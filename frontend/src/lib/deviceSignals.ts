/**
 * Hardware-bound device signals for one-device-one-registration matching.
 *
 * Unlike the FingerprintJS visitorId (which changes when the same person
 * switches Chrome -> Edge), these signals describe the physical machine —
 * GPU, screen, CPU cores, installed fonts, canvas/audio rendering traits,
 * timezone — so they stay (nearly) identical across browsers, incognito
 * windows and cookie clearing on the same device. The backend compares
 * them with a weighted fuzzy score; see backend/src/lib/deviceMatch.ts.
 *
 * Deliberately NOT collected: user-agent brand, plugins, or anything else
 * that differs between browsers on the same machine.
 */

export interface DeviceSignals {
  webglVendor: string | null;
  webglRenderer: string | null;
  webglMaxTextureSize: number | null;
  canvasHash: string | null;
  audioHash: string | null;
  fontsHash: string | null;
  screenWidth: number | null;
  screenHeight: number | null;
  colorDepth: number | null;
  pixelRatio: number | null;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  timezone: string | null;
  timezoneOffset: number | null;
  languages: string[];
  platform: string | null;
  maxTouchPoints: number | null;
}

/** Small stable string hash (cyrb53) rendered as hex. */
function hashString(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

function webglSignals(): Pick<DeviceSignals, "webglVendor" | "webglRenderer" | "webglMaxTextureSize"> {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return { webglVendor: null, webglRenderer: null, webglMaxTextureSize: null };
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const vendor = debug ? String(gl.getParameter(debug.UNMASKED_VENDOR_WEBGL)) : String(gl.getParameter(gl.VENDOR));
    const renderer = debug
      ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    const maxTexture = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || null;
    return { webglVendor: vendor || null, webglRenderer: renderer || null, webglMaxTextureSize: maxTexture };
  } catch {
    return { webglVendor: null, webglRenderer: null, webglMaxTextureSize: null };
  }
}

function canvasHash(): string | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 280;
    canvas.height = 60;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.textBaseline = "top";
    ctx.font = "16px 'Arial'";
    ctx.fillStyle = "#f60";
    ctx.fillRect(120, 1, 62, 20);
    ctx.fillStyle = "#069";
    ctx.fillText("Fabriklo giveaway 🔥", 2, 15);
    ctx.fillStyle = "rgba(102, 204, 0, 0.7)";
    ctx.fillText("Fabriklo giveaway 🔥", 4, 17);
    ctx.beginPath();
    ctx.arc(240, 30, 18, 0, Math.PI * 2);
    ctx.fill();
    return hashString(canvas.toDataURL());
  } catch {
    return null;
  }
}

/** OfflineAudioContext rendering trait; same hardware => same output. */
async function audioHash(): Promise<string | null> {
  try {
    const Ctor = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor(1, 44100, 44100);
    const oscillator = ctx.createOscillator();
    oscillator.type = "triangle";
    oscillator.frequency.value = 10000;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -50;
    compressor.knee.value = 40;
    compressor.ratio.value = 12;
    compressor.attack.value = 0;
    compressor.release.value = 0.25;
    oscillator.connect(compressor);
    compressor.connect(ctx.destination);
    oscillator.start(0);
    const buffer = await Promise.race([
      ctx.startRendering(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (!buffer) return null;
    const data = buffer.getChannelData(0);
    let sum = 0;
    for (let i = 4500; i < data.length; i++) sum += Math.abs(data[i]);
    return hashString(sum.toFixed(6));
  } catch {
    return null;
  }
}

const FONT_CANDIDATES = [
  "Arial", "Arial Black", "Calibri", "Cambria", "Comic Sans MS", "Consolas", "Courier New",
  "Georgia", "Helvetica", "Impact", "Lucida Console", "Palatino Linotype", "Segoe UI",
  "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana", "Nirmala UI", "Vrinda",
  "Hind Siliguri", "Noto Sans Bengali", "Roboto", "Open Sans", "Lato", "Montserrat",
];

/** Hash of which candidate fonts are installed (OS-level, browser-independent). */
function fontsHash(): string | null {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const test = "mmmmmmmmmmlli বাংলা 123";
    const baselines = ["monospace", "sans-serif", "serif"];
    const baseWidths = baselines.map((base) => {
      ctx.font = `72px ${base}`;
      return ctx.measureText(test).width;
    });
    const detected: string[] = [];
    for (const font of FONT_CANDIDATES) {
      const found = baselines.some((base, i) => {
        ctx.font = `72px '${font}', ${base}`;
        return ctx.measureText(test).width !== baseWidths[i];
      });
      if (found) detected.push(font);
    }
    return hashString(detected.join(","));
  } catch {
    return null;
  }
}

let cached: DeviceSignals | null = null;

export async function getDeviceSignals(): Promise<DeviceSignals> {
  if (cached) return cached;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: { platform?: string };
  };
  const signals: DeviceSignals = {
    ...webglSignals(),
    canvasHash: canvasHash(),
    audioHash: await audioHash(),
    fontsHash: fontsHash(),
    screenWidth: window.screen?.width ?? null,
    screenHeight: window.screen?.height ?? null,
    colorDepth: window.screen?.colorDepth ?? null,
    pixelRatio: window.devicePixelRatio ?? null,
    hardwareConcurrency: nav.hardwareConcurrency ?? null,
    deviceMemory: nav.deviceMemory ?? null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
    timezoneOffset: new Date().getTimezoneOffset(),
    languages: (nav.languages?.length ? [...nav.languages] : [nav.language]).filter(Boolean).slice(0, 5),
    // OS platform only (Win32 / MacIntel / Linux armv8l…), not browser brand.
    platform: nav.userAgentData?.platform || nav.platform || null,
    maxTouchPoints: nav.maxTouchPoints ?? null,
  };
  cached = signals;
  return signals;
}

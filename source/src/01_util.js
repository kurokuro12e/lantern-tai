// ===== util =====
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const smoothstep = (a, b, x) => smooth((x - a) / (b - a));
const angWrap = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const angLerp = (a, b, t) => a + angWrap(b - a) * t;
const dist2 = (a, b) => { const dx = a.x - b.x, dz = a.z - b.z; return dx * dx + dz * dz; };
const dist = (a, b) => Math.sqrt(dist2(a, b));
const angTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z); // facing angle: 0 = +z

// seeded random so simulations are repeatable
let _seed = 1234567;
function seedRandom(s) { _seed = (s >>> 0) || 1; }
function rnd() { _seed ^= _seed << 13; _seed >>>= 0; _seed ^= _seed >>> 17; _seed ^= _seed << 5; _seed >>>= 0; return _seed / 4294967296; }
const rr = (a, b) => a + (b - a) * rnd();
const pick = arr => arr[Math.floor(rnd() * arr.length)];

const HAS_DOM = typeof document !== 'undefined' && typeof window !== 'undefined';

// particle bursts emit many particles of one colour: remember each colour's
// conversion instead of making a new Color and array for every particle.
// Callers only read the result, so sharing the same array is safe.
const _hexRGB = new Map();
function hexToRGB(hex) { let rgb = _hexRGB.get(hex); if (!rgb) { if (_hexRGB.size > 512) _hexRGB.clear(); const c = new THREE.Color(hex); rgb = [c.r, c.g, c.b]; _hexRGB.set(hex, rgb); } return rgb; }

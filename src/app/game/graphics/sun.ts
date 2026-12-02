import * as THREE from 'three';

/** Manzini: the sky above the map centre. Eswatini is UTC+2 all year (no daylight saving). */
export const SITE = { lat: -26.4966, lon: 31.3826, tz: 2 };

/**
 * Solar position (NOAA low-precision equations, ~0.5° accuracy) for a local clock time and day of year.
 * World axes: +x = east, -z = north (the map's z grows southward), +y = up. Returns a unit vector towards the sun.
 */
export function solarDirection(hours: number, dayOfYear: number, out = new THREE.Vector3(), site = SITE): THREE.Vector3 {
  const g = (2 * Math.PI / 365) * (dayOfYear - 1 + (hours - 12) / 24);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));   // minutes
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const solarMin = hours * 60 + eot + 4 * site.lon - 60 * site.tz, ha = ((solarMin / 4 - 180) * Math.PI) / 180;   // hour angle
  const lat = (site.lat * Math.PI) / 180;
  const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha), el = Math.asin(THREE.MathUtils.clamp(sinEl, -1, 1));
  // azimuth clockwise from north
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat)) + Math.PI;
  const ce = Math.cos(el);
  return out.set(Math.sin(az) * ce, Math.sin(el), -Math.cos(az) * ce);
}

/** Moon roughly opposite the sun, lifted a little so nights have a moon most of the time (phase is not modelled). */
export function moonDirection(sun: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(-sun.x, Math.max(0.25, -sun.y), -sun.z).normalize();
}

const BETA_R = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];   // Rayleigh at sea level (Preetham primaries)
const MIE = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];

/**
 * Direct sunlight colour and strength at the ground after passing through the atmosphere (same Rayleigh/Mie model as the sky dome),
 * so the key light, the sky and the fog all agree. `turbidity` 2 = crystal clear, 4-6 = dry-season haze, 10 = smoke/dust.
 */
export function sunlight(sunY: number, turbidity: number, out = new THREE.Color()): { color: THREE.Color; intensity: number } {
  const zen = Math.acos(Math.max(0, Math.min(1, sunY))), zd = (zen * 180) / Math.PI;
  const inv = 1 / (Math.cos(zen) + 0.15 * Math.pow(Math.max(0.01, 93.885 - zd), -1.253));   // Kasten-Young air mass
  const c = 0.2 * turbidity * 10e-18, mie = 0.005;
  const t = [0, 1, 2].map((i) => Math.exp(-(BETA_R[i] * 8.4e3 + 0.434 * c * MIE[i] * mie * 1.25e3) * inv));
  const lum = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2], mx = Math.max(1e-4, t[0], t[1], t[2]);
  out.setRGB(t[0] / mx, t[1] / mx, t[2] / mx);
  const horizonFade = THREE.MathUtils.smoothstep(sunY, -0.035, 0.06);   // the disc sinks below the horizon
  return { color: out, intensity: lum * horizonFade };
}

/** Day of year (1..365) for a JS date. */
export const dayOfYear = (d: Date): number => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);

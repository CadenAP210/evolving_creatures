// Ground shapes. Every terrain is flat for the first two metres so creatures start level.

export function makeTerrain(kind = 'flat', seed = 1) {
  if (kind === 'flat') return { kind, seed, height: () => 0 };
  if (kind === 'hills') {
    // phases from the seed: different seeds give different (unseen) courses of the same roughness
    let s = seed * 9301 + 49297;
    const ph = () => ((s = (s * 233280 + 12345) % 2147483647) / 2147483647) * 2 * Math.PI;
    const p = [ph(), ph(), ph(), ph()];
    const raw = (x) => 0.3 * Math.sin(0.45 * x + p[0]) + 0.18 * Math.sin(1.1 * x + p[1]) +
      0.07 * Math.sin(2.7 * x + p[2]) + 0.03 * Math.sin(5.3 * x + p[3]);
    const h0 = raw(2);
    const height = (x) => {
      if (x <= 2) return 0;
      return Math.min(1, (x - 2) / 6) * (raw(x) - h0);
    };
    return { kind, seed, height };
  }
  throw new Error(`unknown terrain ${kind}`);
}

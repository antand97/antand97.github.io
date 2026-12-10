// Run with: node tests/physics.test.js   (from portfolio-site/)
// Checks the Δv challenge physics and prints the reference ("par") Δv per level.
'use strict';
require('../js/dv-physics.js');
const P = globalThis.DVPhysics;
const L = P.makeLevels();
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const burn = (s, dvx, dvy) => { s.vx += dvx; s.vy += dvy; };
const prograde = (s, m) => { const v = Math.hypot(s.vx, s.vy); burn(s, m * s.vx / v, m * s.vy / v); };

// 1. Energy conservation over 20 parking orbits (no events).
{
  const l = L[0], s = P.initialState(l), e0 = P.elements(l, s, 0, 0).E;
  const T = 20 * 2 * Math.PI * Math.sqrt(l.start.r ** 3);
  const r = P.advance(l, s, 0, T);
  const e1 = P.elements(l, s, r.t, 0).E;
  ok(!r.ev && Math.abs((e1 - e0) / e0) < 1e-7, `energy drift over 20 orbits ${(Math.abs((e1 - e0) / e0)).toExponential(2)}`);
}

// 2. Orbit raise: textbook Hohmann succeeds near par.
{
  const l = L[0], s = P.initialState(l), mu = 1, r1 = 0.25, r2 = 0.62, a = (r1 + r2) / 2;
  const dv1 = Math.sqrt(mu * (2 / r1 - 1 / a)) - Math.sqrt(mu / r1);
  prograde(s, dv1);
  let t = 0, res = P.advance(l, s, t, Math.PI * Math.sqrt(a ** 3)); t = res.t;
  ok(!res.ev, 'transfer coast has no event');
  const dv2 = Math.sqrt(mu / r2) - Math.hypot(s.vx, s.vy);
  prograde(s, dv2);
  res = P.advance(l, s, t, 0.01);
  ok(res.ev && res.ev.type === 'success', `orbit raise success, Δv ${((dv1 + dv2) * l.K).toFixed(0)} m/s, par ${(l.par * l.K).toFixed(0)} m/s`);
}

// 3. A crash is detected.
{
  const l = L[0], s = P.initialState(l);
  prograde(s, -0.6);
  const res = P.advance(l, s, 0, 2);
  ok(res.ev && res.ev.type === 'crash', 'retrograde burn crashes into the planet');
}

// 4. Tumbling target: phase, Hohmann, match velocity.
{
  const l = L[2], s = P.initialState(l), mu = 1, r1 = 0.3, r2 = 0.42, a = (r1 + r2) / 2;
  const tTr = Math.PI * Math.sqrt(a ** 3), n2 = Math.pow(r2, -1.5);
  const lead = Math.PI - n2 * tTr; // target must lead by this at burn time
  let t = 0;
  const leadAt = tt => { const ps = Math.atan2(s.y, s.x), pt = Math.atan2(l.target.pos(tt)[1], l.target.pos(tt)[0]); return ((pt - ps) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); };
  while (leadAt(t) > lead) { const r = P.advance(l, s, t, 0.0005); t = r.t; }
  const dv1 = Math.sqrt(mu * (2 / r1 - 1 / a)) - Math.sqrt(mu / r1);
  prograde(s, dv1);
  const pr = P.propagate(l, s, t, tTr * 1.2);
  ok(pr.closest && pr.closest.d < l.target.capR, `predicted closest approach ${pr.closest.d.toFixed(4)} < envelope ${l.target.capR}`);
  let res = P.advance(l, s, t, pr.closest.t - t - 0.004); t = res.t;
  const rt = P.relTarget(l, s, t);
  burn(s, rt.dvx, rt.dvy);
  res = P.advance(l, s, t, 0.05);
  ok(res.ev && res.ev.type === 'success', `capture success, Δv ${((dv1 + Math.hypot(rt.dvx, rt.dvy)) * l.K).toFixed(0)} m/s, par ${(l.par * l.K).toFixed(0)} m/s`);
}

// 5. Moon transfer: search two-impulse solutions (TLI + capture at periapsis).
{
  const l = L[1], moon = l.bodies[1], g = l.goal;
  const evalSol = (tb, m, ang) => {
    const s = P.initialState(l);
    let t = 0;
    if (tb > 0) { const r = P.advance(l, s, 0, tb); if (r.ev) return null; t = r.t; }
    const v = Math.hypot(s.vx, s.vy), c = Math.cos(ang), sn = Math.sin(ang);
    const ux = s.vx / v, uy = s.vy / v;
    burn(s, m * (c * ux - sn * uy), m * (sn * ux + c * uy));
    const pr = P.propagate(l, s, t, 3.2);
    const pe = pr.evs.find(e => e.type === 'peri');
    if (!pe || pe.d < g.lo * 1.03 || pe.d > g.hi * 0.97) return null;
    const res = P.advance(l, s, t, pe.t - t);
    if (res.ev) return null;
    const el = P.elements(l, s, res.t, 1);
    const vNew = Math.sqrt(moon.mu * (2 / el.r - 2 / (el.r + g.hi * 0.98)));
    return { total: m + el.speed - vNew, tb, m, ang, rp: el.r, cap: el.speed - vNew, s, t: res.t, el };
  };
  let best = null;
  const syn = 2 * Math.PI / (Math.pow(l.start.r, -1.5) - 1);
  for (let tb = 0; tb < syn; tb += 0.01)
    for (let m = 0.66; m <= 0.8; m += 0.004)
      for (let a = -0.1; a <= 0.1; a += 0.04) {
        const r = evalSol(tb, m, a);
        if (r && (!best || r.total < best.total)) best = r;
      }
  ok(!!best, 'moon transfer: a two-impulse solution exists');
  if (best) {
    for (let it = 0, d = 0.005; it < 4; it++, d /= 2) {
      for (const dt of [-d, 0, d]) for (const dm of [-d / 2, 0, d / 2]) for (const da of [-d * 4, 0, d * 4]) {
        const r = evalSol(Math.max(0, best.tb + dt), best.m + dm, best.ang + da);
        if (r && r.total < best.total) best = r;
      }
    }
    // Apply the capture burn tangentially and confirm the game rule fires.
    const s = best.s, el = best.el, vNew = Math.sqrt(moon.mu * (2 / el.r - 2 / (el.r + g.hi * 0.98)));
    const f = (el.speed - vNew) / el.speed;
    burn(s, -f * el.vx, -f * el.vy);
    const res = P.advance(l, s, best.t, 0.01);
    ok(res.ev && res.ev.type === 'success', `moon capture success at rp ${best.rp.toFixed(3)}; best Δv ${(best.total * l.K).toFixed(0)} m/s (${best.total.toFixed(3)} u), TLI ${best.m.toFixed(3)} at t=${best.tb.toFixed(3)}, capture ${best.cap.toFixed(3)}, par set to ${(l.par * l.K).toFixed(0)} m/s`);
    ok(best.total <= l.par * 1.02 && best.total >= l.par * 0.85, `par ${l.par} is within reach of the best found ${best.total.toFixed(3)}`);
    ok(best.total < l.budget, 'moon transfer fits the Δv budget');
  }
}
console.log(fails ? `${fails} test(s) failed` : 'All physics tests passed');
process.exit(fails ? 1 : 0);

/* Δv challenge: physics and level data.
   Planar patched-conic two-body dynamics: inside a body's sphere of influence
   only that body pulls (the frame moves with the body), impulsive burns,
   RK4 with a step tied to the local orbital time scale.
   Pure functions, no DOM: the same file runs in the browser and in Node tests. */
(function (root) {
  'use strict';

  const ETA = 0.01; // step = ETA * sqrt(r^3/mu), a few hundred steps per orbit

  const fixed = () => ({ pos: () => [0, 0], vel: () => [0, 0], acc: () => [0, 0] });
  function circular(D, n, th0) {
    return {
      D, n, th0,
      pos: t => { const a = th0 + n * t; return [D * Math.cos(a), D * Math.sin(a)]; },
      vel: t => { const a = th0 + n * t; return [-D * n * Math.sin(a), D * n * Math.cos(a)]; },
      acc: t => { const a = th0 + n * t; return [-n * n * D * Math.cos(a), -n * n * D * Math.sin(a)]; },
    };
  }
  const vc = (mu, r) => Math.sqrt(mu / r);
  const deg = d => d * Math.PI / 180;

  function hohmann(mu, r1, r2) {
    const a = (r1 + r2) / 2;
    return Math.abs(Math.sqrt(mu * (2 / r1 - 1 / a)) - vc(mu, r1)) + Math.abs(vc(mu, r2) - Math.sqrt(mu * (2 / r2 - 1 / a)));
  }

  /* Game units: the home planet has mu = 1. Speeds are shown in "m/s" by
     scaling the starting circular speed to 7.7 km/s, and mission time in
     minutes by scaling the starting orbit to 90 min. Reference Δv values
     ("par") are the best two-impulse solutions found by tests/physics.test.js. */
  function makeLevels() {
    const planet = (R) => Object.assign({ name: 'Tsiolkovsky', mu: 1, R, soi: Infinity, look: 'planet' }, fixed());
    const L = [
      {
        key: 'raise', tab: 'Training', name: 'Orbit raise',
        brief: 'Climb from the inner parking orbit to the green target orbit and stay there. Two well-timed burns is the textbook answer.',
        bodies: [planet(0.12)],
        start: { r: 0.25, ang: deg(-90) },
        goal: { type: 'orbit', body: 0, r: 0.62, lo: 0.585, hi: 0.655 },
        view: { hw: 0.76 }, bound: 1.7, dvMax: 0.6, budget: 1.1, horizon: 2.6,
        par: hohmann(1, 0.25, 0.62),
      },
      {
        key: 'moon', tab: 'Mission', name: 'Moon transfer',
        brief: 'Leave the parking orbit around Tsiolkovsky, coast out to its moon Lambert and get captured inside the green band around it. Lambert keeps moving: aim for where it will be.',
        // Lambert/Tsiolkovsky mass ratio = Moon/Earth (0.012); SOI from Laplace's formula.
        bodies: [planet(0.09), Object.assign({ name: 'Lambert', mu: 0.012, R: 0.027, soi: Math.pow(0.012, 0.4), look: 'moon' }, circular(1, 1, deg(60)))],
        start: { r: 0.18, ang: deg(-90) },
        goal: { type: 'orbit', body: 1, r: 0.07, lo: 0.04, hi: 0.1 },
        view: { hw: 1.24 }, zoomHw: 0.21, bound: 2.2, dvMax: 0.95, budget: 1.45, horizon: 3.2,
        par: 0.81,
      },
      {
        key: 'capture', tab: 'Bonus', name: 'Tumbling target',
        brief: 'A dead satellite is tumbling in the higher orbit. Wait for the right phase, transfer, then match its velocity inside the capture envelope.',
        bodies: [planet(0.12)],
        target: Object.assign({ capR: 0.03, capV: 0.045 }, circular(0.42, Math.pow(0.42, -1.5), deg(60))),
        start: { r: 0.3, ang: deg(-90) },
        goal: { type: 'rdv' },
        view: { hw: 0.6 }, zoomHw: 0.16, bound: 1.3, dvMax: 0.35, budget: 0.6, horizon: 2.4,
        par: hohmann(1, 0.3, 0.42) - 0.5 * 0.045, // the envelope tolerates a small residual speed
      },
    ];
    for (const l of L) {
      const b = l.bodies[0];
      const v = vc(b.mu, l.start.r);
      l.K = 7700 / v; // m/s per game speed unit
      l.minPerUnit = 90 / (2 * Math.PI * Math.sqrt(l.start.r ** 3 / b.mu));
      l.hmax = 0.01;
    }
    return L;
  }

  function initialState(l) {
    const b = l.bodies[0], r = l.start.r, a = l.start.ang, v = vc(b.mu, r);
    return { x: r * Math.cos(a), y: r * Math.sin(a), vx: -v * Math.sin(a), vy: v * Math.cos(a) };
  }

  function attractor(l, x, y, t) {
    for (let i = l.bodies.length - 1; i > 0; i--) {
      const b = l.bodies[i], p = b.pos(t);
      if ((x - p[0]) ** 2 + (y - p[1]) ** 2 < b.soi * b.soi) return i;
    }
    return 0;
  }

  function accel(b, x, y, t) {
    const p = b.pos(t), fa = b.acc(t);
    const dx = x - p[0], dy = y - p[1], r2 = dx * dx + dy * dy;
    const f = -b.mu / (r2 * Math.sqrt(r2));
    return [f * dx + fa[0], f * dy + fa[1]];
  }

  // One RK4 step; the attractor is frozen for the step (patched conics).
  function step(l, s, t, hCap) {
    const k = attractor(l, s.x, s.y, t), b = l.bodies[k], p = b.pos(t);
    const r = Math.hypot(s.x - p[0], s.y - p[1]);
    const h = Math.min(hCap, l.hmax, ETA * Math.sqrt(r * r * r / b.mu));
    const a1 = accel(b, s.x, s.y, t);
    const x2 = s.x + 0.5 * h * s.vx, y2 = s.y + 0.5 * h * s.vy, u2 = s.vx + 0.5 * h * a1[0], w2 = s.vy + 0.5 * h * a1[1];
    const a2 = accel(b, x2, y2, t + 0.5 * h);
    const x3 = s.x + 0.5 * h * u2, y3 = s.y + 0.5 * h * w2, u3 = s.vx + 0.5 * h * a2[0], w3 = s.vy + 0.5 * h * a2[1];
    const a3 = accel(b, x3, y3, t + 0.5 * h);
    const x4 = s.x + h * u3, y4 = s.y + h * w3, u4 = s.vx + h * a3[0], w4 = s.vy + h * a3[1];
    const a4 = accel(b, x4, y4, t + h);
    s.x += h / 6 * (s.vx + 2 * u2 + 2 * u3 + u4);
    s.y += h / 6 * (s.vy + 2 * w2 + 2 * w3 + w4);
    s.vx += h / 6 * (a1[0] + 2 * a2[0] + 2 * a3[0] + a4[0]);
    s.vy += h / 6 * (a1[1] + 2 * a2[1] + 2 * a3[1] + a4[1]);
    return h;
  }

  // Osculating elements relative to body k.
  function elements(l, s, t, k) {
    const b = l.bodies[k], p = b.pos(t), v = b.vel(t), mu = b.mu;
    const rx = s.x - p[0], ry = s.y - p[1], vx = s.vx - v[0], vy = s.vy - v[1];
    const r = Math.hypot(rx, ry), v2 = vx * vx + vy * vy, rv = rx * vx + ry * vy;
    const E = v2 / 2 - mu / r, h = rx * vy - ry * vx;
    const ex = ((v2 - mu / r) * rx - rv * vx) / mu, ey = ((v2 - mu / r) * ry - rv * vy) / mu;
    const e = Math.hypot(ex, ey), sl = h * h / mu;
    return { k, r, rx, ry, vx, vy, speed: Math.sqrt(v2), E, h, e, ex, ey, a: -mu / (2 * E), rp: sl / (1 + e), ra: e < 1 ? sl / (1 - e) : Infinity };
  }

  function relTarget(l, s, t) {
    const p = l.target.pos(t), v = l.target.vel(t);
    return { d: Math.hypot(s.x - p[0], s.y - p[1]), dv: Math.hypot(s.vx - v[0], s.vy - v[1]), dvx: v[0] - s.vx, dvy: v[1] - s.vy };
  }

  function goalMet(l, s, t) {
    const g = l.goal;
    if (g.type === 'orbit') {
      if (attractor(l, s.x, s.y, t) !== g.body) return false;
      const el = elements(l, s, t, g.body);
      return el.E < 0 && el.rp >= g.lo && el.ra <= g.hi;
    }
    const rt = relTarget(l, s, t);
    return rt.d < l.target.capR && rt.dv < l.target.capV;
  }

  function check(l, s, t, noGoal) {
    for (let i = 0; i < l.bodies.length; i++) {
      const b = l.bodies[i], p = b.pos(t);
      if (Math.hypot(s.x - p[0], s.y - p[1]) < b.R) return { type: 'crash', body: i };
    }
    if (Math.hypot(s.x, s.y) > l.bound) return { type: 'lost' };
    if (!noGoal && goalMet(l, s, t)) return { type: 'success' };
    return null;
  }

  // Advance the live state by dt; stops at the first event (noGoal: only crash or escape).
  function advance(l, s, t, dt, onStep, noGoal) {
    const end = t + dt;
    while (t < end - 1e-12) {
      t += step(l, s, t, end - t);
      if (onStep) onStep(t);
      const ev = check(l, s, t, noGoal);
      if (ev) return { t, ev };
    }
    return { t, ev: null };
  }

  // Prediction for the guidance overlay and for tests.
  function propagate(l, s0, t0, T, maxPts) {
    const s = { x: s0.x, y: s0.y, vx: s0.vx, vy: s0.vy };
    let t = t0, lastK = attractor(l, s.x, s.y, t), lx = s.x, ly = s.y, out = null, closest = null, closestBody = null;
    const pts = [{ x: s.x, y: s.y, t, k: lastK }], evs = [];
    let peri = null;
    while (t < t0 + T) {
      t += step(l, s, t, t0 + T - t);
      const k = attractor(l, s.x, s.y, t);
      if (k !== lastK) { evs.push({ type: k > 0 ? 'enter' : 'exit', t, k: k || lastK }); lastK = k; peri = null; }
      if (k > 0) {
        const p = l.bodies[k].pos(t), d = Math.hypot(s.x - p[0], s.y - p[1]);
        if (!peri || d < peri.d) peri = { d, t, k, x: s.x, y: s.y };
        else if (!peri.done && d > peri.d) { peri.done = true; evs.push({ type: 'peri', t: peri.t, k, d: peri.d, x: peri.x, y: peri.y }); }
      }
      if (l.bodies.length > 1) {
        const p = l.bodies[1].pos(t), d = Math.hypot(s.x - p[0], s.y - p[1]);
        if (!closestBody || d < closestBody.d) closestBody = { d, t };
      }
      if (l.target) {
        const rt = relTarget(l, s, t);
        if (!closest || rt.d < closest.d) closest = { d: rt.d, dv: rt.dv, t };
      }
      if (Math.hypot(s.x - lx, s.y - ly) > 0.004) { pts.push({ x: s.x, y: s.y, t, k }); lx = s.x; ly = s.y; }
      out = check(l, s, t);
      if (out || pts.length > (maxPts || 4000)) break;
    }
    pts.push({ x: s.x, y: s.y, t, k: lastK });
    return { pts, evs, out, closest, closestBody, t, s };
  }

  root.DVPhysics = { makeLevels, initialState, attractor, step, elements, relTarget, goalMet, check, advance, propagate, hohmann, vc };
})(typeof window !== 'undefined' ? window : globalThis);

/* Δv challenge: drag from the satellite to set an impulsive burn, release to fire.
   Physics lives in dv-physics.js; this file is input, camera, drawing and the HUD. */
{
  'use strict';
  const P = window.DVPhysics;
  const cv = document.getElementById('dvc');
  if (P && cv) {
    const ctx = cv.getContext('2d');
    const $ = id => document.getElementById(id);
    const LV = P.makeLevels();
    const TS = 0.2; // sim time units per real second at ×1
    const WARPS = [1, 2, 4, 8];
    const C = { orb: '#8fb0ff', acc: '#ff6a4d', ok: '#4fe0a0', gold: '#e8c26a', ink: '#eef1ff', mut: '#a9b3dc', red: '#ff4d4d', blue: '#3156ff' };
    const fmt = v => Math.round(v).toLocaleString('en-US');
    const ms = v => fmt(v * L.K) + ' m/s';

    let W = 0, H = 0, dpr = 1, starsCv = null, lvIndex = 0, L = LV[0], st = null, visible = false, looping = false, last = 0, hudT = 0;
    let best = {};
    try { best = JSON.parse(localStorage.getItem('dvc-best') || '{}') || {}; } catch (e) { best = {}; }
    const saveBest = () => { try { localStorage.setItem('dvc-best', JSON.stringify(best)); } catch (e) { /* private mode */ } };

    /* ---------- state ---------- */
    function reset(i) {
      if (i != null) { lvIndex = i; L = LV[i]; }
      const keep = st || { warp: 0, guide: true, snap: false };
      st = {
        s: P.initialState(L), t: 0, dv: 0, burns: [], mode: 'ready', warp: keep.warp, guide: keep.guide, snap: keep.snap,
        trail: [], drag: null, pred: null, predAge: 99, cand: null, fx: [], end: null, docked: false, dry: null,
        cam: { from: { a: null, hw: L.view.hw }, to: { a: null, hw: L.view.hw }, b: 1 },
      };
      $('g-over').hidden = true;
      $('g-hint').classList.remove('off');
      $('g-hint').textContent = 'Drag from the satellite';
      for (const b of document.querySelectorAll('.g-tab')) b.setAttribute('aria-selected', String(+b.dataset.level === lvIndex));
      $('g-brief').textContent = L.brief;
      $('h-budget').textContent = ms(L.budget);
      $('h-par').textContent = ms(L.par);
      $('h-log').innerHTML = '';
      const rdv = L.goal.type === 'rdv';
      $('h-l3').textContent = rdv ? 'Range' : 'Periapsis';
      $('h-l4').textContent = rdv ? 'Relative speed' : 'Apoapsis';
      $('ov-next').textContent = lvIndex < LV.length - 1 ? 'Next mission' : 'Back to training';
      syncButtons();
      hud(true);
      kick();
    }
    const remaining = () => Math.max(0, L.budget - st.dv);
    const attractorNow = () => P.attractor(L, st.s.x, st.s.y, st.t);

    /* ---------- camera ---------- */
    function anchorPos(a, t) {
      if (a === 'moon') return L.bodies[1].pos(t);
      if (a === 'target') return L.target.pos(t);
      return [0, 0];
    }
    function setAnchor(a) {
      const c = st.cam;
      if (c.to.a === a) return;
      c.from = c.b >= 0.5 ? c.to : c.from;
      c.to = { a, hw: a ? L.zoomHw : L.view.hw };
      c.b = 0;
    }
    function view() {
      const c = st.cam, e = c.b < 1 ? c.b * c.b * (3 - 2 * c.b) : 1;
      const p0 = anchorPos(c.from.a, st.t), p1 = anchorPos(c.to.a, st.t);
      const hw = Math.exp(Math.log(c.from.hw) * (1 - e) + Math.log(c.to.hw) * e);
      return { x: p0[0] + (p1[0] - p0[0]) * e, y: p0[1] + (p1[1] - p0[1]) * e, s: Math.min(W, H) / (2 * hw), frame: c.to.a === 'target' && e > 0.5 ? 'target' : null };
    }
    const toS = (V, x, y) => [W / 2 + (x - V.x) * V.s, H / 2 - (y - V.y) * V.s];
    function updateAnchor() {
      if (L.key === 'moon') setAnchor(attractorNow() === 1 ? 'moon' : null);
      else if (L.key === 'capture' && !st.docked) {
        const d = P.relTarget(L, st.s, st.t).d;
        setAnchor((st.cam.to.a === 'target' ? d < 0.14 : d < 0.1) ? 'target' : null);
      }
    }

    /* ---------- simulation ---------- */
    function pushTrail(t) {
      const s = st.s, tr = st.trail, l = tr[tr.length - 1];
      if (!l || Math.hypot(s.x - l.x, s.y - l.y) > 0.003) {
        tr.push({ x: s.x, y: s.y, t, k: P.attractor(L, s.x, s.y, t) });
        if (tr.length > 900) tr.splice(0, tr.length - 900);
      }
    }
    function stepSim(dt) {
      if (st.docked) {
        st.t += dt;
        const p = L.target.pos(st.t), v = L.target.vel(st.t);
        st.s.x = p[0]; st.s.y = p[1]; st.s.vx = v[0]; st.s.vy = v[1];
        return;
      }
      const done = st.mode === 'done';
      const r = P.advance(L, st.s, st.t, dt, pushTrail, done);
      st.t = r.t;
      if (r.ev && !done) finish(r.ev);
      else if (r.ev) st.mode = 'over';
    }
    function burnFromDrag() {
      const d = st.drag, V = view(), sp = toS(V, st.s.x, st.s.y);
      const dx = d.x - sp[0], dy = -(d.y - sp[1]);
      const len = Math.hypot(dx, dy), maxLen = 0.36 * Math.min(W, H);
      const k = attractorNow(), el = P.elements(L, st.s, st.t, k);
      const tx = el.vx / el.speed, ty = el.vy / el.speed;
      let nx = -ty, ny = tx;
      if (nx * el.rx + ny * el.ry < 0) { nx = -nx; ny = -ny; }
      if (len < 3) return { dvx: 0, dvy: 0, m: 0, ux: tx, uy: ty, len: 0, maxLen, pro: 0, rad: 0, clamp: false };
      let ux = dx / len, uy = dy / len;
      if (st.snap || d.shift) {
        const opts = [[tx, ty], [-tx, -ty], [nx, ny], [-nx, -ny]];
        let bi = 0, bd = -2;
        opts.forEach((o, i) => { const dot = o[0] * ux + o[1] * uy; if (dot > bd) { bd = dot; bi = i; } });
        [ux, uy] = opts[bi];
      }
      let m = Math.min(len, maxLen) / maxLen * L.dvMax, clamp = false;
      if (m > remaining()) { m = remaining(); clamp = true; }
      const dvx = ux * m, dvy = uy * m;
      return { dvx, dvy, m, ux, uy, len: m / L.dvMax * maxLen, maxLen, pro: dvx * tx + dvy * ty, rad: dvx * nx + dvy * ny, clamp };
    }
    function applyBurn(b) {
      st.s.vx += b.dvx; st.s.vy += b.dvy; st.dv += b.m;
      st.burns.push({ t: st.t, m: b.m });
      st.fx.push({ type: 'plume', ux: -b.ux, uy: -b.uy, age: 0 });
      st.pred = null; st.predAge = 99; st.cand = null;
      st.mode = 'run';
      $('g-hint').classList.add('off');
      const li = document.createElement('li');
      li.innerHTML = `Burn ${st.burns.length} · ${clock(st.t)} · <b></b>`;
      li.querySelector('b').textContent = ms(b.m);
      $('h-log').appendChild(li);
      while ($('h-log').children.length > 4) $('h-log').firstChild.remove();
      if (remaining() < L.budget * 0.004) st.dry = { t: st.t };
      // Same-step success (e.g. a circularization burn) is checked by the next sim step.
      syncButtons();
    }
    function clock(t) {
      const m = Math.floor(t * L.minPerUnit);
      return `T+ ${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    }

    /* ---------- outcomes ---------- */
    const STARS = r => (r <= 1.08 ? 3 : r <= 1.25 ? 2 : 1);
    function finish(ev) {
      if (ev.type === 'success') {
        st.mode = 'done';
        if (L.goal.type === 'rdv') st.docked = true;
        const ratio = st.dv / L.par, stars = STARS(ratio);
        const prev = best[L.key];
        const isBest = !prev || st.dv < prev.dv;
        if (isBest) { best[L.key] = { dv: st.dv, stars }; saveBest(); }
        const T = {
          raise: ['Orbit achieved', stars === 3 ? 'Textbook Hohmann. Walter Hohmann would sign this off.' : 'On station. Flight Dynamics has a few notes about efficiency.'],
          moon: ['Captured by Lambert', 'Nominal lunar orbit insertion. The ground station is cheering.'],
          capture: ['Target captured', 'You synchronized with a tumbling target. That is the ERASED job in one sentence.'],
        }[L.key];
        let msg = T[1];
        if (ratio < 0.995) msg += ' You beat the reference solution: send Andrea your trajectory.';
        if (isBest && prev) msg += ' New personal best.';
        showOver(T[0], msg, stars, true, 700);
        tabsBest();
      } else {
        st.mode = 'over';
        const p = [st.s.x, st.s.y];
        if (ev.type === 'crash') {
          for (let i = 0; i < 34; i++) { const a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 110; st.fx.push({ type: 'spark', x: p[0], y: p[1], vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.7 + Math.random() * 0.8 }); }
          st.fx.push({ type: 'flash', x: p[0], y: p[1], age: 0 });
          showOver('Lithobraking detected', `That is not an approved way to arrive at ${L.bodies[ev.body].name}.`, 0, false, 1100);
        } else if (ev.type === 'lost') {
          showOver('Escape trajectory', 'Your satellite is now a very expensive comet.', 0, false, 500);
        } else {
          showOver('Tanks dry', 'Mr. Tsiolkovsky sends his regards. Try a cheaper trajectory.', 0, false, 300);
        }
      }
      syncButtons();
    }
    function showOver(title, msg, stars, ok, delay) {
      setTimeout(() => {
        if (!st.end && (st.mode === 'done' || st.mode === 'over')) {
          st.end = true;
          $('ov-title').textContent = title;
          $('ov-msg').textContent = msg;
          $('ov-stars').innerHTML = ok ? '★'.repeat(stars) + `<span class="dim">${'★'.repeat(3 - stars)}</span>` : '';
          const rows = ok
            ? [['Δv used', ms(st.dv)], ['Reference', ms(L.par)], ['Efficiency', Math.round(100 * L.par / st.dv) + '%']]
            : [['Δv used', ms(st.dv)], ['Burns', String(st.burns.length)], ['Mission time', clock(st.t)]];
          $('ov-stats').innerHTML = rows.map(() => '<div><dt></dt><dd></dd></div>').join('');
          [...$('ov-stats').children].forEach((d, i) => { d.firstChild.textContent = rows[i][0]; d.lastChild.textContent = rows[i][1]; });
          $('g-over').hidden = false;
          $('ov-retry').focus({ preventScroll: true });
        }
      }, delay);
    }
    function tabsBest() {
      for (const i of document.querySelectorAll('.best')) {
        const l = LV[+i.dataset.best], b = best[l.key];
        i.textContent = b ? '★'.repeat(b.stars) + ' ' + fmt(b.dv * l.K) : '';
      }
    }

    /* ---------- prediction ---------- */
    function predict(now) {
      if (!st.guide || st.mode === 'over' || st.docked) { st.pred = null; st.cand = null; return; }
      if (st.drag) {
        const b = burnFromDrag(), key = b.dvx.toFixed(5) + ',' + b.dvy.toFixed(5);
        if (key !== st.drag.key) {
          st.drag.key = key; st.drag.b = b;
          st.cand = b.m > 0 ? P.propagate(L, { x: st.s.x, y: st.s.y, vx: st.s.vx + b.dvx, vy: st.s.vy + b.dvy }, st.t, L.horizon, 3500) : null;
        }
      } else if (st.predAge > 0.15 || !st.pred) {
        st.pred = P.propagate(L, st.s, st.t, L.horizon, 3500);
        st.predAge = 0;
      }
    }

    /* ---------- drawing ---------- */
    function buildStars() {
      starsCv = document.createElement('canvas');
      starsCv.width = W * dpr; starsCv.height = H * dpr;
      const c = starsCv.getContext('2d');
      c.scale(dpr, dpr);
      const g = c.createRadialGradient(W * 0.3, H * 0.2, 0, W * 0.3, H * 0.2, Math.max(W, H));
      g.addColorStop(0, '#0d1440'); g.addColorStop(0.6, '#05071a'); g.addColorStop(1, '#03040c');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      let s = 11;
      const R = () => (s = s * 16807 % 2147483647) / 2147483647;
      const n = Math.round(W * H / 1500);
      for (let i = 0; i < n; i++) {
        c.globalAlpha = 0.2 + R() * 0.7;
        c.fillStyle = R() < 0.1 ? '#ffd9c9' : R() < 0.2 ? '#c9d6ff' : '#fff';
        const r = R() < 0.05 ? 1.3 : 0.35 + R() * 0.7;
        c.beginPath(); c.arc(R() * W, R() * H, r, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
    }
    function label(x, y, text, col, align, size) {
      ctx.font = `500 ${size || 13}px Barlow, system-ui, sans-serif`;
      ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(3,4,12,.9)'; ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = col; ctx.fillText(text, x, y);
    }
    function ring(V, cx, cy, r, col, dash, w, alpha) {
      const p = toS(V, cx, cy);
      ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.strokeStyle = col; ctx.lineWidth = w || 1; ctx.setLineDash(dash || []);
      ctx.beginPath(); ctx.arc(p[0], p[1], r * V.s, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    function band(V, cx, cy, lo, hi, col, alpha) {
      const p = toS(V, cx, cy);
      ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(p[0], p[1], hi * V.s, 0, Math.PI * 2); ctx.arc(p[0], p[1], lo * V.s, 0, Math.PI * 2, true); ctx.fill();
      ctx.restore();
    }
    function planet(V, b, t, ghost) {
      const p = ghost || b.pos(t), [x, y] = toS(V, p[0], p[1]), r = Math.max(b.R * V.s, b.look === 'moon' ? 5 : 8);
      ctx.save();
      if (ghost) ctx.globalAlpha = 0.35;
      if (b.look === 'planet') {
        const atm = ctx.createRadialGradient(x, y, r * 0.95, x, y, r * 1.25);
        atm.addColorStop(0, 'rgba(111,155,255,.5)'); atm.addColorStop(1, 'rgba(111,155,255,0)');
        ctx.fillStyle = atm; ctx.beginPath(); ctx.arc(x, y, r * 1.25, 0, Math.PI * 2); ctx.fill();
        const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
        g.addColorStop(0, '#7aa0ff'); g.addColorStop(0.5, '#2b4bff'); g.addColorStop(1, '#0b1660');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.clip();
        ctx.fillStyle = 'rgba(64,200,170,.55)';
        ctx.beginPath(); ctx.ellipse(x - r * 0.35, y + r * 0.05, r * 0.32, r * 0.5, 0.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x + r * 0.42, y - r * 0.35, r * 0.25, r * 0.18, -0.3, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, r * 0.08);
        ctx.beginPath(); ctx.moveTo(x - r * 0.8, y - r * 0.3); ctx.quadraticCurveTo(x - r * 0.1, y - r * 0.6, x + r * 0.6, y - r * 0.2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - r * 0.4, y + r * 0.5); ctx.quadraticCurveTo(x + r * 0.1, y + r * 0.3, x + r * 0.7, y + r * 0.45); ctx.stroke();
        ctx.restore();
      } else {
        const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
        g.addColorStop(0, '#eceef6'); g.addColorStop(1, '#7e839c');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(100,105,130,.55)';
        for (const [dx, dy, rr] of [[-0.3, -0.2, 0.24], [0.3, 0.25, 0.17], [0.05, -0.5, 0.12], [-0.2, 0.45, 0.1]]) { ctx.beginPath(); ctx.arc(x + dx * r, y + dy * r, rr * r, 0, Math.PI * 2); ctx.fill(); }
      }
      const sh = ctx.createRadialGradient(x + r * 0.75, y + r * 0.8, r * 0.2, x + r * 0.75, y + r * 0.8, r * 1.5);
      sh.addColorStop(0, 'rgba(3,5,15,.85)'); sh.addColorStop(0.6, 'rgba(3,5,15,.35)'); sh.addColorStop(1, 'rgba(3,5,15,0)');
      ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return [x, y, r];
    }
    function satSprite(x, y, ang, scale, body, alpha) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(scale, scale); ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.lineWidth = 1;
      ctx.fillStyle = C.blue; ctx.strokeStyle = '#b7c6ff';
      ctx.fillRect(-3, -14, 6, 9); ctx.strokeRect(-3, -14, 6, 9);
      ctx.fillRect(-3, 5, 6, 9); ctx.strokeRect(-3, 5, 6, 9);
      ctx.fillStyle = body || C.gold; ctx.strokeStyle = '#6b5216';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-5, -4.5, 10, 9, 2) : ctx.rect(-5, -4.5, 10, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(4, -1, 2.5, 2);
      ctx.restore();
    }
    function targetSprite(x, y, t, alpha) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * 9); ctx.globalAlpha = alpha == null ? 1 : alpha;
      ctx.fillStyle = '#c9d1ea'; ctx.strokeStyle = '#7d86a8'; ctx.lineWidth = 1;
      ctx.fillRect(-5.5, -5.5, 11, 11); ctx.strokeRect(-5.5, -5.5, 11, 11);
      ctx.fillStyle = C.blue; ctx.strokeStyle = '#9db4ff';
      ctx.save(); ctx.rotate(0.35); ctx.fillRect(6, -3, 13, 6); ctx.strokeRect(6, -3, 13, 6); ctx.restore();
      ctx.strokeStyle = '#9db4ff'; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-11, 3); ctx.stroke();
      ctx.restore();
    }
    function arrow(x1, y1, x2, y2, col, w) {
      const a = Math.atan2(y2 - y1, x2 - x1), h = 9 + w;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(a) * h * 0.6, y2 - Math.sin(a) * h * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - Math.cos(a - 0.45) * h, y2 - Math.sin(a - 0.45) * h);
      ctx.lineTo(x2 - Math.cos(a + 0.45) * h, y2 - Math.sin(a + 0.45) * h);
      ctx.closePath(); ctx.fill();
    }
    // Where to draw a sampled point: inside a moon's SOI relative to that moon (ghost or now),
    // and in the target-following camera relative to the target.
    function ptPos(V, p, ghost) {
      if (V.frame === 'target') { const a = L.target.pos(p.t), b = L.target.pos(st.t); return toS(V, p.x - a[0] + b[0], p.y - a[1] + b[1]); }
      if (p.k > 0) { const a = L.bodies[p.k].pos(p.t), g = ghost || L.bodies[p.k].pos(st.t); return toS(V, p.x - a[0] + g[0], p.y - a[1] + g[1]); }
      return toS(V, p.x, p.y);
    }
    function drawPath(V, pr, col, width, dash) {
      if (!pr || pr.pts.length < 2) return null;
      const inSoiNow = pr.pts[0].k > 0;
      let ghost = null, ghostT = null, prevK = pr.pts[0].k;
      if (inSoiNow) ghost = L.bodies[prevK].pos(st.t);
      ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.lineJoin = 'round';
      ctx.beginPath();
      let first = true, lastS = null;
      for (const p of pr.pts) {
        let jump = false;
        if (p.k !== prevK) {
          if (p.k > 0) { ghost = L.bodies[p.k].pos(p.t); ghostT = p.t; }
          else jump = V.frame !== 'target';
          prevK = p.k;
        }
        const s = ptPos(V, p, p.k > 0 ? ghost : null);
        if (first || jump) { ctx.moveTo(s[0], s[1]); first = false; } else ctx.lineTo(s[0], s[1]);
        lastS = s;
      }
      ctx.stroke(); ctx.restore();
      return { ghost: ghostT != null ? { pos: ghost, t: ghostT } : null, end: lastS };
    }
    function apsides(V, pr) {
      // Pe/Ap markers of the osculating orbit at the path's start (when it is a closed orbit around the home planet)
      if (!pr || L.key === 'capture' && V.frame === 'target') return;
      const p0 = pr.pts[0];
      if (p0.k !== 0 || pr.evs.some(e => e.type === 'enter')) return;
      const s0 = pr.s0;
      if (!s0) return;
      const el = P.elements(L, s0, st.t, 0);
      if (el.E >= 0 || el.e < 0.02 || el.ra > L.bound) return;
      const ex = el.ex / el.e, ey = el.ey / el.e, b = L.bodies[0];
      const pe = toS(V, ex * el.rp, ey * el.rp), ap = toS(V, -ex * el.ra, -ey * el.ra);
      ctx.fillStyle = C.orb;
      for (const [q, n, r, d] of [[pe, 'Pe', el.rp, 1], [ap, 'Ap', el.ra, -1]]) {
        ctx.beginPath(); ctx.moveTo(q[0], q[1] - 5); ctx.lineTo(q[0] + 5, q[1]); ctx.lineTo(q[0], q[1] + 5); ctx.lineTo(q[0] - 5, q[1]); ctx.closePath(); ctx.fill();
        const ox = d * ex, oy = -d * ey;
        label(q[0] + ox * 20, q[1] + oy * 20, `${n} ${(r / b.R).toFixed(1)} R`, C.orb, ox > 0.4 ? 'left' : ox < -0.4 ? 'right' : 'center');
      }
    }

    function draw(now) {
      const V = view(), t = st.t, sec = now / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(starsCv, 0, 0, W, H);
      const home = L.bodies[0];

      // orbits and goals
      if (L.key === 'moon') {
        const m = L.bodies[1], mp = m.pos(t);
        ring(V, 0, 0, 1, C.orb, [2, 6], 1, 0.35);
        ring(V, 0, 0, L.start.r, C.orb, [4, 5], 1, 0.5);
        band(V, mp[0], mp[1], L.goal.lo, L.goal.hi, C.ok, 0.13);
        ring(V, mp[0], mp[1], L.goal.r, C.ok, [4, 4], 1.2, 0.8);
        ring(V, mp[0], mp[1], m.soi, C.orb, [3, 6], 1, 0.4);
        const sp = toS(V, mp[0], mp[1] + m.soi);
        if (V.s * m.soi > 30) label(sp[0], sp[1] - 9, 'sphere of influence', C.mut, 'center', 12);
      } else if (L.key === 'raise') {
        band(V, 0, 0, L.goal.lo, L.goal.hi, C.ok, 0.1);
        ring(V, 0, 0, L.goal.r, C.ok, [5, 5], 1.3, 0.85);
        ring(V, 0, 0, L.start.r, C.orb, [4, 5], 1, 0.5);
        const gp = toS(V, 0, L.goal.hi);
        label(gp[0], gp[1] - 12, 'target orbit', C.ok);
      } else {
        if (V.frame !== 'target') ring(V, 0, 0, L.target.D, C.mut, [2, 6], 1, 0.4);
        ring(V, 0, 0, L.start.r, C.orb, [4, 5], 1, 0.4);
      }

      // bodies
      for (const b of L.bodies) {
        const [x, y, r] = planet(V, b, t);
        if (V.s * b.R > 4) label(x, y + r + 14, b.name, C.mut, 'center', 12);
      }

      // prediction
      const pr = st.drag ? st.cand : st.pred;
      if (pr) pr.s0 = st.drag && st.drag.b ? { x: st.s.x, y: st.s.y, vx: st.s.vx + st.drag.b.dvx, vy: st.s.vy + st.drag.b.dvy } : { ...st.s };
      if (st.guide && pr) {
        const res = drawPath(V, pr, st.drag ? '#dfe8ff' : 'rgba(143,176,255,.8)', st.drag ? 2 : 1.4, [6, 5]);
        apsides(V, pr);
        if (L.key === 'moon' && st.cam.to.a !== 'moon' && res) {
          const m = L.bodies[1];
          if (res.ghost) {
            const [gx, gy] = planet(V, m, t, res.ghost.pos);
            band(V, res.ghost.pos[0], res.ghost.pos[1], L.goal.lo, L.goal.hi, C.ok, 0.08);
            label(gx, gy - Math.max(m.soi * V.s, 14) - 10, `Lambert at encounter, ${clock(res.ghost.t)}`, C.mut, 'center', 12);
          } else if (pr.closestBody && pr.closestBody.t > st.t + 0.05) {
            const gp = m.pos(pr.closestBody.t), [gx, gy] = planet(V, m, t, gp);
            ring(V, gp[0], gp[1], m.soi, C.orb, [3, 6], 1, 0.3);
            label(gx, gy - Math.max(m.soi * V.s, 14) - 10, `Lambert when you get closest: missed by ${(pr.closestBody.d / m.soi).toFixed(1)} SOI`, C.mut, 'center', 12);
          }
        }
        const peri = pr.evs.find(e => e.type === 'peri');
        if (peri && L.key === 'moon' && res && pr.out == null) {
          const m = L.bodies[1], inBand = peri.d >= L.goal.lo && peri.d <= L.goal.hi;
          const g = pr.pts[0].k > 0 ? m.pos(t) : res.ghost ? res.ghost.pos : null;
          if (g) {
            const a = m.pos(peri.t), rx = peri.x - a[0], ry = peri.y - a[1], rl = Math.hypot(rx, ry);
            const q = toS(V, g[0] + rx, g[1] + ry), col = inBand ? C.ok : C.mut;
            ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(q[0], q[1] - 5); ctx.lineTo(q[0] + 5, q[1]); ctx.lineTo(q[0], q[1] + 5); ctx.lineTo(q[0] - 5, q[1]); ctx.closePath(); ctx.fill();
            const ox = rx / rl, oy = -ry / rl, big = st.cam.to.a === 'moon';
            label(q[0] + ox * (big ? 26 : 18), q[1] + oy * (big ? 26 : 18) + (big ? 0 : 12), `Pe ${(peri.d / m.R).toFixed(1)} R${inBand ? ', in the band' : ''}`, col, ox > 0.3 ? 'left' : ox < -0.3 ? 'right' : 'center', 12);
          }
        }
        if (L.target && pr.closest) {
          const c = pr.closest, tp = L.target.pos(c.t);
          let q;
          if (V.frame === 'target') { const b = L.target.pos(t); q = toS(V, b[0], b[1]); }
          else q = toS(V, tp[0], tp[1]);
          if (V.frame !== 'target') targetSprite(q[0], q[1], c.t, 0.35);
          const near = c.d < L.target.capR;
          label(q[0], q[1] + (V.frame === 'target' ? -22 : 24), near ? `closest approach inside the envelope, ${clock(c.t)}` : `closest approach ${(c.d / L.target.capR).toFixed(1)}× envelope`, near ? C.ok : C.mut, 'center', 12);
        }
        if (pr.out && res && res.end) {
          const [ex, ey] = res.end;
          if (pr.out.type === 'crash') { ctx.strokeStyle = C.red; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ex - 6, ey - 6); ctx.lineTo(ex + 6, ey + 6); ctx.moveTo(ex + 6, ey - 6); ctx.lineTo(ex - 6, ey + 6); ctx.stroke(); label(ex, ey - 16, 'impact', C.red); }
          if (pr.out.type === 'success' && st.drag) label(ex, ey + 22, 'on target', C.ok, 'center', 14);
          if (pr.out.type === 'lost') label(ex, ey - 14, 'escape', C.red);
        }
      }

      // target (capture level)
      if (L.target) {
        const tp = L.target.pos(t), [x, y] = toS(V, tp[0], tp[1]);
        const er = L.target.capR * V.s;
        if (er > 5) { ctx.save(); ctx.strokeStyle = st.docked ? C.ok : C.acc; ctx.globalAlpha = 0.8; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, er, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
        targetSprite(x, y, st.docked ? 0 : t);
        if (!st.docked) label(x, y + Math.max(er, 12) + 12, 'target', C.mut, 'center', 12);
      }

      // trail
      if (st.trail.length > 1) {
        ctx.save(); ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.strokeStyle = C.acc;
        const n = st.trail.length, chunk = 60;
        for (let i0 = 0; i0 < n - 1; i0 += chunk) {
          ctx.globalAlpha = 0.15 + 0.75 * (i0 + chunk) / n;
          ctx.beginPath();
          for (let i = i0; i <= Math.min(n - 1, i0 + chunk); i++) {
            const tp = st.trail[i], q = ptPos(V, tp, null);
            const jump = i > i0 && V.frame !== 'target' && tp.k !== st.trail[i - 1].k;
            i === i0 || jump ? ctx.moveTo(q[0], q[1]) : ctx.lineTo(q[0], q[1]);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // satellite
      const [sx, sy] = toS(V, st.s.x, st.s.y);
      const k = attractorNow(), el = P.elements(L, st.s, t, k);
      const ang = Math.atan2(-el.vy, el.vx);
      if (st.mode !== 'over' || !st.fx.some(f => f.type === 'flash')) {
        if (st.mode === 'ready' && !st.drag) {
          const pulse = (sec % 1.6) / 1.6;
          ctx.save(); ctx.strokeStyle = C.acc; ctx.globalAlpha = 1 - pulse; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(sx, sy, 12 + pulse * 22, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        }
        for (const f of st.fx) if (f.type === 'plume') {
          const a = 1 - f.age / 0.5;
          if (a > 0) {
            const px = sx + f.ux * 8, py = sy - f.uy * 8, L2 = 10 + 22 * a;
            const g = ctx.createLinearGradient(px, py, px + f.ux * L2, py - f.uy * L2);
            g.addColorStop(0, 'rgba(255,220,200,' + a + ')'); g.addColorStop(1, 'rgba(255,106,77,0)');
            ctx.strokeStyle = g; ctx.lineWidth = 6 * a + 2; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + f.ux * L2, py - f.uy * L2); ctx.stroke();
          }
        }
        satSprite(sx, sy, ang, Math.min(1.25, Math.max(0.85, Math.min(W, H) / 560)));
      }

      // match-velocity helper near the target
      if (L.target && st.guide && !st.docked && st.mode !== 'over') {
        const rt = P.relTarget(L, st.s, t);
        if (rt.d < 0.12 && rt.dv > 1e-4) {
          const maxLen = 0.36 * Math.min(W, H), len = Math.min(1, rt.dv / L.dvMax) * maxLen;
          ctx.save(); ctx.setLineDash([4, 4]); ctx.globalAlpha = 0.85;
          arrow(sx, sy, sx + rt.dvx / rt.dv * len, sy - rt.dvy / rt.dv * len, C.ok, 1.5);
          ctx.restore();
          label(sx + rt.dvx / rt.dv * len, sy - rt.dvy / rt.dv * len - 14, 'match ' + ms(rt.dv), C.ok, 'center', 12);
        }
      }

      // drag arrow
      if (st.drag && st.drag.b) {
        const b = st.drag.b;
        ctx.save(); ctx.globalAlpha = 0.25; ctx.strokeStyle = C.acc; ctx.setLineDash([2, 6]);
        ctx.beginPath(); ctx.arc(sx, sy, b.maxLen * Math.min(1, remaining() / L.dvMax), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        if (b.m > 0) {
          const tx = sx + b.ux * b.len, ty = sy - b.uy * b.len, col = b.clamp ? C.red : C.acc;
          arrow(sx, sy, tx, ty, col, 3);
          const right = b.ux >= 0;
          const lx = tx + (right ? 14 : -14), ly = ty;
          label(lx, ly - 9, `Δv ${ms(b.m)}${b.clamp ? ' (budget)' : ''}`, C.ink, right ? 'left' : 'right', 15);
          const sg = v => (v >= 0 ? '+' : '−') + fmt(Math.abs(v * L.K));
          label(lx, ly + 10, `prograde ${sg(b.pro)} · radial ${sg(b.rad)}`, C.mut, right ? 'left' : 'right', 12);
        }
      }

      // effects
      for (const f of st.fx) {
        if (f.type === 'spark') {
          const a = 1 - f.age / f.life; if (a <= 0) continue;
          const [x, y] = toS(V, f.x, f.y);
          ctx.fillStyle = `rgba(255,${120 + Math.floor(100 * a)},80,${a})`;
          ctx.beginPath(); ctx.arc(x + f.vx * f.age, y + f.vy * f.age + 20 * f.age * f.age, 2.2 * a + 0.6, 0, Math.PI * 2); ctx.fill();
        } else if (f.type === 'flash') {
          const a = 1 - f.age / 0.6; if (a <= 0) continue;
          const [x, y] = toS(V, f.x, f.y);
          ctx.fillStyle = `rgba(255,200,170,${a * 0.8})`;
          ctx.beginPath(); ctx.arc(x, y, 6 + (1 - a) * 30, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    /* ---------- HUD ---------- */
    function hud(force) {
      const k = attractorNow(), el = P.elements(L, st.s, st.t, k), b = L.bodies[k];
      $('h-t').textContent = clock(st.t);
      $('h-frame').textContent = st.docked ? 'Docked' : b.name;
      $('h-dv').textContent = ms(st.dv);
      const fr = Math.min(1, st.dv / L.budget);
      $('h-bar').style.width = (fr * 100).toFixed(1) + '%';
      $('h-bar').style.background = fr > 0.85 ? C.red : C.acc;
      $('h-v1').textContent = (el.r / b.R).toFixed(2) + ' R';
      $('h-v2').textContent = ms(el.speed);
      if (L.goal.type === 'rdv') {
        const rt = P.relTarget(L, st.s, st.t);
        $('h-v3').textContent = (rt.d / L.target.capR).toFixed(1) + '× env.';
        $('h-v4').textContent = ms(rt.dv);
      } else {
        $('h-v3').textContent = (el.rp / b.R).toFixed(2) + ' R';
        $('h-v4').textContent = el.E < 0 ? (el.ra / b.R).toFixed(2) + ' R' : 'escape';
      }
      // contextual guidance
      let m = '', warn = false;
      const n = st.burns.length;
      if (st.mode === 'done') m = 'Mission complete.';
      else if (st.mode === 'over') m = 'Mission lost. Reset and try another plan.';
      else if (remaining() < L.budget * 0.004) { m = 'Tanks dry. Coasting on what you have.'; warn = true; }
      else if (L.key === 'raise') m = n === 0 ? 'Burn prograde, along the direction of motion, to raise the far side of your orbit.' : el.E < 0 && el.ra < L.goal.lo ? 'Apoapsis still below the target. Burn prograde again.' : 'Coast to apoapsis, then burn prograde again to lift the near side.';
      else if (L.key === 'moon') {
        if (k === 1) m = 'Inside Lambert\'s sphere of influence. Burn retrograde near periapsis to get captured in the green band.';
        else if (n === 0) m = 'Wait until Lambert\'s ghost sits on your predicted path, then burn prograde. Coast or pause to pick the moment.';
        else m = 'Coasting to Lambert. Small burns can fix your aim.';
      } else {
        const rt = P.relTarget(L, st.s, st.t);
        const ps = Math.atan2(st.s.y, st.s.x), tp = L.target.pos(st.t), pt = Math.atan2(tp[1], tp[0]);
        const lead = (((pt - ps) * 180 / Math.PI) % 360 + 360) % 360;
        if (rt.d < 0.12) m = 'Close in. Drag along the green arrow to null the relative speed inside the envelope.';
        else if (n === 0) m = `Target leads by ${lead.toFixed(0)}°. You orbit faster, so coast until the lead is about 37°, then burn prograde.`;
        else m = 'Transferring. Burn again near the target to match its velocity.';
      }
      if (force || $('h-msg').textContent !== m) { $('h-msg').textContent = m; $('h-msg').classList.toggle('warn', warn); }
    }
    function syncButtons() {
      const pb = $('b-play');
      pb.textContent = st.mode === 'run' ? 'Pause' : st.mode === 'pause' ? 'Resume' : st.mode === 'ready' ? 'Coast' : 'Restart';
      $('b-warp').textContent = '×' + WARPS[st.warp];
      $('b-guide').setAttribute('aria-pressed', String(st.guide));
      $('b-snap').setAttribute('aria-pressed', String(st.snap));
    }

    /* ---------- loop ---------- */
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      if ((st.mode === 'run' || st.mode === 'done') && !st.drag) stepSim(dt * TS * WARPS[st.warp]);
      if (st.dry && st.mode === 'run' && st.t - st.dry.t > 0.05) {
        const pr = P.propagate(L, st.s, st.t, L.horizon * 1.5, 6000);
        st.dry = null;
        if (!pr.out || pr.out.type !== 'success') setTimeout(() => { if (st.mode === 'run') finish({ type: 'dry' }); }, 1500);
      }
      updateAnchor();
      if (st.cam.b < 1) st.cam.b = Math.min(1, st.cam.b + dt / 0.8);
      for (const f of st.fx) f.age += dt;
      st.fx = st.fx.filter(f => f.age < (f.life || 1));
      st.predAge += dt;
      predict(now);
      draw(now);
      hudT += dt;
      if (hudT > 0.1) { hudT = 0; hud(); }
      if (visible && !document.hidden) requestAnimationFrame(frame); else looping = false;
    }
    function kick() {
      if (!looping && visible && W) { looping = true; last = performance.now(); requestAnimationFrame(frame); }
      else if (!looping && W) { draw(performance.now()); }
    }

    /* ---------- sizing ---------- */
    const box = cv.parentElement;
    const ro = new ResizeObserver(() => {
      W = box.clientWidth; H = box.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!W || !H) return;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      buildStars();
      st.cand = null; if (st.drag) st.drag.key = '';
      kick();
    });
    ro.observe(box);
    const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }, { threshold: [0, 0.35] });
    let inView = 0;
    const io2 = new IntersectionObserver(es => { inView = es[0].intersectionRatio; }, { threshold: [0, 0.35, 0.6] });
    io.observe(cv); io2.observe($('game'));
    document.addEventListener('visibilitychange', kick);

    /* ---------- input ---------- */
    function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function nearSat(x, y, touch) {
      const V = view(), sp = toS(V, st.s.x, st.s.y);
      return Math.hypot(x - sp[0], y - sp[1]) < (touch ? 44 : 30);
    }
    const canBurn = () => (st.mode === 'ready' || st.mode === 'run' || st.mode === 'pause') && remaining() > 1e-6;
    cv.addEventListener('touchstart', e => {
      const t = e.touches[0], r = cv.getBoundingClientRect();
      if (t && canBurn() && nearSat(t.clientX - r.left, t.clientY - r.top, true)) e.preventDefault();
    }, { passive: false });
    cv.addEventListener('pointerdown', e => {
      const [x, y] = local(e);
      if (!canBurn()) return;
      if (!nearSat(x, y, e.pointerType !== 'mouse')) {
        $('g-hint').textContent = 'Grab the satellite itself';
        $('g-hint').classList.remove('off');
        return;
      }
      st.drag = { x, y, was: st.mode, key: '', shift: e.shiftKey, b: null };
      if (st.mode === 'run') st.mode = 'pause';
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      $('g-hint').classList.add('off');
      cv.style.cursor = 'grabbing';
      e.preventDefault();
      kick();
    });
    cv.addEventListener('pointermove', e => {
      const [x, y] = local(e);
      if (st.drag) { st.drag.x = x; st.drag.y = y; st.drag.shift = e.shiftKey; if (!st.guide) st.drag.b = burnFromDrag(); kick(); }
      else cv.style.cursor = canBurn() && nearSat(x, y, false) ? 'grab' : 'crosshair';
    });
    function endDrag(fire) {
      const d = st.drag;
      if (!d) return;
      st.drag = null; st.cand = null;
      cv.style.cursor = 'crosshair';
      const b = burnFromDragFrom(d);
      if (fire && b.m > 1e-5) applyBurn(b);
      else st.mode = d.was === 'run' ? 'run' : d.was;
      syncButtons();
    }
    function burnFromDragFrom(d) { const keep = st.drag; st.drag = d; const b = burnFromDrag(); st.drag = keep; return b; }
    cv.addEventListener('pointerup', () => endDrag(true));
    cv.addEventListener('pointercancel', () => endDrag(false));

    $('b-play').addEventListener('click', () => {
      if (st.mode === 'ready' || st.mode === 'pause') st.mode = 'run';
      else if (st.mode === 'run') st.mode = 'pause';
      else { reset(); return; }
      $('g-hint').classList.add('off');
      syncButtons(); kick();
    });
    $('b-warp').addEventListener('click', () => { st.warp = (st.warp + 1) % WARPS.length; syncButtons(); });
    $('b-reset').addEventListener('click', () => reset());
    $('b-guide').addEventListener('click', () => { st.guide = !st.guide; st.pred = null; st.cand = null; syncButtons(); kick(); });
    $('b-snap').addEventListener('click', () => { st.snap = !st.snap; syncButtons(); });
    $('ov-retry').addEventListener('click', () => reset());
    $('ov-next').addEventListener('click', () => reset((lvIndex + 1) % LV.length));
    for (const b of document.querySelectorAll('.g-tab')) b.addEventListener('click', () => reset(+b.dataset.level));
    document.addEventListener('dv:level', e => reset(e.detail));
    document.addEventListener('keydown', e => {
      if (inView < 0.35 || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest && e.target.closest('input, textarea, button, a, select')) return;
      if (e.key === ' ') { e.preventDefault(); $('b-play').click(); }
      else if (e.key === 'r' || e.key === 'R') reset();
    });

    reset(0);
    tabsBest();

    // Test hook: lets automated checks drive the sim without a mouse.
    window.__dvc = {
      get state() { return st; }, get level() { return L; }, levels: LV, reset,
      burn(dvx, dvy) { applyBurn({ dvx, dvy, m: Math.hypot(dvx, dvy), ux: dvx / Math.hypot(dvx, dvy), uy: dvy / Math.hypot(dvx, dvy) }); },
      run(dt) { st.mode = st.mode === 'ready' || st.mode === 'pause' ? 'run' : st.mode; const n = Math.ceil(dt / 0.01); for (let i = 0; i < n && (st.mode === 'run' || st.mode === 'done'); i++) stepSim(Math.min(0.01, dt - i * 0.01)); },
      satScreen() { const V = view(); return toS(V, st.s.x, st.s.y); },
    };
  }
}

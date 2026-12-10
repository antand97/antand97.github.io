/* Thruster dispatch toy: 8 canted thrusters on a square bus (top view).
   For a commanded planar wrench w = (Fx, Fy, Tz) it solves
       min sum(u)  s.t.  A u = w,  u >= 0
   exactly by visiting every basic solution (3 thrusters at a time). */
{
  'use strict';
  const svg = document.getElementById('disp-svg');
  if (svg) {
    const read = document.getElementById('disp-read');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const c = 15 * Math.PI / 180, cs = Math.cos(c), sn = Math.sin(c);
    // corners in math axes (y up); per corner an x-facing (A) and a y-facing (B) nozzle
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    const T = [];
    corners.forEach(([sx, sy]) => {
      T.push({ p: [sx, sy], f: [-sx * cs, -sy * sn] });
      T.push({ p: [sx, sy], f: [-sx * sn, -sy * cs] });
    });
    T.forEach((t, i) => { t.id = 'T' + (i + 1); t.tau = t.p[0] * t.f[1] - t.p[1] * t.f[0]; });

    const CMDS = [
      { w: [1, 0, 0], name: 'push +x' },
      { w: [0, 1, 0], name: 'push +y' },
      { w: [0, 0, 0.8], name: 'spin counterclockwise' },
      { w: [0.6, -0.5, -0.45], name: 'push and spin' },
    ];

    function det3(m) {
      return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    }
    function solve(w) {
      const col = t => [t.f[0], t.f[1], t.tau];
      let best = null;
      for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) for (let k = j + 1; k < 8; k++) {
        const a = col(T[i]), b = col(T[j]), d = col(T[k]);
        const M = [[a[0], b[0], d[0]], [a[1], b[1], d[1]], [a[2], b[2], d[2]]];
        const D = det3(M);
        if (Math.abs(D) < 1e-9) continue;
        const u = [0, 1, 2].map(n => {
          const Mn = M.map(r => r.slice());
          for (let r = 0; r < 3; r++) Mn[r][n] = w[r];
          return det3(Mn) / D;
        });
        if (u.some(v => v < -1e-9)) continue;
        const cost = u[0] + u[1] + u[2];
        if (!best || cost < best.cost - 1e-12) best = { cost, u: [[i, u[0]], [j, u[1]], [k, u[2]]] };
      }
      const out = new Array(8).fill(0);
      if (best) best.u.forEach(([i, v]) => { out[i] = Math.max(0, v); });
      return { u: out, cost: best ? best.cost : NaN };
    }

    // drawing: viewBox 400 x 340, bus centre (200,170), half size 70 px
    const CX = 200, CY = 170, S = 70;
    const P = (x, y) => [CX + x * S, CY - y * S];
    let html = `<defs><linearGradient id="dp-pl" x1="0" x2="1"><stop offset="0" stop-color="#ffd2c4"/><stop offset=".35" stop-color="#ff6a4d"/><stop offset="1" stop-color="#ff6a4d" stop-opacity="0"/></linearGradient></defs>`;
    html += `<rect x="${CX - S}" y="${CY - S}" width="${2 * S}" height="${2 * S}" rx="8" fill="#e8c26a" stroke="#8a6a1e" stroke-width="2"/>`;
    for (let i = -3; i <= 3; i++) html += `<path d="M${CX - S + 10} ${CY + i * 22} h${2 * S - 20}" stroke="#c9a14a" stroke-width="1"/>`;
    html += `<circle cx="${CX}" cy="${CY}" r="7" fill="none" stroke="#5a4313" stroke-width="2"/><path d="M${CX - 7} ${CY}h14M${CX} ${CY - 7}v14" stroke="#5a4313" stroke-width="2"/>`;
    html += `<g id="dp-plumes"></g>`;
    T.forEach((t, i) => {
      const [x, y] = P(t.p[0], t.p[1]);
      const ex = -t.f[0], ey = -t.f[1]; // exhaust direction (math axes)
      const ang = Math.atan2(-ey, ex) * 180 / Math.PI;
      html += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})"><path d="M2 -5 L14 -8 L14 8 L2 5Z" fill="#454d73" stroke="#9db4ff" stroke-width="1.2"/></g>`;
      const lx = x + ex * 94, ly = y - ey * 94;
      html += `<text x="${lx.toFixed(1)}" y="${(ly + 5).toFixed(1)}" text-anchor="middle" font-size="16" font-family="JetBrains Mono, monospace" fill="#a9b3dc" stroke="#0b1130" stroke-width="4" paint-order="stroke" id="dp-l${i}">${t.id}</text>`;
    });
    corners.forEach(([sx, sy]) => {
      const [x, y] = P(sx, sy);
      html += `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" rx="3" fill="#252c4d" stroke="#9db4ff" stroke-width="1.2"/>`;
    });
    html += `<g id="dp-cmd"></g>`;
    svg.innerHTML = html;
    const plumes = svg.querySelector('#dp-plumes'), cmdG = svg.querySelector('#dp-cmd');

    let cur = new Array(8).fill(0), target = new Array(8).fill(0), idx = 0, auto = !reduce, last = 0, since = 0, on = false;

    function setCmd(i) {
      idx = i;
      const { u, cost } = solve(CMDS[i].w);
      const peak = Math.max(...u, 1e-9);
      target = u.map(v => v / Math.max(1, peak));
      const firing = u.map((v, k) => [k, v]).filter(([, v]) => v > 1e-6);
      read.textContent = firing.length
        ? `Command ${CMDS[i].name} · firing ${firing.map(([k, v]) => `${T[k].id} ${v.toFixed(2)}`).join(', ')} · total ${cost.toFixed(2)}`
        : 'No feasible dispatch';
      for (const b of document.querySelectorAll('.disp-ctl button')) b.classList.toggle('on', +b.dataset.cmd === i);
      T.forEach((t, k) => svg.querySelector('#dp-l' + k).setAttribute('fill', u[k] > 1e-6 ? '#ff9a82' : '#a9b3dc'));
      // command glyphs: force arrow and torque arc
      const w = CMDS[i].w, fl = Math.hypot(w[0], w[1]);
      let g = '';
      if (fl > 1e-6) {
        const ux = w[0] / fl, uy = w[1] / fl, L = 30 + 34 * fl;
        const x2 = CX + ux * L, y2 = CY - uy * L;
        g += `<path d="M${CX} ${CY} L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="#eef1ff" stroke-width="4" stroke-linecap="round"/>`;
        g += `<path d="M${(x2 + ux * 10).toFixed(1)} ${(y2 - uy * 10).toFixed(1)} L${(x2 - uy * 7).toFixed(1)} ${(y2 - ux * 7).toFixed(1)} L${(x2 + uy * 7).toFixed(1)} ${(y2 + ux * 7).toFixed(1)}Z" fill="#eef1ff"/>`;
      }
      if (Math.abs(w[2]) > 1e-6) {
        const r = 46, s = w[2] > 0 ? 1 : -1;
        const a0 = s > 0 ? -0.6 : 0.6 + Math.PI, a1 = s > 0 ? 1.4 : Math.PI - 1.4;
        const x0 = CX + r * Math.cos(a0), y0 = CY - r * Math.sin(a0), x1 = CX + r * Math.cos(a1), y1 = CY - r * Math.sin(a1);
        g += `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 ${s > 0 ? 0 : 1} ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="#eef1ff" stroke-width="3.5" stroke-linecap="round"/>`;
        const tx = -Math.sin(a1) * s, ty = Math.cos(a1) * s; // tangent (math axes)
        g += `<path d="M${(x1 + tx * 10).toFixed(1)} ${(y1 - ty * 10).toFixed(1)} L${(x1 - ty * 7).toFixed(1)} ${(y1 - tx * 7).toFixed(1)} L${(x1 + ty * 7).toFixed(1)} ${(y1 + tx * 7).toFixed(1)}Z" fill="#eef1ff"/>`;
      }
      cmdG.innerHTML = g;
    }

    function drawPlumes(flick) {
      let h = '';
      T.forEach((t, k) => {
        const u = cur[k];
        if (u < 0.02) return;
        const [x, y] = P(t.p[0], t.p[1]);
        const ex = -t.f[0], ey = -t.f[1];
        const ang = Math.atan2(-ey, ex) * 180 / Math.PI;
        const L = 20 + 52 * u * (1 + flick * (Math.random() - 0.5) * 0.12), Wd = 8 + 5 * u;
        h += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})" opacity="${(0.35 + 0.65 * u).toFixed(2)}"><path d="M14 -${Wd * 0.8} L${(14 + L).toFixed(1)} 0 L14 ${Wd * 0.8}Z" fill="url(#dp-pl)"/></g>`;
      });
      plumes.innerHTML = h;
    }

    function tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      const k = 1 - Math.exp(-dt * 8);
      cur = cur.map((v, i) => v + (target[i] - v) * k);
      drawPlumes(1);
      if (auto) { since += dt; if (since > 3.2) { since = 0; setCmd((idx + 1) % CMDS.length); } }
      if (on) requestAnimationFrame(tick);
    }

    for (const b of document.querySelectorAll('.disp-ctl button')) {
      b.addEventListener('click', () => { auto = false; setCmd(+b.dataset.cmd); if (reduce) { cur = target.slice(); drawPlumes(0); } });
    }
    setCmd(0);
    if (reduce) { cur = target.slice(); drawPlumes(0); }
    else {
      const io = new IntersectionObserver(es => {
        const vis = es[0].isIntersecting;
        if (vis && !on) { on = true; last = performance.now(); requestAnimationFrame(tick); }
        on = vis;
      });
      io.observe(svg);
    }
    window.__dispatch = { solve, T };
  }
}

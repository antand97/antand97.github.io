/* Page furniture: mission clock, hero orbit plot, mission patches, flight log, contact, easter egg. */
{
  'use strict';
  const $ = id => document.getElementById(id);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';

  /* Mission elapsed time since joining Thales Alenia Space (June 2023). */
  const start = new Date(2023, 5, 1, 9, 0, 0);
  const pad = n => String(n).padStart(2, '0');
  function met() {
    const now = new Date();
    let y = now.getFullYear() - start.getFullYear();
    let anniv = new Date(start); anniv.setFullYear(start.getFullYear() + y);
    if (anniv > now) { y--; anniv = new Date(start); anniv.setFullYear(start.getFullYear() + y); }
    let s = Math.floor((now - anniv) / 1000);
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    $('met-val').textContent = `T+ ${y}y ${d}d ${pad(h)}:${pad(m)}:${pad(s)}`;
    const yrs = (now - start) / (365.25 * 86400e3);
    $('yrs').textContent = (Math.floor(yrs * 2) / 2).toFixed(1).replace('.0', '');
  }
  met();
  setInterval(met, 1000);
  $('yr').textContent = new Date().getFullYear();

  /* Hero: a transfer from a parking orbit to a moon, satellite moving with Kepler timing. */
  const fig = $('hero-fig'), svg = $('hero-svg');
  let G = null, heroOn = false, t0 = 0;
  function rng(seed) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }

  function heroDraw() {
    const W = fig.clientWidth, H = fig.clientHeight;
    if (!W || !H) return;
    const wide = window.innerWidth >= 1024;
    const cx = wide ? W * 0.72 : W * 0.5, cy = wide ? H * 0.5 : H * 0.53;
    const u = wide ? Math.min(W * 0.24, H * 0.39) : Math.min(W * 0.4, H * 0.42);
    const alpha = (wide ? 200 : 214) * Math.PI / 180;
    const cap = 0.14, rp = 0.3, ra = 1 - cap, a = (rp + ra) / 2, e = (ra - rp) / (ra + rp);
    const X = (r, th) => cx + r * u * Math.cos(th), Y = (r, th) => cy - r * u * Math.sin(th);
    const moonTh = alpha + Math.PI, mx = X(1, moonTh), my = Y(1, moonTh);
    G = { cx, cy, u, alpha, rp, ra, a, e, X, Y, mx, my, cap, moonTh };

    const R = rng(7);
    let stars = '';
    const n = Math.min(380, Math.round(W * H / 2600));
    for (let i = 0; i < n; i++) {
      const x = R() * W, y = R() * H, r = R() < 0.06 ? 1.4 : 0.4 + R() * 0.8;
      stars += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="#fff" opacity="${(0.25 + R() * 0.6).toFixed(2)}"/>`;
    }
    const arc = (n1, n2, steps) => {
      let d = '';
      for (let i = 0; i <= steps; i++) {
        const nu = n1 + (n2 - n1) * i / steps, r = a * (1 - e * e) / (1 + e * Math.cos(nu)), th = alpha - nu;
        d += (i ? 'L' : 'M') + X(r, th).toFixed(1) + ' ' + Y(r, th).toFixed(1);
      }
      return d;
    };
    const Rp = 0.17 * u, px = X(rp, alpha), py = Y(rp, alpha);
    // velocity at periapsis for clockwise motion: (sin th, -cos th) in math axes
    const tx = Math.sin(alpha), ty = -Math.cos(alpha);
    const arrow = (x, y, dx, dy, len, col) => {
      const x2 = x + dx * len, y2 = y - dy * len, hx = -dx, hy = dy, s = 9;
      const nx = -hy, ny = hx;
      return `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="2.5" stroke-linecap="round"/>` +
        `<path d="M${x2.toFixed(1)} ${y2.toFixed(1)} L${(x2 + hx * s + nx * s * 0.55).toFixed(1)} ${(y2 + hy * s + ny * s * 0.55).toFixed(1)} L${(x2 + hx * s - nx * s * 0.55).toFixed(1)} ${(y2 + hy * s - ny * s * 0.55).toFixed(1)}Z" fill="${col}"/>`;
    };
    // capture burn where the transfer meets the capture orbit, against the direction of motion
    const cxp = X(ra, moonTh), cyp = Y(ra, moonTh);
    const lab1x = px + Math.cos(alpha) * 0.1 * u, lab1y = py - Math.sin(alpha) * 0.1 * u + 0.06 * u;
    const crater = (dx, dy, r) => `<circle cx="${(mx + dx * 0.065 * u).toFixed(1)}" cy="${(my + dy * 0.065 * u).toFixed(1)}" r="${(r * 0.065 * u).toFixed(1)}" fill="#7b8099" opacity=".55"/>`;

    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `
<defs>
  <radialGradient id="hp" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#7aa0ff"/><stop offset=".45" stop-color="#2b4bff"/><stop offset="1" stop-color="#0b1660"/></radialGradient>
  <radialGradient id="hs" cx="78%" cy="80%" r="75%"><stop offset=".25" stop-color="#03050f" stop-opacity=".85"/><stop offset=".75" stop-color="#03050f" stop-opacity="0"/></radialGradient>
  <radialGradient id="ha" cx="50%" cy="50%" r="50%"><stop offset=".82" stop-color="#6f9bff" stop-opacity="0"/><stop offset=".88" stop-color="#6f9bff" stop-opacity=".45"/><stop offset="1" stop-color="#6f9bff" stop-opacity="0"/></radialGradient>
  <radialGradient id="hm" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#e6e8f2"/><stop offset="1" stop-color="#7e839c"/></radialGradient>
  <clipPath id="hc"><circle cx="${cx}" cy="${cy}" r="${Rp}"/></clipPath>
</defs>
<g>${stars}</g>
<circle cx="${cx}" cy="${cy}" r="${u}" fill="none" stroke="#8fb0ff" stroke-opacity=".35" stroke-dasharray="2 7"/>
<circle cx="${cx}" cy="${cy}" r="${rp * u}" fill="none" stroke="#8fb0ff" stroke-opacity=".75" stroke-width="1.5"/>
<path d="${arc(0, Math.PI, 90)}" fill="none" stroke="#ff6a4d" stroke-opacity=".45" stroke-width="1.6" stroke-dasharray="6 6"/>
<path id="h-flown" d="" fill="none" stroke="#ff6a4d" stroke-width="2.6" stroke-linecap="round"/>
<circle cx="${cx}" cy="${cy}" r="${Rp * 1.2}" fill="url(#ha)"/>
<circle cx="${cx}" cy="${cy}" r="${Rp}" fill="url(#hp)"/>
<g clip-path="url(#hc)" fill="none" stroke="#fff" stroke-linecap="round" opacity=".35">
  <path d="M${cx - Rp * .9} ${cy - Rp * .25} q${Rp * .5} ${-Rp * .3} ${Rp * 1.1} 0 t${Rp * .9} ${Rp * .1}" stroke-width="${Rp * .09}"/>
  <path d="M${cx - Rp * .6} ${cy + Rp * .35} q${Rp * .45} ${-Rp * .2} ${Rp * .9} 0" stroke-width="${Rp * .07}"/>
  <path d="M${cx - Rp * .2} ${cy - Rp * .7} q${Rp * .3} ${-Rp * .12} ${Rp * .7} 0" stroke-width="${Rp * .06}"/>
</g>
<circle cx="${cx}" cy="${cy}" r="${Rp}" fill="url(#hs)"/>
<circle cx="${mx}" cy="${my}" r="${G.cap * u}" fill="none" stroke="#4fe0a0" stroke-opacity=".7" stroke-dasharray="3 5"/>
<circle cx="${mx}" cy="${my}" r="${0.065 * u}" fill="url(#hm)"/>
${crater(-0.3, -0.2, 0.22)}${crater(0.25, 0.3, 0.16)}${crater(0.05, -0.45, 0.12)}
<circle cx="${mx}" cy="${my}" r="${0.065 * u}" fill="url(#hs)"/>
<g id="h-arrows">
  ${arrow(px, py, tx, ty, 0.2 * u, '#ff6a4d')}
  ${arrow(cxp, cyp, -Math.sin(moonTh), Math.cos(moonTh), 0.12 * u, '#ff6a4d')}
</g>
<circle id="h-flash" cx="${px}" cy="${py}" r="0" fill="none" stroke="#ffb19f" stroke-width="2" opacity="0"/>
<circle id="h-flash2" cx="${cxp}" cy="${cyp}" r="0" fill="none" stroke="#ffb19f" stroke-width="2" opacity="0"/>
<text x="${lab1x.toFixed(1)}" y="${(lab1y + 8).toFixed(1)}" fill="#ffc2b3" text-anchor="end">Δv₁ injection</text>
<text x="${mx.toFixed(1)}" y="${(my - G.cap * u - 12).toFixed(1)}" fill="#ffc2b3" text-anchor="middle">Δv₂ capture</text>
<text x="${(cx).toFixed(1)}" y="${(cy + rp * u + 22).toFixed(1)}" fill="#a9b3dc" text-anchor="middle">parking orbit</text>
<g id="h-sat">
  <rect x="-15" y="-3" width="9" height="6" fill="#3156ff" stroke="#b7c6ff" stroke-width=".8"/>
  <rect x="6" y="-3" width="9" height="6" fill="#3156ff" stroke="#b7c6ff" stroke-width=".8"/>
  <rect x="-5" y="-4.5" width="10" height="9" rx="1.5" fill="#e8c26a" stroke="#8a6a1e" stroke-width=".8"/>
</g>`;
    heroFrame(performance.now());
  }

  const T0 = 2.2, T1 = 5.2, T2 = 3.2, TF = 0.6, LOOP = T0 + T1 + T2 + TF;
  function kepler(M, e) { let E = M; for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return E; }
  function heroFrame(now) {
    if (!G) return;
    const { cx, cy, u, alpha, rp, a, e, X, Y, mx, my } = G;
    let tl = reduce ? T0 + T1 * 0.58 : ((now - t0) / 1000) % LOOP;
    let x, y, th, nu = 0, op = 1;
    const sat = $('h-sat'), flown = $('h-flown');
    if (!sat) return;
    if (tl < T0) {
      th = alpha + (1 - tl / T0) * 4.4;
      x = X(rp, th); y = Y(rp, th);
    } else if (tl < T0 + T1) {
      const M = Math.PI * (tl - T0) / T1, E = kepler(M, e);
      nu = 2 * Math.atan(Math.sqrt((1 + e) / (1 - e)) * Math.tan(E / 2));
      const r = a * (1 - e * Math.cos(E)); th = alpha - nu;
      x = X(r, th); y = Y(r, th);
    } else {
      nu = Math.PI;
      const tt = Math.min(tl - T0 - T1, T2), ph = G.moonTh + Math.PI + tt / T2 * Math.PI * 2.4;
      x = mx + G.cap * u * Math.cos(ph); y = my - G.cap * u * Math.sin(ph);
      if (tl > T0 + T1 + T2) op = 1 - (tl - T0 - T1 - T2) / TF;
    }
    let d = '';
    if (nu > 0) for (let i = 0; i <= 48; i++) {
      const v = nu * i / 48, r = a * (1 - e * e) / (1 + e * Math.cos(v));
      d += (i ? 'L' : 'M') + X(r, alpha - v).toFixed(1) + ' ' + Y(r, alpha - v).toFixed(1);
    }
    flown.setAttribute('d', d);
    flown.setAttribute('opacity', op);
    const ang = G.last ? Math.atan2(y - G.last[1], x - G.last[0]) * 180 / Math.PI : 0;
    G.last = [x, y];
    sat.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(ang + 90).toFixed(1)})`);
    sat.setAttribute('opacity', op);
    const fl = (id, t) => {
      const f = $(id), k = t >= 0 && t < 0.7 ? t / 0.7 : -1;
      f.setAttribute('r', k < 0 ? 0 : 4 + k * 26);
      f.setAttribute('opacity', k < 0 ? 0 : 1 - k);
    };
    fl('h-flash', reduce ? -1 : tl - T0);
    fl('h-flash2', reduce ? -1 : tl - T0 - T1);
  }
  function heroLoop(now) { heroFrame(now); if (heroOn && !reduce) requestAnimationFrame(heroLoop); }
  const heroRO = new ResizeObserver(() => heroDraw());
  heroRO.observe(fig);
  const heroIO = new IntersectionObserver(es => {
    const on = es[0].isIntersecting && !document.hidden;
    if (on && !heroOn) { heroOn = true; if (!t0) t0 = performance.now(); requestAnimationFrame(heroLoop); }
    heroOn = on;
  });
  heroIO.observe(fig);

  /* Mission patches. */
  const SCENES = {
    ios: {
      top: 'IOS DEMO', bottom: 'ASI · PHASE B1–B2', label: 'IOS Demo', rim: '#e8c26a', sky: ['#1a2a8a', '#070b26'],
      art: `<circle cx="100" cy="206" r="84" fill="#2b4bff"/><circle cx="100" cy="206" r="84" fill="none" stroke="#9cc1ff" stroke-width="2"/><circle cx="100" cy="206" r="90" fill="none" stroke="#6f9bff" stroke-opacity=".35" stroke-width="5"/>
        <path d="M30 128 Q100 70 170 126" fill="none" stroke="#8fb0ff" stroke-width="1.5" stroke-dasharray="4 4"/>
        <g transform="translate(78 102)"><rect x="-34" y="-4" width="22" height="8" fill="#3156ff" stroke="#9db4ff"/><rect x="-10" y="-9" width="20" height="18" rx="2" fill="#e8c26a" stroke="#8a6a1e"/><path d="M10 -3 L19 -12 L28 -8" fill="none" stroke="#dfe4fb" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></g>
        <g transform="translate(124 88) rotate(-12)"><rect x="-8" y="-8" width="16" height="16" rx="2" fill="#c9d1ea" stroke="#7d86a8"/><rect x="9" y="-4" width="22" height="8" fill="#3156ff" stroke="#9db4ff"/><circle cx="-9" cy="2" r="2.5" fill="#ff6a4d"/></g>`,
    },
    erase: {
      top: 'ERASE', bottom: 'ESA · PHASE 0', label: 'ERASE', rim: '#ff6a4d', sky: ['#24196a', '#080824'],
      art: `<g fill="#fff" opacity=".7"><circle cx="60" cy="70" r="1"/><circle cx="140" cy="140" r="1.2"/><circle cx="82" cy="150" r=".9"/><circle cx="150" cy="70" r="1"/></g>
        <path d="M46 146 Q70 126 82 120" fill="none" stroke="#ff6a4d" stroke-width="1.6" stroke-dasharray="3 4"/>
        <path d="M84 112 Q98 102 106 98" fill="none" stroke="#ff6a4d" stroke-width="1.6" stroke-dasharray="1 4" stroke-linecap="round"/>
        <g transform="translate(74 120) rotate(-30)"><rect x="-24" y="-3" width="12" height="6" fill="#3156ff" stroke="#9db4ff"/><rect x="12" y="-3" width="12" height="6" fill="#3156ff" stroke="#9db4ff"/><rect x="-8" y="-7" width="16" height="14" rx="2" fill="#e8c26a" stroke="#8a6a1e"/><path d="M-5 -7 L-8 -15 M5 -7 L8 -15" stroke="#dfe4fb" stroke-width="2" stroke-linecap="round"/></g>
        <g transform="translate(122 88) rotate(28)"><rect x="-10" y="-10" width="20" height="20" rx="2" fill="#c9d1ea" stroke="#7d86a8"/><rect x="12" y="-5" width="24" height="10" fill="#3156ff" stroke="#9db4ff" transform="rotate(14 12 0)"/><path d="M-10 0 L-18 3" stroke="#9db4ff" stroke-width="2"/></g>
        <path d="M100 66 A28 28 0 0 1 148 78" fill="none" stroke="#ff6a4d" stroke-width="2.4"/><path d="M150 72 L149 84 L140 78Z" fill="#ff6a4d"/>
        <path d="M144 110 A28 28 0 0 1 98 106" fill="none" stroke="#ff6a4d" stroke-width="2.4"/><path d="M95 112 L96 100 L105 107Z" fill="#ff6a4d"/>`,
    },
    solaris: {
      top: 'SOLARIS', bottom: 'ESA · PHASE 0–A', label: 'SOLARIS', rim: '#8fb0ff', sky: ['#132a7a', '#060a22'],
      art: `<circle cx="62" cy="64" r="10" fill="#ffd36b"/><g stroke="#ffd36b" stroke-width="2" stroke-linecap="round"><path d="M62 46v-6M62 82v6M44 64h-6M80 64h6M49 51l-4-4M75 77l4 4M49 77l-4 4M75 51l4-4"/></g>
        <g transform="translate(106 104) rotate(-14) skewX(-22)">${Array.from({ length: 18 }, (_, i) => `<rect x="${-45 + (i % 6) * 15}" y="${-17 + Math.floor(i / 6) * 12}" width="13" height="10" fill="#2b4bff" stroke="#9db4ff" stroke-width=".7"/>`).join('')}<path d="M-47 -19 H47 M0 -19 V19" stroke="#dfe4fb" stroke-width="1.2"/></g>
        <circle cx="150" cy="156" r="20" fill="#2b4bff"/><circle cx="150" cy="156" r="20" fill="none" stroke="#9cc1ff" stroke-width="1.5"/>
        <path d="M120 122 q4 6 0 10 t0 10 t4 8" fill="none" stroke="#ff6a4d" stroke-width="1.8" stroke-dasharray="3 3"/>`,
    },
    thrusters: {
      top: 'THRUSTER LAYOUT', bottom: 'SPRINGER MONOGRAPH', label: 'Thruster layout monograph', rim: '#ff6a4d', sky: ['#162a86', '#070b26'],
      art: `<path d="M66 66 L46 50 L54 46Z M134 134 L154 150 L146 154Z" fill="#ff8a6d" opacity=".9"/>
        <rect x="72" y="72" width="56" height="56" rx="4" fill="#e8c26a" stroke="#8a6a1e" stroke-width="1.5"/><path d="M72 90 L90 72 M72 110 L110 72 M80 128 L128 80 M100 128 L128 100" stroke="#c9a14a" stroke-width="1"/>
        ${[[72, 72], [128, 72], [72, 128], [128, 128]].map(([x, y]) => `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" rx="2" fill="#252c4d" stroke="#9db4ff"/>`).join('')}
        <path d="M100 100 L100 58" stroke="#eef1ff" stroke-width="3" stroke-linecap="round"/><path d="M100 50 L94 60 L106 60Z" fill="#eef1ff"/>`,
    },
  };
  function patch(kind) {
    const p = SCENES[kind], id = 'p-' + kind;
    return `<svg viewBox="0 0 200 200" role="img" aria-label="${p.label} mission patch">
<defs>
  <path id="${id}-t" d="M34 100 A66 66 0 0 1 166 100"/>
  <path id="${id}-b" d="M21 100 A79 79 0 0 0 179 100"/>
  <clipPath id="${id}-c"><circle cx="100" cy="100" r="58"/></clipPath>
  <radialGradient id="${id}-g" cx="45%" cy="35%" r="70%"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="1" stop-color="${p.sky[1]}"/></radialGradient>
</defs>
<circle cx="100" cy="100" r="97" fill="${p.rim}"/>
<circle cx="100" cy="100" r="92" fill="#0b1130"/>
<circle cx="100" cy="100" r="88" fill="none" stroke="${p.rim}" stroke-opacity=".35" stroke-dasharray="1 4"/>
<circle cx="100" cy="100" r="60" fill="url(#${id}-g)"/>
<g clip-path="url(#${id}-c)">${p.art}</g>
<circle cx="100" cy="100" r="60" fill="none" stroke="${p.rim}" stroke-width="3"/>
<text font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="${p.top.length > 10 ? 15 : 19}" letter-spacing="${p.top.length > 10 ? 1 : 3}" fill="#eef1ff"><textPath href="#${id}-t" startOffset="50%" text-anchor="middle">${p.top}</textPath></text>
<text font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="600" font-size="13" letter-spacing="1.5" fill="#c3cdf5"><textPath href="#${id}-b" startOffset="50%" text-anchor="middle">${p.bottom}</textPath></text>
<path d="M14 100 l3 -3 l3 3 l-3 3z M180 100 l3 -3 l3 3 l-3 3z" fill="${p.rim}"/>
</svg>`;
  }
  for (const el of document.querySelectorAll('[data-patch]')) el.innerHTML = patch(el.dataset.patch);

  /* Flight log: a Gantt at true time scale. */
  const now = new Date();
  const nowY = now.getFullYear() + now.getMonth() / 12 + now.getDate() / 365;
  const A = 2016, B = now.getFullYear() + 1;
  const pct = y => ((y - A) / (B - A) * 100).toFixed(2) + '%';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const rows = [
    ['BSc Aerospace', 'Politecnico di Torino', [2016, 9], [2019, 10], 'edu'],
    ['MSc Aerospace', 'Politecnico di Torino', [2019, 10], [2022, 7], 'edu'],
    ["Master's thesis", 'AerisGate', [2022, 3], [2022, 7], 'work'],
    ['Flight dynamics', 'AerisGate, freelance', [2022, 9], [2023, 2], 'work'],
    ['Software engineer', 'TXT e-tech', [2023, 4], [2023, 6], 'work'],
    ['Mission analyst', 'Thales Alenia Space', [2023, 6], null, 'work'],
    ['IOS Demo', 'ASI, Phase B1–B2', [2023, 6], null, 'mis'],
    ['SOLARIS', 'ESA, Phase 0–A', [2023, 7], [2023, 12], 'mis'],
    ['ERASE', 'ESA, Phase 0', [2026, 6], [2026, 10], 'mis'],
  ];
  const yr = ([y, m]) => y + (m - 1) / 12;
  let ticks = '', grid = '';
  for (let y = A; y <= B; y++) {
    ticks += `<span class="${(y - A) % 2 ? 'odd' : ''}" style="left:${pct(y)}">${y}</span>`;
    grid += `<i style="left:${pct(y)}"></i>`;
  }
  grid += `<i class="today" style="left:${pct(nowY)}"></i>`;
  $('gantt').innerHTML = `<div class="g-axis"><span></span><div class="g-ticks">${ticks}</div></div>` +
    rows.map(([l, s, a, b, c]) => {
      const x0 = yr(a), x1 = b ? yr(b) + 1 / 12 : nowY;
      const when = `${MON[a[1] - 1]} ${a[0]} – ${b ? MON[b[1] - 1] + ' ' + b[0] : 'now'}`;
      return `<div class="g-row"><span><b>${l}</b>${s}</span><div class="g-track"><i class="${c}${b ? '' : ' now'}" style="left:${pct(x0)};width:${pct(x1 - x0 + A)}" title="${when}"></i></div></div>`;
    }).join('') + `<div class="g-grid">${grid}</div>`;

  /* Contact: assemble the address in script to keep it away from simple scrapers. */
  const user = 'andreamusacchio97', dom = 'gmail.com';
  $('mail').href = 'mailto:' + user + '@' + dom;
  $('mail-txt').textContent = user + '@' + dom;

  /* Links that open a specific Δv challenge level. */
  for (const a of document.querySelectorAll('a[data-level]')) {
    a.addEventListener('click', () => document.dispatchEvent(new CustomEvent('dv:level', { detail: +a.dataset.level })));
  }

  /* Easter egg: type "hohmann" anywhere. */
  let buf = '';
  const toast = $('toast');
  let toastT = 0;
  function say(text) {
    toast.textContent = text; toast.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { toast.hidden = true; }, 4200);
  }
  document.addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, textarea')) return;
    buf = (buf + (e.key || '')).slice(-7).toLowerCase();
    if (buf === 'hohmann') {
      say('Hohmann transfer executed: two burns, minimum Δv between circular orbits. Walter would approve.');
      if (!reduce) {
        const s = document.createElementNS(NS, 'svg');
        s.setAttribute('viewBox', '0 0 44 24'); s.setAttribute('class', 'flyby');
        s.innerHTML = '<rect x="0" y="8" width="14" height="8" fill="#3156ff" stroke="#b7c6ff"/><rect x="30" y="8" width="14" height="8" fill="#3156ff" stroke="#b7c6ff"/><rect x="15" y="5" width="14" height="14" rx="2" fill="#e8c26a" stroke="#8a6a1e"/>';
        document.body.appendChild(s);
        setTimeout(() => s.remove(), 3400);
      }
    }
  });
  console.log('%cHello, fellow flight dynamicist.', 'font: 600 14px sans-serif; color: #ff6a4d', '\nThe Δv challenge integrator lives in js/dv-physics.js (RK4, patched conics). Type "hohmann" anywhere on the page.');
}

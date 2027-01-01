#!/usr/bin/env node
// Spider-web commit banner generator. No dependencies, Node 18+.
// Reads your latest push events from the GitHub API and writes an animated spider.svg.
//
// Env:
//   GH_USER       GitHub username (default: aryansinghal563)
//   GH_TOKEN      token. Default Actions token = public commits only.
//                 A classic PAT with `repo` scope also returns private pushes.
//   SHOW_PRIVATE  "true" to draw private pushes as anonymous lock nodes (default "false")
//   OUT           output path (default spider.svg)
//   MOCK          path to a JSON file [{hash,priv}] for offline testing

const fs = require('fs');

const USER = process.env.GH_USER || 'aryansinghal563';
const TOKEN = process.env.GH_TOKEN || '';
const SHOW_PRIVATE = String(process.env.SHOW_PRIVATE || 'false') === 'true';
const OUT = process.env.OUT || 'spider.svg';
const MAX_NODES = 7;

async function loadCommits() {
  if (process.env.MOCK) return JSON.parse(fs.readFileSync(process.env.MOCK, 'utf8'));
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'spider-web-banner',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (TOKEN) headers.Authorization = 'Bearer ' + TOKEN;
  const res = await fetch(`https://api.github.com/users/${USER}/events?per_page=100`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${res.status} ${res.statusText}`);
  const events = await res.json();
  const seen = new Set();
  const out = [];
  for (const e of events) {
    if (e.type !== 'PushEvent') continue;
    const priv = e.public === false;
    if (priv && !SHOW_PRIVATE) continue;
    const sha = e.payload && e.payload.head;
    if (!sha || /^0+$/.test(sha) || seen.has(sha)) continue;
    seen.add(sha);
    // Private pushes: hash is deliberately dropped, nothing identifying leaves this script.
    out.push({ hash: priv ? '' : sha.slice(0, 7), priv });
    if (out.length >= MAX_NODES) break;
  }
  return out.reverse(); // oldest on the left, newest on the right
}

// ---------------------------------------------------------------- layout
const W = 880, H = 220;
const WIRE = '#65e7ff', LAMP = '#ff589b', TRACE = '#b58cff', GREEN = '#39d353';
const BACK = 'rgba(8,12,22,.85)';
const CX = W / 2, CY = H / 2 + 6, SP = 18;
const RINGS = [.12, .22, .33, .45, .57, .7, .84, 1];
const SLOTS = [[9, .7], [7, .45], [11, .33], [13, .84], [3, .57], [1, .7], [16, .45]];
const FPS = 15, dt = 1 / FPS;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const diff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const f1 = v => String(Math.round(v * 10) / 10);

const spokeA = [];
for (let i = 0; i < SP; i++) spokeA.push(i / SP * Math.PI * 2 + .08 * Math.sin(i * 3.1));
function edge(a) {
  const c = Math.cos(a), s = Math.sin(a);
  let t = Infinity;
  if (c > 0) t = Math.min(t, (W - 4 - CX) / c);
  if (c < 0) t = Math.min(t, (4 - CX) / c);
  if (s > 0) t = Math.min(t, (H - 4 - CY) / s);
  if (s < 0) t = Math.min(t, (4 - CY) / s);
  return t;
}
const spokeL = spokeA.map(edge);
const webPt = (i, r) => {
  const a = spokeA[i % SP], L = spokeL[i % SP] * r;
  return [CX + Math.cos(a) * L, CY + Math.sin(a) * L];
};

function build(commits) {
  const n = commits.length;

  // ---- node positions (evenly spread over the fixed web slots)
  const sorted = SLOTS.map(s => webPt(s[0], s[1])).sort((a, b) => a[0] - b[0]);
  const picks = n === 0 ? [] : n === 1 ? [sorted[3]]
    : commits.map((_, i) => sorted[Math.round(i * (sorted.length - 1) / (n - 1))]);
  const nodes = commits.map((c, i) => ({ p: picks[i], c, i }));

  // ---- spider simulation (same IK + stepping as the neon spider)
  const head = { x: -30, y: H * .55, a: 0, sp: 0 };
  const local = (px, py) => [
    head.x + Math.cos(head.a) * px - Math.sin(head.a) * py,
    head.y + Math.sin(head.a) * px + Math.cos(head.a) * py];
  const legs = [];
  const rest = l => {
    l.reach = mix(43, 52, Math.sin(l.p / 3 * Math.PI));
    const a = head.a + l.side * l.angle;
    return [head.x + Math.cos(a) * l.reach, head.y + Math.sin(a) * l.reach];
  };
  for (let p = 0; p < 4; p++) for (const side of [-1, 1]) {
    const l = { p, side, angle: mix(.55, 2.6, p / 3), reach: 0, t: 1, fx: 0, fy: 0, tx: 0, ty: 0 };
    const r = rest(l); l.x = r[0]; l.y = r[1]; legs.push(l);
  }
  const frames = [], events = [];
  let clock = 0;
  function step(goal, speed, face) {
    if (goal) {
      const want = Math.atan2(goal[1] - head.y, goal[0] - head.x);
      const d = Math.hypot(goal[0] - head.x, goal[1] - head.y);
      head.a += clamp(diff(head.a, want), -5 * dt, 5 * dt);
      head.sp = mix(head.sp, d > 6 ? speed : 0, Math.min(1, dt * 6));
    } else {
      head.sp = mix(head.sp, 0, Math.min(1, dt * 8));
      if (face) head.a += clamp(diff(head.a, Math.atan2(face[1] - head.y, face[0] - head.x)), -6 * dt, 6 * dt);
    }
    head.x += Math.cos(head.a) * head.sp * dt;
    head.y += Math.sin(head.a) * head.sp * dt;
    for (const l of legs) {
      const r = rest(l);
      if (l.t < 1) {
        l.t = Math.min(1, l.t + dt / .14);
        const e = l.t * l.t * (3 - 2 * l.t);
        l.x = mix(l.fx, l.tx, e); l.y = mix(l.fy, l.ty, e);
      } else if (Math.hypot(l.x - r[0], l.y - r[1]) > 14) {
        const blocked = legs.some(o => o.t < 1 && (o.p === l.p || (o.side === l.side && Math.abs(o.p - l.p) === 1)));
        if (!blocked || Math.hypot(l.x - r[0], l.y - r[1]) > 36) {
          l.fx = l.x; l.fy = l.y;
          l.tx = r[0] + Math.cos(head.a) * head.sp * .06;
          l.ty = r[1] + Math.sin(head.a) * head.sp * .06;
          l.t = 0;
        }
      }
    }
    const rec = legs.map(l => {
      const root = local((1.5 - l.p) * 3.1, l.side * 5), A = l.reach * .65, B = l.reach * .7;
      const dx = l.x - root[0], dy = l.y - root[1];
      const d = clamp(Math.hypot(dx, dy), 1, A + B - .1), a = Math.atan2(dy, dx);
      const b = Math.acos(clamp((A * A + d * d - B * B) / (2 * A * d), -1, 1));
      const k1 = [root[0] + Math.cos(a + b) * A, root[1] + Math.sin(a + b) * A];
      const k2 = [root[0] + Math.cos(a - b) * A, root[1] + Math.sin(a - b) * A];
      const fa = l.p < 2 ? 1 : -1;
      const nn = [-Math.sin(head.a) * l.side * .45 + Math.cos(head.a) * fa * .9,
                   Math.cos(head.a) * l.side * .45 + Math.sin(head.a) * fa * .9];
      const sc = q => (q[0] - root[0]) * nn[0] + (q[1] - root[1]) * nn[1];
      return [root, sc(k1) > sc(k2) ? k1 : k2, [root[0] + Math.cos(a) * d, root[1] + Math.sin(a) * d]];
    });
    frames.push({ x: head.x, y: head.y, a: head.a, rec });
    clock += dt;
  }
  const walkTo = (pt, sp = 95, tmax = 6) => {
    let t = 0;
    while (Math.hypot(pt[0] - head.x, pt[1] - head.y) > 8 && t < tmax) { step(pt, sp); t += dt; }
  };
  const hold = (sec, face) => { for (let i = 0; i < Math.round(sec * FPS); i++) step(null, 0, face); };

  nodes.forEach(nd => {
    const p = nd.p, off = p[1] < CY ? 1 : -1;
    walkTo([p[0] - 80, clamp(p[1] + off * 34, 40, H - 40)]);
    hold(.45, p);
    events.push({ t: clock, frm: local(20, 0), to: p, nd });
    hold(.75, p);
  });
  walkTo([W + 90, H * .5], 110, 8);
  const T = clock;

  // ---- SMIL helpers
  const D = `dur="${T.toFixed(2)}s" repeatCount="indefinite"`;
  function track(init, pts) {
    const kt = [0], vs = [init];
    let last = 0;
    for (const [t, v] of pts) {
      let k = clamp(t / T, 0, 1);
      if (k <= last) k = Math.min(1, last + .0001);
      kt.push(k); vs.push(v); last = k;
    }
    if (last < 1) { kt.push(1); vs.push(vs[vs.length - 1]); }
    return `keyTimes="${kt.map(k => k.toFixed(4)).join(';')}" values="${vs.join(';')}"`;
  }
  const discrete = (attr, init, pts) => `<animate attributeName="${attr}" ${D} calcMode="discrete" ${track(init, pts)}/>`;
  const linear = (attr, init, pts) => `<animate attributeName="${attr}" ${D} ${track(init, pts)}/>`;
  const RESET = T - .6;
  const hit = e => e.t + .25;

  const o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`);
  o.push(`<title>Spider crawling a web of my latest commits</title>`);
  o.push(`<rect width="${W}" height="${H}" rx="12" fill="#0d1117"/>`);

  // web (wobbles after each hit)
  const wob = [[0, '0 0']];
  events.forEach(e => {
    const h = hit(e);
    wob.push([h, '0 0'], [h + .1, '0 1.2'], [h + .2, '0 -1'], [h + .3, '0 .6'], [h + .45, '0 0']);
  });
  o.push(`<g fill="none" stroke-width=".7">`);
  if (events.length) o.push(`<animateTransform attributeName="transform" type="translate" ${D} ${track('0 0', wob.slice(1))}/>`);
  let spokes = '';
  for (let i = 0; i < SP; i++) { const p = webPt(i, 1); spokes += `M${f1(CX)} ${f1(CY)}L${f1(p[0])} ${f1(p[1])}`; }
  o.push(`<path d="${spokes}" stroke="${WIRE}" stroke-opacity=".22"/>`);
  RINGS.forEach((r, k) => {
    let d = '';
    for (let i = 0; i <= SP; i++) {
      const a = webPt(i, r), b = webPt(i + 1, r);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const qx = CX + (mx - CX) * .93, qy = CY + (my - CY) * .93;
      if (i === 0) d += `M${f1(a[0])} ${f1(a[1])}`;
      d += `Q${f1(qx)} ${f1(qy)} ${f1(b[0])} ${f1(b[1])}`;
    }
    o.push(`<path d="${d}" stroke="${k % 2 ? TRACE : WIRE}" stroke-opacity="${k % 2 ? .22 : .2}"/>`);
  });
  o.push(`<circle cx="${CX}" cy="${CY}" r="2" fill="${WIRE}" fill-opacity=".5" stroke="none"/>`);
  o.push(`</g>`);

  // nodes: purple when waiting, green (public) when hit. Private stays purple + lock.
  events.forEach((e, idx) => {
    const { p, c } = e.nd, h = hit(e), below = p[1] <= CY;
    const lit = c.priv ? '#d2b4ff' : GREEN;
    const tone = (r, baseOp, litOp, rBase, rLit) =>
      `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${rBase}" fill="${TRACE}" fill-opacity="${baseOp}">` +
      discrete('fill', TRACE, [[h, lit], [RESET, TRACE]]) +
      discrete('fill-opacity', baseOp, [[h, litOp], [RESET, baseOp]]) +
      discrete('r', rBase, [[h, rLit], [RESET, rBase]]) + `</circle>`;
    o.push(tone(0, .2, .3, 7, 9));
    o.push(`<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="3" fill="${TRACE}">` +
      discrete('fill', TRACE, [[h, lit], [RESET, TRACE]]) +
      discrete('r', 3, [[h, 3.6], [RESET, 3]]) + `</circle>`);
    o.push(`<circle cx="${f1(p[0] - 1)}" cy="${f1(p[1] - 1)}" r="1" fill="#fff" fill-opacity=".75"/>`);
    const gy = below ? p[1] + 19 : p[1] - 13;
    if (c.priv) {
      const ly = below ? p[1] + 15 : p[1] - 16;
      o.push(`<g opacity=".35">${discrete('opacity', .35, [[h, 1], [RESET, .35]])}` +
        `<rect x="${f1(p[0] - 3)}" y="${f1(ly)}" width="6" height="5" rx="1" fill="#d2b4ff"/>` +
        `<path d="M${f1(p[0] - 2)} ${f1(ly)}v-1.2a2 2 0 0 1 4 0v1.2" fill="none" stroke="#d2b4ff" stroke-width="1.1"/></g>`);
    } else {
      o.push(`<text x="${f1(p[0])}" y="${f1(gy)}" text-anchor="middle" font-family="Consolas,Menlo,monospace" font-size="8" font-weight="600" fill="${GREEN}" fill-opacity=".85" opacity="0">` +
        discrete('opacity', 0, [[h, 1], [RESET, 0]]) + `${c.hash}</text>`);
    }
  });

  // counter
  if (n > 0) {
    for (let k = 0; k <= n; k++) {
      const pts = [];
      if (k === 0) pts.push([hit(events[0]), 0], [RESET, 1]);
      else { pts.push([hit(events[k - 1]), 1]); pts.push([k < n ? hit(events[k]) : RESET, 0]); }
      o.push(`<text x="14" y="20" font-family="Consolas,Menlo,monospace" font-size="10" font-weight="600" fill="${GREEN}" fill-opacity=".9" opacity="${k === 0 ? 1 : 0}">` +
        discrete('opacity', k === 0 ? 1 : 0, pts) + `commits ${k} / ${n}</text>`);
    }
  }

  // charge ring, laser, impact ring
  events.forEach(e => {
    const [x0, y0] = e.frm, [x1, y1] = e.to, t0 = e.t, t1 = hit(e);
    const a = Math.atan2(y1 - y0, x1 - x0) * 180 / Math.PI;
    const ring = e.nd.c.priv ? TRACE : GREEN;
    o.push(`<circle cx="${f1(x0)}" cy="${f1(y0)}" r="8" fill="none" stroke="${WIRE}" stroke-width="1.2" opacity="0">` +
      linear('r', 8, [[t0 - .4, 8], [t0, 2], [t0 + .3, 12]]) +
      linear('opacity', 0, [[t0 - .4, .4], [t0, 1], [t0 + .3, 0]]) + `</circle>`);
    o.push(`<g opacity="0">${discrete('opacity', 0, [[t0, 1], [t1, 0]])}` +
      `<g><animateTransform attributeName="transform" type="translate" ${D} ${track(`${f1(x0)} ${f1(y0)}`, [[t0, `${f1(x0)} ${f1(y0)}`], [t1, `${f1(x1)} ${f1(y1)}`]])}/>` +
      `<line x1="-14" y1="0" x2="0" y2="0" transform="rotate(${a.toFixed(1)})" stroke="${WIRE}" stroke-width="2" stroke-linecap="round"/></g></g>`);
    o.push(`<circle cx="${f1(x1)}" cy="${f1(y1)}" r="3" fill="none" stroke="${ring}" stroke-width="1.5" opacity="0">` +
      linear('r', 3, [[t1, 3], [t1 + .5, 23]]) +
      linear('opacity', 0, [[t1, 1], [t1 + .5, 0]]) + `</circle>`);
  });

  // spider legs
  for (let i = 0; i < 8; i++) {
    const ds = frames.map(fr => { const r = fr.rec[i]; return `M${f1(r[0][0])} ${f1(r[0][1])}L${f1(r[1][0])} ${f1(r[1][1])}L${f1(r[2][0])} ${f1(r[2][1])}`; }).join(';');
    o.push(`<path fill="none" stroke="${WIRE}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" opacity=".9"><animate attributeName="d" ${D} values="${ds}"/></path>`);
    for (const [j, r] of [[1, 1.6], [2, 1.9]]) {
      const xs = frames.map(fr => f1(fr.rec[i][j][0])).join(';'), ys = frames.map(fr => f1(fr.rec[i][j][1])).join(';');
      o.push(`<circle r="${r}" fill="${LAMP}"><animate attributeName="cx" ${D} values="${xs}"/><animate attributeName="cy" ${D} values="${ys}"/></circle>`);
    }
  }

  // spider body
  const angs = []; let prev = null;
  for (const fr of frames) {
    let a = fr.a * 180 / Math.PI;
    if (prev !== null) { while (a - prev > 180) a -= 360; while (a - prev < -180) a += 360; }
    angs.push(a); prev = a;
  }
  const tr = frames.map(fr => `${f1(fr.x)} ${f1(fr.y)}`).join(';');
  const ro = angs.map(a => a.toFixed(1)).join(';');
  let body = `<polygon points="-22,-7 -17,-12 4,-10 11,-5 11,5 4,10 -17,12 -22,7" fill="${BACK}" stroke="${WIRE}" stroke-width="1.35"/>` +
    `<polygon points="-18,-6 -13,-9 2,-7 7,-3 7,3 2,7 -13,9 -18,6" fill="none" stroke="${TRACE}" stroke-width=".6"/>`;
  let k = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const x = -15 + i * 6.1, y = -6 + j * 6.3;
    const begin = (k % 3) * .4; k++;
    body += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="4.5" height="4.5" fill="${i % 2 ? TRACE : LAMP}">` +
      `<animate attributeName="opacity" dur="1.2s" begin="${begin}s" repeatCount="indefinite" calcMode="discrete" keyTimes="0;.33;.66" values=".4;1;.6"/></rect>` +
      `<rect x="${(x - .7).toFixed(1)}" y="${(y - .7).toFixed(1)}" width="5.9" height="5.9" fill="none" stroke="${WIRE}" stroke-width=".45"/>`;
  }
  body += `<polyline points="-19,-3 -23,-3 -23,3 -19,3" fill="none" stroke="${TRACE}" stroke-width=".7"/>`;
  for (const y of [-5, 0, 5]) body += `<rect x="4" y="${y - 1}" width="1.6" height="1.6" fill="${LAMP}"/>`;
  body += `<polyline points="10,-3 17,-5 20,-3" fill="none" stroke="${WIRE}" stroke-width=".6" opacity=".65"/>` +
    `<polyline points="10,3 17,5 20,3" fill="none" stroke="${WIRE}" stroke-width=".6" opacity=".65"/>`;
  o.push(`<g><animateTransform attributeName="transform" type="translate" ${D} values="${tr}"/>` +
    `<g><animateTransform attributeName="transform" type="rotate" ${D} values="${ro}"/>${body}</g></g>`);
  o.push('</svg>');
  return { svg: o.join('\n'), T, frames: frames.length, n };
}

loadCommits()
  .then(c => {
    const r = build(c);
    fs.writeFileSync(OUT, r.svg);
    console.log(`wrote ${OUT}: ${r.n} nodes, ${r.T.toFixed(1)}s loop, ${Math.round(r.svg.length / 1024)} KB`);
  })
  .catch(err => { console.error('spider: ' + err.message); process.exit(1); }); // old SVG stays untouched

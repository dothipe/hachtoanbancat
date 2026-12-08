/* © Hiệp Hữu Nguyễn — Server-side cutting solver */

const MAX_DFS_NODES = 1500000;
const PC = new Map();

function combExceeds(n, k, limit) {
  let r = 1;
  const kk = Math.min(k, n - k);
  for (let i = 1; i <= kk; i++) {
    r = (r * (n - kk + i)) / i;
    if (r > limit) return true;
  }
  return false;
}

function useFastLarge(rem, P) {
  if (P.maxR > 12) return true;
  const act = rem.reduce((c, x) => c + (x > 0 ? 1 : 0), 0);
  return combExceeds(act + P.maxR, P.maxR, 150000);
}

export function search(rem0, K, tol, P, dl, B, F, M, enforceMaxL = false) {
  const n = rem0.length;
  const cache = {};
  let best = null;
  let cnt = 0;

  const rl = act => {
    const k = act.join();
    if (cache[k]) return cache[k];
    const o = [];
    const c = Array(n).fill(0);
    (function g(p, l) {
      if (p === act.length) {
        if (l < P.maxR) o.push(c.slice());
        return;
      }
      for (let v = 0; v <= l; v++) {
        c[act[p]] = v;
        g(p + 1, l - v);
      }
      c[act[p]] = 0;
    })(0, P.maxR);
    return (cache[k] = o);
  };

  const last = (rem, act) => {
    const cd = new Set();
    for (const i of act) {
      for (let j = 1; j <= P.maxR; j++) {
        cd.add(Math.ceil(rem[i] / j));
        cd.add(Math.floor(rem[i] / j));
      }
    }
    let b = null;
    for (const L of cd) {
      if (L < 1 || (enforceMaxL && L > P.maxL)) continue;
      let s = 0;
      let ov = 0;
      let ok = true;
      const r = Array(n).fill(0);
      for (const i of act) {
        const x = Math.ceil(rem[i] / L);
        r[i] = x;
        s += x;
        const o = x * L - rem[i];
        if (o > tol) {
          ok = false;
          break;
        }
        ov += o;
      }
      if (!ok || s > P.maxR) continue;
      if (!b || ov < b.ov) b = { r, L, ov };
    }
    return b;
  };

  const rec = (acc, tab, ov) => {
    const bb = best;
    const ok =
      !bb ||
      (M == 1
        ? tab < bb.tab ||
          (tab == bb.tab &&
            (acc.length < bb.m.length || (acc.length == bb.m.length && ov < bb.ov)))
        : acc.length < bb.m.length ||
          (acc.length == bb.m.length &&
            (tab < bb.tab || (tab == bb.tab && ov < bb.ov))));
    if (ok) best = { m: acc, tab, ov };
  };

  (function dfs(rem, kl, acc, tab, ov) {
    if (++cnt > MAX_DFS_NODES) return;
    if (cnt % 2000 === 0 && performance.now() > dl) return;
    if (performance.now() > dl && cnt > 2000) return;

    const act = [];
    rem.forEach((x, i) => {
      if (x > 0) act.push(i);
    });
    if (!act.length) {
      rec(acc, tab, ov);
      return;
    }
    if (kl === 0 || act.length > kl * P.maxR) return;
    if (best && tab > best.tab && (M == 1 || acc.length >= best.m.length)) return;
    if (kl === 1) {
      const b = last(rem, act);
      if (b) rec([...acc, b], tab + Math.ceil(b.L / P.maxL), ov + b.ov);
      return;
    }
    const f = act[0];
    let RL;
    if (B) {
      const sr = act.reduce((a, i) => a + rem[i], 0);
      RL = rl(act)
        .filter(r => !F || r.reduce((a, b) => a + b, 0) === P.maxR)
        .map(r => {
          const q = r.reduce((a, b) => a + b, 0);
          let s = 0;
          for (const i of act) s += Math.abs(rem[i] / sr - r[i] / q);
          return [s, r];
        })
        .sort((a, b) => a[0] - b[0])
        .slice(0, B)
        .map(x => x[1]);
    } else {
      RL = rl(act).filter(r => r[f] > 0 && (!F || r.reduce((a, b) => a + b, 0) === P.maxR));
    }

    for (const r of RL) {
      const Ls = new Set();
      for (const i of act) {
        if (r[i] > 0) {
          Ls.add(Math.floor(rem[i] / r[i]));
          Ls.add(Math.ceil(rem[i] / r[i]));
        }
      }
      for (const L of B ? [...Ls].sort((a, b) => b - a).slice(0, 3) : Ls) {
        if (L < 1 || (enforceMaxL && L > P.maxL)) continue;
        let ok = true;
        let o = 0;
        const nr = rem.slice();
        for (const i of act) {
          if (r[i] > 0) {
            const x = rem[i] - L * r[i];
            if (x < 0) {
              if (-x > tol) {
                ok = false;
                break;
              }
              o -= x;
              nr[i] = 0;
            } else {
              nr[i] = x;
            }
          }
        }
        if (ok && act.some(i => r[i] > 0 && nr[i] === 0)) {
          dfs(nr, kl - 1, [...acc, { r, L }], tab + Math.ceil(L / P.maxL), ov + o);
        }
      }
    }
  })(rem0, K, [], 0, 0);

  return best;
}

export function greedy(rem, P) {
  const out = [];
  let cur = rem.slice();
  let g = 0;
  while (cur.some(x => x > 0) && g++ < 60) {
    const act = cur.map((x, i) => (x > 0 ? i : -1)).filter(i => i >= 0);
    const srt = act.map(i => cur[i]).sort((a, b) => b - a);
    let r;
    for (let a = 0; a < 10; a++) {
      const k = srt.length - a;
      if (k < 1) break;
      r = cur.map(x => (x > 0 ? Math.floor(x / srt[k - 1]) : 0));
      if (r.reduce((a, b) => a + b, 0) <= P.maxR) break;
    }
    if (!r || !r.some(x => x > 0)) r = cur.map((x, i) => (i === act[0] ? 1 : 0));
    const L = Math.min(...r.map((v, i) => (v > 0 && cur[i] > 0 ? Math.ceil(cur[i] / v) : 1e9)));
    out.push({ r, L });
    cur = cur.map((x, i) => Math.max(0, x - L * r[i]));
  }
  return out;
}

export function pats(act, n, maxR) {
  const k = act.join() + '|' + n + '|' + maxR;
  if (PC.has(k)) return PC.get(k);
  const o = [];
  const c = Array(n).fill(0);
  (function g(p, l) {
    if (p === act.length) {
      if (l < maxR) o.push(c.slice());
      return;
    }
    for (let v = 0; v <= l; v++) {
      c[act[p]] = v;
      g(p + 1, l - v);
    }
    c[act[p]] = 0;
  })(0, maxR);
  if (PC.size > 400) PC.clear();
  PC.set(k, o);
  return o;
}

export function step(rem, P) {
  if (useFastLarge(rem, P)) return stepLarge(rem, P);
  const n = rem.length;
  const act = [];
  rem.forEach((x, i) => {
    if (x > 0) act.push(i);
  });
  if (!act.length) return null;
  let b = null;
  for (const r of pats(act, n, P.maxR)) {
    let Lm = 1e9;
    const Ls = new Set();
    for (const i of act) {
      if (r[i] > 0) {
        Lm = Math.min(Lm, Math.floor((rem[i] + P.tol) / r[i]));
        Ls.add(Math.floor(rem[i] / r[i]));
        Ls.add(Math.ceil(rem[i] / r[i]));
      }
    }
    for (const L of Ls) {
      if (L < 1 || L > Lm) continue;
      let use = 0;
      let ov = 0;
      let ex = 0;
      for (const i of act) {
        const c = r[i] * L;
        use += Math.min(c, rem[i]);
        ov += Math.max(0, c - rem[i]);
        if (c >= rem[i]) ex++;
      }
      if (!ex) continue;
      if (!b || use > b.use || (use === b.use && (ov < b.ov || (ov === b.ov && ex > b.ex)))) {
        b = { r, L, use, ov, ex };
      }
    }
  }
  return b && { r: b.r.slice(), L: b.L };
}

export function order(m, rem) {
  const pc = x => x.L * x.r.reduce((a, b) => a + b, 0);
  const ex = (x, c) => x.r.some((v, i) => v > 0 && c[i] - v * x.L <= 0);
  const chk = a => {
    let c = rem.slice();
    for (let k = 0; k < a.length; k++) {
      if (k < a.length - 1 && !ex(a[k], c)) return false;
      c = c.map((y, i) => Math.max(0, y - a[k].L * a[k].r[i]));
    }
    return true;
  };
  const pool = m.slice();
  let c = rem.slice();
  const out = [];
  while (pool.length) {
    const cd = pool.filter(x => ex(x, c));
    if (!cd.length) return m;
    cd.sort((a, b) => pc(b) - pc(a));
    const x = cd[0];
    out.push(x);
    pool.splice(pool.indexOf(x), 1);
    c = c.map((y, i) => Math.max(0, y - x.L * x.r[i]));
  }
  return chk(out) ? out : m;
}

export function stepSmall(rem, P, V) {
  const n = rem.length;
  const act = [];
  rem.forEach((x, i) => {
    if (x > 0) act.push(i);
  });
  if (!act.length) return null;
  const t = act.reduce((a, i) => (rem[i] < rem[a] ? i : a), act[0]);
  let b = null;
  for (const r of pats(act, n, P.maxR)) {
    if (!(r[t] > 0)) continue;
    const L = Math.ceil(rem[t] / r[t]);
    let ok = true;
    let use = 0;
    let ov = 0;
    let ex = 0;
    for (const i of act) {
      const c = r[i] * L;
      if (c - rem[i] > P.tol) {
        ok = false;
        break;
      }
      use += Math.min(c, rem[i]);
      ov += Math.max(0, c - rem[i]);
      if (r[i] > 0 && c >= rem[i]) ex++;
    }
    if (!ok || L < 1) continue;
    const better = !b || (V == 1 && ex !== b.ex ? ex > b.ex : use !== b.use ? use > b.use : ov < b.ov);
    if (better) b = { r, L, use, ov, ex };
  }
  return b && { r: b.r.slice(), L: b.L };
}

export function smallFirst(rem, P, first0, V) {
  let r = rem.slice();
  const m = [];
  let z = 0;
  const s0 = first0 || step(r, P);
  if (!s0) return null;
  m.push({ r: s0.r.slice(), L: s0.L });
  r = r.map((x, i) => Math.max(0, x - s0.L * s0.r[i]));
  while (r.some(x => x > 0) && z++ < 80) {
    const s = stepSmall(r, P, V);
    if (!s) return null;
    m.push(s);
    r = r.map((x, i) => Math.max(0, x - s.L * s.r[i]));
  }
  return m;
}

export function stats(m, rem, P) {
  let tab = 0;
  let ov = 0;
  const cut = rem.map(() => 0);
  m.forEach(x => {
    tab += Math.ceil(x.L / P.maxL);
    x.r.forEach((v, i) => {
      cut[i] += v * x.L;
    });
  });
  cut.forEach((c, i) => {
    ov += Math.max(0, c - rem[i]);
  });
  return { k: m.length, tab, ov };
}

export function solve(rem, P) {
  if (useFastLarge(rem, P)) return solveLarge(rem, P);
  const t0 = performance.now();
  const act = rem.filter(x => x > 0).length;
  if (!act) return { m: [], note: 'Không còn gì để cắt.' };
  let r = rem.slice();
  const g = [];
  let z = 0;
  while (r.some(x => x > 0) && z++ < 80) {
    const s = step(r, P);
    if (!s) break;
    g.push(s);
    r = r.map((x, i) => Math.max(0, x - s.L * s.r[i]));
  }
  let best = { m: g, ...stats(g, rem, P) };
  const better = (a, b) =>
    a.k < b.k || (a.k === b.k && (a.tab < b.tab || (a.tab === b.tab && a.ov < b.ov)));
  const end = t0 + 2500;
  for (let K = 1; K <= best.k && performance.now() < end; K++) {
    let got = null;
    for (const [B, F] of [
      [7, true],
      [7, false],
      [0, true],
      [0, false]
    ]) {
      if (!B && act > 6) continue;
      const b = search(rem, K, P.tol, P, Math.min(end, performance.now() + (B ? 400 : 500)), B, F);
      if (b) {
        const s = { m: b.m, ...stats(b.m, rem, P) };
        if (!got || better(s, got)) got = s;
      }
    }
    if (got) {
      if (better(got, best)) best = got;
      break;
    }
  }
  best.m = order(best.m, rem);
  return {
    m: best.m,
    note: `${best.k} sơ đồ, ${best.tab} bàn, dư ${best.ov} con (mỗi size dư tối đa ${P.tol}). Tính trong ${Math.round(
      performance.now() - t0
    )} ms, kết quả tốt nhất tìm được, chưa chứng minh là tối ưu tuyệt đối.`
  };
}

export function valid(m, rem, tol) {
  let c = rem.slice();
  for (let k = 0; k < m.length; k++) {
    const x = m[k];
    if (k < m.length - 1 && !x.r.some((v, i) => v > 0 && c[i] - v * x.L <= 0)) return false;
    c = c.map((y, i) => {
      const z = y - x.L * x.r[i];
      return z < 0 ? (-z > tol ? -1e9 : 0) : z;
    });
  }
  return c.every(v => v === 0);
}

export const mstat = (m, rem, P) => ({
  ...stats(m, rem, P),
  ms: m.reduce((a, x) => Math.max(a, x.r.filter(v => v > 0).length), 0)
});

const mkey = m => m.map(x => x.r.join(',') + 'x' + x.L).sort().join('|');

export function solveMany(rem, P, first, budget = 2000) {
  if (useFastLarge(rem, P)) return solveManyLarge(rem, P, first, budget);
  const t0 = performance.now();
  const end = t0 + Math.min(2500, Math.max(100, Number(budget) || 2000));
  const act = rem.filter(x => x > 0).length;
  const pool = [first];
  const seen = new Set([mkey(first.m)]);
  const add = m => {
    if (!m || !m.length) return;
    m = order(m, rem);
    if (!valid(m, rem, P.tol)) return;
    const k = mkey(m);
    if (seen.has(k)) return;
    seen.add(k);
    pool.push({ m, ...mstat(m, rem, P) });
  };
  let r = rem.slice();
  const g = [];
  let z = 0;
  while (r.some(x => x > 0) && z++ < 80) {
    const s = step(r, P);
    if (!s) break;
    g.push(s);
    r = r.map((x, i) => Math.max(0, x - s.L * s.r[i]));
  }
  add(g);
  const k0 = first.m.length;
  for (const K of [k0, k0 + 1]) {
    for (const [B, F, M] of [
      [7, true, 1],
      [5, false, 0],
      [12, true, 0],
      [7, false, 1],
      [0, true, 1],
      [0, false, 1]
    ]) {
      if (performance.now() > end) break;
      if (!B && act > 6) continue;
      const b = search(rem, K, P.tol, P, Math.min(end, performance.now() + 280), B, F, M);
      if (b) add(b.m);
    }
  }
  const sm = [];
  if (act > 1) {
    for (const f0 of [null, first.m[0]]) {
      for (const V of [0, 1]) {
        const m = smallFirst(rem, P, f0, V);
        if (!m || m.length < 2 || !valid(m, rem, P.tol)) continue;
        const k = mkey(m);
        if (seen.has(k)) continue;
        seen.add(k);
        sm.push({
          m,
          ...mstat(m, rem, P),
          sm: true,
          tag: 'từ sơ đồ 2 triệt tiêu size ít trước'
        });
      }
    }
    sm.sort((a, b) => a.k - b.k || a.tab - b.tab || a.ov - b.ov);
  }
  const f = pool[0];
  pool.sort((a, b) => a.k - b.k || a.tab - b.tab || a.ov - b.ov);
  if (pool[0] !== f && pool[0].k === f.k && pool[0].tab === f.tab && pool[0].ov === f.ov) {
    pool.splice(pool.indexOf(f), 1);
    pool.unshift(f);
  }
  const keep = sm.slice(0, 2);
  return pool.slice(0, 6 - keep.length).concat(keep);
}

export function reuseSolve(rem, P, R0) {
  if (useFastLarge(rem, P)) return reuseSolveLarge(rem, P, R0);
  const n = rem.length;
  const K0 = new Set(R0.map(p => p.r.join(',')));
  const apply = (rm, r, L) => rm.map((x, i) => Math.max(0, x - L * r[i]));
  const cands = rm => {
    const o = [];
    for (const p of R0) {
      const r = p.r;
      if (!r.some((v, i) => v > 0 && rm[i] > 0)) continue;
      const Ls = new Set();
      let Lm = 1e9;
      for (let i = 0; i < n; i++) {
        if (r[i] > 0) {
          Lm = Math.min(Lm, Math.floor((rm[i] + P.tol) / r[i]));
          if (rm[i] > 0) Ls.add(Math.ceil(rm[i] / r[i]));
        }
      }
      for (const L of Ls) {
        if (L < 1 || L > Lm) continue;
        const nr = apply(rm, r, L);
        if (!r.some((v, i) => v > 0 && rm[i] > 0 && nr[i] === 0)) continue;
        let use = 0;
        for (let i = 0; i < n; i++) use += Math.min(r[i] * L, rm[i]);
        o.push({ p, L, nr, use });
      }
    }
    return o.sort((a, b) => b.use - a.use);
  };
  let level = [{ rem, seq: [], use: 0 }];
  const all = [{ rem, seq: [], use: 0 }];
  for (let d = 0; d < 6 && level.length; d++) {
    const nx = [];
    for (const nd of level) {
      for (const c of cands(nd.rem).slice(0, 6)) {
        if (nd.seq.some(s => s.r.join() === c.p.r.join())) continue;
        const x = {
          rem: c.nr,
          seq: [...nd.seq, { r: c.p.r.slice(), L: c.L, len: c.p.len || '', ru: true }],
          use: nd.use + c.use
        };
        nx.push(x);
        all.push(x);
      }
    }
    level = nx.sort((a, b) => b.use - a.use).slice(0, 8);
  }
  const sum = x => x.reduce((a, b) => a + b, 0);
  const quick = rm => {
    const o = [];
    let r = rm.slice();
    let z = 0;
    while (r.some(x => x > 0) && z++ < 40) {
      const s = step(r, P);
      if (!s) return null;
      o.push(s);
      r = apply(r, s.r, s.L);
    }
    return o;
  };
  all.sort((a, b) => sum(a.rem) - sum(b.rem) || b.use - a.use);
  let best = null;
  for (const nd of all.slice(0, 14)) {
    const comp = sum(nd.rem) ? quick(nd.rem) : [];
    if (!comp) continue;
    const nw = comp.filter(x => !K0.has(x.r.join(','))).length;
    const m = [...nd.seq, ...comp.map(x => ({ r: x.r, L: x.L, len: '', ru: K0.has(x.r.join(',')) }))];
    const s = { m, nw, rm: nd.rem, seqn: nd.seq.length, ...stats(m, rem, P) };
    if (
      !best ||
      s.nw < best.nw ||
      (s.nw === best.nw &&
        (s.k < best.k || (s.k === best.k && (s.tab < best.tab || (s.tab === best.tab && s.ov < best.ov)))))
    ) {
      best = s;
    }
  }
  if (!best) return null;
  if (sum(best.rm) > 0) {
    const res = solve(best.rm, P);
    const m2 = [
      ...best.m.slice(0, best.seqn),
      ...res.m.map(x => ({ r: x.r, L: x.L, len: '', ru: K0.has(x.r.join(',')) }))
    ];
    const nw2 = res.m.filter(x => !K0.has(x.r.join(','))).length;
    if (valid(m2, rem, P.tol)) {
      const s2 = { m: m2, nw: nw2, ...stats(m2, rem, P) };
      if (
        s2.nw < best.nw ||
        (s2.nw === best.nw && s2.k < best.k) ||
        (s2.nw === best.nw && s2.k === best.k && s2.tab < best.tab)
      ) {
        best = s2;
      }
    }
  }
  let m = order(best.m, rem);
  if (!valid(m, rem, P.tol)) {
    m = best.m;
    if (!valid(m, rem, P.tol)) return null;
  }
  const nw = m.filter(x => !x.ru).length;
  return { m, nw, ...mstat(m, rem, P) };
}

/* ---------- Fast layer-division solver for maxR > 12 (up to 100) ---------- */
const MAX_MARKERS_LARGE = 500;

function statsLarge(m, rem, P) {
  const s = stats(m, rem, P);
  let tl = 0;
  for (const x of m) tl += x.L;
  return { ...s, tl };
}

function betterLarge(a, b) {
  if (!b) return true;
  if (a.tab !== b.tab) return a.tab < b.tab;
  if (a.ov !== b.ov) return a.ov < b.ov;
  if (a.k !== b.k) return a.k < b.k;
  return a.tl < b.tl;
}

export function validLarge(m, rem, P) {
  if (!Array.isArray(m) || !m.length) return false;
  const n = rem.length;
  const c = rem.slice();
  for (const row of m) {
    const L = row.L;
    if (!Number.isInteger(L) || L < 1 || L > P.maxL) return false;
    if (!Array.isArray(row.r) || row.r.length !== n) return false;
    let sr = 0;
    for (let i = 0; i < n; i++) {
      const v = row.r[i];
      if (!Number.isInteger(v) || v < 0) return false;
      if (v > 0 && c[i] === 0) return false;
      sr += v;
    }
    if (sr < 1 || sr > P.maxR) return false;
    for (let i = 0; i < n; i++) {
      if (row.r[i] > 0) {
        const diff = c[i] - row.r[i] * L;
        if (diff < 0) {
          if (-diff > P.tol) return false;
          c[i] = 0;
        } else {
          c[i] = diff;
        }
      }
    }
  }
  return c.every(v => v === 0);
}

function getCandidateLs(cur, act, maxL, maxR, tol, fastMode) {
  let maxCur = 0;
  for (const i of act) if (cur[i] > maxCur) maxCur = cur[i];
  const limit = Math.max(1, Math.min(maxL, maxCur));
  if (limit <= 1500 && !fastMode) {
    const arr = new Array(limit);
    for (let i = 0; i < limit; i++) arr[i] = i + 1;
    return arr;
  }
  const set = new Set();
  const baseMax = Math.min(limit, fastMode ? 180 : 450);
  for (let L = 1; L <= baseMax; L++) set.add(L);
  set.add(limit);
  if (limit > 2) {
    set.add(Math.floor(limit / 2));
    set.add(Math.floor(limit / 3));
  }
  for (const i of act) {
    const v = cur[i];
    const kLim = Math.min(maxR, v);
    for (let k = 1; k <= kLim; k++) {
      const lf = Math.floor(v / k);
      if (lf >= 1 && lf <= limit) set.add(lf);
      const lc = Math.ceil(v / k);
      if (lc >= 1 && lc <= limit) {
        if (lc * k - v <= tol) {
          set.add(lc);
          const lmax = Math.min(limit, Math.floor((v + tol) / k));
          if (lmax > lc) set.add(lmax);
        }
      }
    }
  }
  if (limit > baseMax) {
    const steps = 64;
    for (let s = 1; s < steps; s++) {
      const l = Math.max(1, Math.min(limit, Math.round((limit * s) / steps)));
      set.add(l);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function layerCandidates(cur, P, fastMode = false) {
  const n = cur.length;
  const act = [];
  let sumCur = 0;
  for (let i = 0; i < n; i++) {
    if (cur[i] > 0) {
      act.push(i);
      sumCur += cur[i];
    }
  }
  if (!act.length) return [];

  const Ls = getCandidateLs(cur, act, P.maxL, P.maxR, P.tol, fastMode);
  const candMap = new Map();
  let bestAll = null;

  const pushCand = (r, L, isAll) => {
    let sr = 0;
    let use = 0;
    let ov = 0;
    let ex = 0;
    for (let i = 0; i < n; i++) {
      const ri = r[i];
      if (!ri) continue;
      if (cur[i] === 0) return;
      sr += ri;
      const cut = ri * L;
      if (cut >= cur[i]) {
        const o = cut - cur[i];
        if (o > P.tol) return;
        use += cur[i];
        ov += o;
        ex++;
      } else {
        use += cut;
      }
    }
    if (sr < 1 || sr > P.maxR || use <= 0) return;
    const key = r.join(',') + '@' + L;
    if (candMap.has(key)) return;
    const item = { r, L, use, ov, ex, sr, all: !!isAll };
    candMap.set(key, item);
    if (isAll) {
      if (!bestAll || item.ov < bestAll.ov || (item.ov === bestAll.ov && item.L < bestAll.L)) {
        bestAll = item;
      }
    }
  };

  for (const L of Ls) {
    let allFinish = true;
    let sumRc = 0;
    let sumRf = 0;
    const rfVec = Array(n).fill(0);
    const rcVec = Array(n).fill(0);
    const finItems = [];
    const upgItems = [];

    for (const i of act) {
      const v = cur[i];
      const rf = Math.floor(v / L);
      const rc = Math.ceil(v / L);
      const o = rc * L - v;
      rfVec[i] = rf;
      rcVec[i] = rc;
      sumRf += rf;
      sumRc += rc;
      if (o > P.tol || rc > P.maxR) {
        allFinish = false;
      }
      if (o <= P.tol && rc <= P.maxR) {
        finItems.push({ i, rc, rf, ov: o, v, remMod: v - rf * L });
      }
      if (rc > rf && o <= P.tol) {
        upgItems.push({ i, ov: o, remMod: v - rf * L, v });
      }
    }

    if (allFinish && sumRc >= 1 && sumRc <= P.maxR) {
      pushCand(rcVec, L, true);
      continue;
    }

    // Strategy 1a: Eliminate as many sizes as possible (smallest rc first, exact multiples preferred)
    if (finItems.length) {
      const r1 = Array(n).fill(0);
      let cap = P.maxR;
      const ord1 = finItems.slice().sort((a, b) => a.rc - b.rc || a.ov - b.ov || b.v - a.v);
      for (const it of ord1) {
        if (it.rc <= cap) {
          r1[it.i] = it.rc;
          cap -= it.rc;
        }
      }
      if (cap > 0) {
        const remFill = act.filter(i => r1[i] === 0 && rfVec[i] > 0).sort((a, b) => cur[b] - cur[a]);
        for (const i of remFill) {
          const take = Math.min(cap, rfVec[i]);
          if (take > 0) {
            r1[i] += take;
            cap -= take;
          }
          if (!cap) break;
        }
      }
      pushCand(r1, L, false);

      // Strategy 1b: Exact multiples & largest sizes first
      const r1b = Array(n).fill(0);
      cap = P.maxR;
      const ord1b = finItems
        .slice()
        .sort((a, b) => (a.ov === 0 ? 0 : 1) - (b.ov === 0 ? 0 : 1) || b.v - a.v || a.ov - b.ov);
      for (const it of ord1b) {
        if (it.rc <= cap) {
          r1b[it.i] = it.rc;
          cap -= it.rc;
        }
      }
      if (cap > 0) {
        const remFill = act.filter(i => r1b[i] === 0 && rfVec[i] > 0).sort((a, b) => cur[b] - cur[a]);
        for (const i of remFill) {
          const take = Math.min(cap, rfVec[i]);
          if (take > 0) {
            r1b[i] += take;
            cap -= take;
          }
          if (!cap) break;
        }
      }
      pushCand(r1b, L, false);
    }

    // Strategy 2: Floor proportional fill (0 unnecessary excess, high use)
    if (sumRf > 0) {
      if (sumRf <= P.maxR) {
        const r2 = rfVec.slice();
        let cap = P.maxR - sumRf;
        if (cap > 0 && upgItems.length) {
          const ordU = upgItems.slice().sort((a, b) => a.ov - b.ov || b.remMod - a.remMod);
          for (const it of ordU) {
            if (cap <= 0) break;
            r2[it.i] += 1;
            cap -= 1;
          }
        }
        pushCand(r2, L, false);
      } else {
        const r2 = Array(n).fill(0);
        let cap = P.maxR;
        const fracs = [];
        for (const i of act) {
          if (rfVec[i] > 0) {
            const base = Math.floor((P.maxR * rfVec[i]) / sumRf);
            r2[i] = base;
            cap -= base;
            fracs.push({ i, remF: (P.maxR * rfVec[i]) % sumRf, rf: rfVec[i] });
          }
        }
        fracs.sort((a, b) => b.remF - a.remF || cur[b.i] - cur[a.i]);
        for (const f of fracs) {
          if (cap <= 0) break;
          if (r2[f.i] < f.rf) {
            r2[f.i] += 1;
            cap -= 1;
          }
        }
        pushCand(r2, L, false);
      }
    }
  }

  const out = Array.from(candMap.values());
  if (bestAll) {
    out.sort((a, b) => {
      if (a.all !== b.all) return a.all ? -1 : 1;
      if (a.all && b.all) return a.ov - b.ov || a.L - b.L;
      return b.use - a.use || a.ov - b.ov || b.ex - a.ex || a.L - b.L;
    });
  } else {
    out.sort((a, b) => b.use - a.use || a.ov - b.ov || b.ex - a.ex || a.L - b.L);
  }
  return out;
}

function applyMove(cur, r, L) {
  return cur.map((x, i) => Math.max(0, x - r[i] * L));
}

function pickMoveByMode(cands, cur, mode) {
  if (!cands.length) return null;
  if (cands[0].all) return cands[0];
  if (mode === 1) {
    let minIdx = -1;
    let minVal = 1e12;
    for (let i = 0; i < cur.length; i++) {
      if (cur[i] > 0 && cur[i] < minVal) {
        minVal = cur[i];
        minIdx = i;
      }
    }
    const finMin = cands.filter(c => minIdx >= 0 && c.r[minIdx] * c.L >= cur[minIdx]);
    if (finMin.length) {
      finMin.sort((a, b) => b.use - a.use || a.ov - b.ov || b.ex - a.ex || a.L - b.L);
      return finMin[0];
    }
  }
  if (mode === 2) {
    const arr = cands.slice().sort((a, b) => b.use - a.use || a.ov - b.ov || b.ex - a.ex || a.L - b.L);
    return arr[0];
  }
  if (mode === 3) {
    const arr = cands.slice().sort((a, b) => a.ov - b.ov || b.ex - a.ex || b.use - a.use || a.L - b.L);
    return arr[0];
  }
  const withEx = cands.filter(c => c.ex > 0);
  if (withEx.length) {
    withEx.sort((a, b) => b.use - a.use || a.ov - b.ov || b.ex - a.ex || a.L - b.L);
    return withEx[0];
  }
  return cands[0];
}

function greedyLarge(rem0, P, prefix = [], mode = 0, fastMode = false) {
  let cur = rem0.slice();
  const m = prefix.map(x => ({ r: x.r.slice(), L: x.L }));
  let guard = 0;
  while (cur.some(x => x > 0) && m.length < MAX_MARKERS_LARGE && guard++ < MAX_MARKERS_LARGE) {
    const cands = layerCandidates(cur, P, fastMode);
    const chosen = pickMoveByMode(cands, cur, mode);
    if (!chosen) return null;
    m.push({ r: chosen.r.slice(), L: chosen.L });
    cur = applyMove(cur, chosen.r, chosen.L);
  }
  if (cur.some(x => x > 0)) return null;
  return m;
}

export function stepLarge(rem, P) {
  const cands = layerCandidates(rem, P, false);
  const chosen = pickMoveByMode(cands, rem, 0);
  return chosen ? { r: chosen.r.slice(), L: chosen.L } : null;
}

function smallFirstLarge(rem, P, first0, V) {
  let cur = rem.slice();
  const m = [];
  const s0 = first0 || stepLarge(cur, P);
  if (!s0) return null;
  m.push({ r: s0.r.slice(), L: s0.L });
  cur = applyMove(cur, s0.r, s0.L);
  let z = 0;
  while (cur.some(x => x > 0) && z++ < MAX_MARKERS_LARGE) {
    const s = pickMoveByMode(layerCandidates(cur, P, true), cur, V === 1 ? 1 : 3);
    if (!s) return null;
    m.push({ r: s.r.slice(), L: s.L });
    cur = applyMove(cur, s.r, s.L);
  }
  return cur.some(x => x > 0) ? null : m;
}

export function solveLarge(rem, P, budgetMs = 2000) {
  const t0 = performance.now();
  const act = rem.filter(x => x > 0).length;
  if (!act) return { m: [], note: 'Không còn gì để cắt.' };

  const end = t0 + Math.min(2500, Math.max(250, Number(budgetMs) || 2000));
  let best = null;
  const tryAdopt = m => {
    if (!m || !m.length || !validLarge(m, rem, P)) return;
    const s = { m, ...statsLarge(m, rem, P) };
    if (betterLarge(s, best)) best = s;
  };

  // Phase 1: Instant layer-division + greedy baselines
  for (const mode of [0, 1, 2, 3]) {
    if (mode > 0 && performance.now() > end - 50) break;
    tryAdopt(greedyLarge(rem, P, [], mode, false));
    if (best && best.tab === 1 && best.ov === 0) break;
  }

  // Phase 2: Beam search over layer candidates when not already optimal (tab=1, ov=0)
  if (!best || best.tab > 1 || best.ov > 0) {
    const phase2End = Math.min(end - 120, t0 + 1300);
    let beam = [{ cur: rem.slice(), m: [], ov: 0, tl: 0 }];
    const maxDepth = best ? Math.min(best.tab - 1, 8) : 6;

    for (let depth = 0; depth < maxDepth && beam.length && performance.now() < phase2End; depth++) {
      const nextBeam = [];
      const seen = new Set();
      for (const node of beam) {
        if (performance.now() >= phase2End) break;
        const cands = layerCandidates(node.cur, P, depth > 0);
        for (const c of cands) {
          if (!c.all) continue;
          tryAdopt([...node.m, { r: c.r.slice(), L: c.L }]);
          break;
        }
        if (best && node.m.length + 1 >= best.tab && best.ov === 0) continue;

        const picks = [];
        const pSeen = new Set();
        const addPick = c => {
          if (!c || c.all) return;
          const k = c.r.join(',') + '@' + c.L;
          if (!pSeen.has(k)) {
            pSeen.add(k);
            picks.push(c);
          }
        };
        const partials = cands.filter(c => !c.all);
        partials.slice(0, 3).forEach(addPick);
        partials
          .slice()
          .sort((a, b) => b.ex - a.ex || b.use - a.use || a.ov - b.ov)
          .slice(0, 2)
          .forEach(addPick);
        partials
          .slice()
          .sort((a, b) => a.ov - b.ov || b.use - a.use)
          .slice(0, 2)
          .forEach(addPick);

        for (const c of picks) {
          const nextCur = applyMove(node.cur, c.r, c.L);
          const nm = [...node.m, { r: c.r.slice(), L: c.L }];
          if (!nextCur.some(x => x > 0)) {
            tryAdopt(nm);
            continue;
          }
          if (best && nm.length + 1 >= best.tab) continue;
          if (depth <= 1 && performance.now() < phase2End) {
            tryAdopt(greedyLarge(nextCur, P, nm, 0, true));
          }
          const sk = nextCur.join(',');
          if (!seen.has(sk)) {
            seen.add(sk);
            const remSum = nextCur.reduce((a, b) => a + b, 0);
            const remAct = nextCur.reduce((a, b) => a + (b > 0 ? 1 : 0), 0);
            const score = remSum / Math.max(1, P.maxR * P.maxL) + remAct * 0.25 + (node.ov + c.ov) * 0.01;
            nextBeam.push({ cur: nextCur, m: nm, ov: node.ov + c.ov, tl: node.tl + c.L, score });
          }
        }
      }
      nextBeam.sort((a, b) => a.score - b.score);
      beam = nextBeam.slice(0, 8);
    }
  }

  // Phase 3: Time-bounded exact search boost when combinatorics are safe
  if ((!best || best.tab > 1 || best.ov > 0) && performance.now() < end - 100) {
    if (!combExceeds(act + P.maxR, P.maxR, 30000)) {
      const kCap = best ? Math.min(best.k, 4) : 4;
      for (let K = 1; K <= kCap && performance.now() < end - 60; K++) {
        const b = search(rem, K, P.tol, P, Math.min(end, performance.now() + 250), 7, false, 1, true);
        if (b) tryAdopt(b.m);
        if (best && best.tab === 1 && best.ov === 0) break;
      }
    }
  }

  if (!best) {
    // Ultimate fallback at L=1 chunking so valid output is always returned if solvable within MAX_MARKERS_LARGE
    const fb = greedyLarge(rem, P, [], 2, true);
    if (fb && validLarge(fb, rem, P)) {
      best = { m: fb, ...statsLarge(fb, rem, P) };
    } else {
      throw new Error('Không thể phủ nhu cầu trong giới hạn số sơ đồ cho phép.');
    }
  }

  const ordered = order(best.m, rem);
  if (validLarge(ordered, rem, P)) best.m = ordered;

  return {
    m: best.m,
    note: `${best.k} sơ đồ, ${best.tab} bàn, dư ${best.ov} con (mỗi size dư tối đa ${P.tol}). Tính trong ${Math.round(
      performance.now() - t0
    )} ms, kết quả tốt nhất tìm được, chưa chứng minh là tối ưu tuyệt đối.`
  };
}

function solveManyLarge(rem, P, first, budget = 2000) {
  const t0 = performance.now();
  const end = t0 + Math.min(2500, Math.max(250, Number(budget) || 2000));
  const act = rem.filter(x => x > 0).length;
  const pool = [first];
  const seen = new Set([mkey(first.m)]);

  const add = m => {
    if (!m || !m.length || !validLarge(m, rem, P)) return;
    const ord = order(m, rem);
    const clean = validLarge(ord, rem, P) ? ord : m;
    const k = mkey(clean);
    if (seen.has(k)) return;
    seen.add(k);
    pool.push({ m: clean, ...mstat(clean, rem, P) });
  };

  for (const mode of [0, 1, 2, 3]) {
    if (performance.now() > end) break;
    add(greedyLarge(rem, P, [], mode, false));
  }

  const firstCands = layerCandidates(rem, P, false);
  for (const c of firstCands.slice(0, 8)) {
    if (performance.now() > end) break;
    if (c.all) {
      add([{ r: c.r.slice(), L: c.L }]);
    } else {
      const rem2 = applyMove(rem, c.r, c.L);
      const sub = solveLarge(rem2, P, Math.min(250, Math.max(80, end - performance.now())));
      if (sub && sub.m) add([{ r: c.r.slice(), L: c.L }, ...sub.m]);
    }
  }

  if (!combExceeds(act + P.maxR, P.maxR, 30000)) {
    const k0 = first.m.length;
    for (const K of [k0, k0 + 1]) {
      if (performance.now() > end) break;
      const b = search(rem, K, P.tol, P, Math.min(end, performance.now() + 250), 7, false, 1, true);
      if (b) add(b.m);
    }
  }

  const sm = [];
  if (act > 1) {
    for (const f0 of [null, first.m[0]]) {
      for (const V of [0, 1]) {
        if (performance.now() > end) break;
        const m = smallFirstLarge(rem, P, f0, V);
        if (!m || m.length < 2 || !validLarge(m, rem, P)) continue;
        const k = mkey(m);
        if (seen.has(k)) continue;
        seen.add(k);
        sm.push({
          m,
          ...mstat(m, rem, P),
          sm: true,
          tag: 'từ sơ đồ 2 triệt tiêu size ít trước'
        });
      }
    }
    sm.sort((a, b) => a.tab - b.tab || a.ov - b.ov || a.k - b.k);
  }

  const f = pool[0];
  pool.sort((a, b) => a.tab - b.tab || a.ov - b.ov || a.k - b.k);
  if (pool[0] !== f && pool[0].tab === f.tab && pool[0].ov === f.ov && pool[0].k === f.k) {
    pool.splice(pool.indexOf(f), 1);
    pool.unshift(f);
  }
  const keep = sm.slice(0, 2);
  return pool.slice(0, 6 - keep.length).concat(keep);
}

function reuseSolveLarge(rem, P, R0) {
  const n = rem.length;
  const validR0 = R0.filter(pt => {
    const sr = pt.r.reduce((a, b) => a + b, 0);
    return sr >= 1 && sr <= P.maxR;
  });
  if (!validR0.length) return null;
  const K0 = new Set(validR0.map(p => p.r.join(',')));
  const apply = (rm, r, L) => rm.map((x, i) => Math.max(0, x - L * r[i]));
  const cands = rm => {
    const o = [];
    for (const p of validR0) {
      const r = p.r;
      if (!r.some((v, i) => v > 0 && rm[i] > 0)) continue;
      const Ls = new Set();
      let Lm = P.maxL;
      for (let i = 0; i < n; i++) {
        if (r[i] > 0) {
          Lm = Math.min(Lm, Math.floor((rm[i] + P.tol) / r[i]));
          if (rm[i] > 0) Ls.add(Math.ceil(rm[i] / r[i]));
        }
      }
      for (const L of Ls) {
        if (L < 1 || L > Lm) continue;
        const nr = apply(rm, r, L);
        if (!r.some((v, i) => v > 0 && rm[i] > 0 && nr[i] === 0)) continue;
        let use = 0;
        for (let i = 0; i < n; i++) use += Math.min(r[i] * L, rm[i]);
        o.push({ p, L, nr, use });
      }
    }
    return o.sort((a, b) => b.use - a.use);
  };
  let level = [{ rem, seq: [], use: 0 }];
  const all = [{ rem, seq: [], use: 0 }];
  for (let d = 0; d < 6 && level.length; d++) {
    const nx = [];
    for (const nd of level) {
      for (const c of cands(nd.rem).slice(0, 6)) {
        if (nd.seq.some(s => s.r.join() === c.p.r.join())) continue;
        const x = {
          rem: c.nr,
          seq: [...nd.seq, { r: c.p.r.slice(), L: c.L, len: c.p.len || '', ru: true }],
          use: nd.use + c.use
        };
        nx.push(x);
        all.push(x);
      }
    }
    level = nx.sort((a, b) => b.use - a.use).slice(0, 8);
  }
  const sum = x => x.reduce((a, b) => a + b, 0);
  const quick = rm => greedyLarge(rm, P, [], 0, true);
  all.sort((a, b) => sum(a.rem) - sum(b.rem) || b.use - a.use);
  let best = null;
  for (const nd of all.slice(0, 14)) {
    const comp = sum(nd.rem) ? quick(nd.rem) : [];
    if (!comp) continue;
    const nw = comp.filter(x => !K0.has(x.r.join(','))).length;
    const m = [...nd.seq, ...comp.map(x => ({ r: x.r, L: x.L, len: '', ru: K0.has(x.r.join(',')) }))];
    if (!validLarge(m, rem, P)) continue;
    const s = { m, nw, rm: nd.rem, seqn: nd.seq.length, ...stats(m, rem, P) };
    if (
      !best ||
      s.nw < best.nw ||
      (s.nw === best.nw &&
        (s.tab < best.tab || (s.tab === best.tab && (s.ov < best.ov || (s.ov === best.ov && s.k < best.k)))))
    ) {
      best = s;
    }
  }
  if (!best) return null;
  if (sum(best.rm) > 0) {
    const res = solveLarge(best.rm, P, 1000);
    const m2 = [
      ...best.m.slice(0, best.seqn),
      ...res.m.map(x => ({ r: x.r, L: x.L, len: '', ru: K0.has(x.r.join(',')) }))
    ];
    const nw2 = res.m.filter(x => !K0.has(x.r.join(','))).length;
    if (validLarge(m2, rem, P)) {
      const s2 = { m: m2, nw: nw2, ...stats(m2, rem, P) };
      if (
        s2.nw < best.nw ||
        (s2.nw === best.nw && s2.tab < best.tab) ||
        (s2.nw === best.nw && s2.tab === best.tab && s2.ov < best.ov)
      ) {
        best = s2;
      }
    }
  }
  let m = order(best.m, rem);
  if (!validLarge(m, rem, P)) {
    m = best.m;
    if (!validLarge(m, rem, P)) return null;
  }
  const nw = m.filter(x => !x.ru).length;
  return { m, nw, ...mstat(m, rem, P) };
}

export const descAlt = (x, r0) =>
  `${x.k} sơ đồ · ${x.tab} bàn · dư ${x.ov} con · tối đa ${x.ms} size/sơ đồ` +
  (r0 ? ` · dùng lại ${x.k - x.nw}/${x.k} tỷ lệ đợt trước` : '') +
  (x.tag ? ` · ${x.tag}` : '');

function mapRows(rows, n) {
  return rows.map(y => ({
    r: y.r.slice(0, n),
    L: y.L,
    lock: false,
    len: y.len || '',
    ru: !!y.ru
  }));
}

export function runAutoSolve({ mode, rem, p, dir = 'next', prevPatterns = [], firstAlt = null, firstNote = '', rowIndex = 0 }) {
  const n = rem.length;
  const P = p;
  const R0 = prevPatterns;

  if (mode === 'row') {
    const s = step(rem, P);
    if (!s) {
      return { found: false, row: null, note: 'Không còn gì để cắt trước dòng này.' };
    }
    return {
      found: true,
      row: { r: s.r.slice(0, n), L: s.L, lock: true, ru: false },
      note: `Dòng ${rowIndex + 1}: tỷ lệ và lớp tính riêng cho dòng này, vẫn triệt tiêu ít nhất một size.`
    };
  }

  const K0 = new Set(R0.map(pt => pt.r.join(',')));

  if (mode === 'block_first') {
    let f = null;
    let note = '';
    if (R0.length) {
      const ru = reuseSolve(rem, P, R0);
      if (ru) {
        f = { ...ru, tag: 'bám tỷ lệ đợt trước' };
        note = `Bám lại ${ru.m.length - ru.nw} tỷ lệ của đợt trước, tạo mới ${ru.nw}. Bấm Auto lần nữa để xem phương án khác.`;
      }
    }
    if (!f) {
      const res = solve(rem, P);
      f = { m: res.m, ...mstat(res.m, rem, P), tag: 'tốt nhất' };
      f.nw = res.m.filter(x => !K0.has(x.r.join(','))).length;
      note =
        (R0.length ? 'Không bám được tỷ lệ đợt trước, tạo tỷ lệ mới. ' : '') +
        'Kết quả tốt nhất tìm được, chưa chứng minh là tối ưu tuyệt đối. Bấm Auto lần nữa để xem phương án khác.';
    }
    f.desc = descAlt(f, R0.length);
    const list = [f];
    const m = mapRows(f.m, n);
    const fullNote = `Phương án 1/1: ${f.desc}. ${note}`;
    return {
      unchanged: false,
      alt: { list, i: 0, full: false, note },
      m,
      note: fullNote
    };
  }

  if (mode === 'block_many') {
    const f0In = { ...firstAlt, ...mstat(firstAlt.m, rem, P) };
    if (typeof firstAlt.nw === 'number') f0In.nw = firstAlt.nw;
    else f0In.nw = firstAlt.m.filter(y => !K0.has(y.r.join(','))).length;
    if (firstAlt.tag) f0In.tag = firstAlt.tag;

    const l = solveMany(rem, P, f0In, 2000);
    const f0 = l[0];
    l.forEach((x, i) => {
      x.nw = i === 0 ? x.nw : x.m.filter(y => !K0.has(y.r.join(','))).length;
      if (i > 0 && !x.sm) {
        const t = [];
        if (x.tab < f0.tab) t.push('ít bàn hơn PA1');
        if (x.ms < f0.ms) t.push('ít size/sơ đồ hơn PA1');
        if (x.k > f0.k) t.push('nhiều sơ đồ hơn PA1');
        if (x.tab > f0.tab) t.push('nhiều bàn hơn PA1');
        x.tag = t.join(', ');
      }
    });
    const list = [
      f0,
      ...l.slice(1).filter(x => !x.sm).sort((a, b) => a.nw - b.nw || a.k - b.k || a.tab - b.tab),
      ...l.slice(1).filter(x => x.sm)
    ].map(x => ({ ...x, desc: descAlt(x, R0.length) }));

    if (list.length === 1) {
      return {
        unchanged: true,
        alt: { list, i: 0, full: true, note: firstNote },
        m: null,
        note: 'Không tìm thêm được phương án khác nhau rõ rệt với thông số hiện tại.'
      };
    }
    const L = list.length;
    const nextIdx = (0 + (dir === 'prev' ? -1 : 1) + L) % L;
    const chosen = list[nextIdx];
    const m = mapRows(chosen.m, n);
    const fullNote =
      `Phương án ${nextIdx + 1}/${L}: ${chosen.desc}.` +
      (nextIdx === 0 && firstNote ? ` ${firstNote}` : '');
    return {
      unchanged: false,
      alt: { list, i: nextIdx, full: true, note: firstNote },
      m,
      note: fullNote
    };
  }

  throw new Error('Chế độ Auto không hợp lệ.');
}

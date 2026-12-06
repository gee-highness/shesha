"""Vertical alignment solver (docs/CIVIL_PLAN.md phase 1).

Gives every road / path an absolute design elevation `y` (centimetres, one per vertex, after densifying to <= 10 m) that
  * is shared exactly at junction nodes,
  * stays within its class grade limit (SANRAL/TRH17 short-stretch values),
  * is smooth (screened-Laplacian fairing ~15 m, i.e. no DEM saw-tooth),
  * spans valleys on OSM bridges (bridge interiors are free of the ground and kept >= ground + 0.5 m),
  * clears lower roads at overpasses by 5.2 m + deck (re-solved against the lower road's own profile),
then conforms the terrain DEM to the roads (cut / fill blended out on 1:2 side slopes), so the ground meets the road.
Used by build_world.py: `roads, dem_h, stats = solve(roads, dem, req, lift)`.
"""
import math, heapq
import numpy as np
DBG = {}

# max grade per class (motorway, trunk, primary, secondary, tertiary, residential, service, track, path)
GRADE = [0.08, 0.09, 0.10, 0.12, 0.14, 0.20, 0.20, 0.25, 0.60]   # mountainous-terrain maxima (TRH17 / AASHTO), paths incl. steps
SPACING = 10.0          # densify roads to this spacing (m)
CLEAR_ROAD = 5.2 + 0.9  # clearance over a lower road + deck depth (m)


def terrain_fn(dem):
    nx, nz, S, x0, z0 = dem["nx"], dem["nz"], dem["step"], dem["x0"], dem["z0"]
    H = np.asarray(dem["h"], dtype=np.float64).reshape(nz, nx)

    def th(x, z):
        """Same triangles as the game's terrain mesh (diagonal b-c)."""
        x = np.asarray(x, dtype=np.float64); z = np.asarray(z, dtype=np.float64)
        u = np.clip((x - x0) / S, 0, nx - 1.0001); v = np.clip((z - z0) / S, 0, nz - 1.0001)
        i = np.floor(u).astype(int); j = np.floor(v).astype(int); fu = u - i; fv = v - j
        a = H[j, i]; b = H[j, i + 1]; c = H[j + 1, i]; d = H[j + 1, i + 1]
        return np.where(fu + fv <= 1, a + fu * (b - a) + fv * (c - a), d + (1 - fu) * (c - d) + (1 - fv) * (b - d))
    return th, H


def solve(roads, dem, req, lift):
    th, H = terrain_fn(dem)
    # ---- densify, collect vertices (junctions merged by exact projected coordinates)
    key_id, X, Z, CLS, BRI, TG, W = {}, [], [], [], [], [], []
    ways = []          # per road: list of vertex ids, or None
    reqmin = {}        # vertex id -> required rise above ground (overpass crossing points)
    def vid(k, x, z, c):
        if k is not None and k in key_id: i = key_id[k]; CLS[i] = min(CLS[i], c); return i
        i = len(X); X.append(x); Z.append(z); CLS.append(c); BRI.append(False); TG.append(0.0); W.append(0.5)
        if k is not None: key_id[k] = i
        return i
    for wi, r in enumerate(roads):
        if r["c"] > 8: ways.append(None); continue
        p, c, dz = r["p"], r["c"], r.get("dz")
        n = len(p) // 2; ids = []; dzs = []
        for k in range(n):
            x, z = p[2 * k] / 10, p[2 * k + 1] / 10
            if k:
                px, pz = p[2 * k - 2] / 10, p[2 * k - 1] / 10; L = math.hypot(x - px, z - pz); m = max(1, int(math.ceil(L / SPACING)))
                for s in range(1, m):
                    t = s / m; ids.append(vid(None, px + (x - px) * t, pz + (z - pz) * t, c))
                    dzs.append(((dz[k - 1] * (1 - t) + dz[k] * t) / 10) if dz else 0.0)
            i = vid((p[2 * k], p[2 * k + 1]), x, z, c); ids.append(i); dzs.append(dz[k] / 10 if dz else 0.0)
            if (wi, k) in req: reqmin[i] = max(reqmin.get(i, 0), req[(wi, k)])
        ways.append(ids)
        bridge = bool(r.get("bk"))
        for q, i in enumerate(ids):
            TG[i] = max(TG[i], dzs[q])
            if bridge and 0 < q < len(ids) - 1: BRI[i] = True
    N = len(X); X = np.array(X); Z = np.array(Z); G = th(X, Z); BRI = np.array(BRI); TG = np.array(TG); TGT = G + TG
    w = np.where(BRI, 0.0, 0.5); ymin = np.full(N, -1e9)
    ymin[BRI] = G[BRI] + 0.5
    for i, q in reqmin.items(): ymin[i] = max(ymin[i], G[i] + q)
    # ---- edges
    A, B, LIM = [], [], []
    for wi, ids in enumerate(ways):
        if not ids: continue
        g = GRADE[min(roads[wi]["c"], 8)] * 0.97            # 3 % margin for coordinate rounding
        if roads[wi].get("bk") and roads[wi]["c"] <= 6: g = min(g, 0.075)   # bridge decks (CIVIL_PLAN §3)
        for a, b in zip(ids, ids[1:]):
            if a == b: continue
            L = math.hypot(X[b] - X[a], Z[b] - Z[a]); A.append(a); B.append(b); LIM.append(g * max(L, 0.05))
    A = np.array(A); B = np.array(B); LIM = np.array(LIM)
    deg = np.bincount(A, minlength=N) + np.bincount(B, minlength=N); degc = np.maximum(deg, 1)

    def run(y, iters, smooth=True):
        for it in range(iters):
            if smooth:
                s = np.bincount(A, weights=y[B], minlength=N) + np.bincount(B, weights=y[A], minlength=N)
                y = np.where(deg > 0, (w * TGT + s) / (w + deg + 1e-9), TGT)
                y = np.maximum(y, ymin)
            for _ in range(3):
                d = y[B] - y[A]; ex = np.abs(d) - LIM; m = ex > 0
                if not m.any(): break
                corr = np.where(m, np.sign(d) * ex * 0.5, 0.0)
                y = y + np.bincount(A, weights=corr, minlength=N) / degc - np.bincount(B, weights=corr, minlength=N) / degc
                y = np.maximum(y, ymin)
        return y

    y = run(TGT.copy(), 500)
    # ---- overpass clearance against the lower road's solved profile (2 rounds)
    seg_ids = [(wi, ids) for wi, ids in enumerate(ways) if ids]
    grid = {}
    for wi, ids in seg_ids:
        if roads[wi].get("ly", 0) > 0: continue
        for a, b in zip(ids, ids[1:]):
            for gx in range(int(min(X[a], X[b]) // 40), int(max(X[a], X[b]) // 40) + 1):
                for gz in range(int(min(Z[a], Z[b]) // 40), int(max(Z[a], Z[b]) // 40) + 1): grid.setdefault((gx, gz), []).append((wi, a, b))
    for _round in range(2):
        changed = 0
        for i in reqmin:
            best = None
            for (wi, a, b) in grid.get((int(X[i] // 40), int(Z[i] // 40)), ()):
                ex, ez = X[b] - X[a], Z[b] - Z[a]; l2 = ex * ex + ez * ez or 1e-9
                u = max(0.0, min(1.0, ((X[i] - X[a]) * ex + (Z[i] - Z[a]) * ez) / l2)); d = math.hypot(X[i] - X[a] - ex * u, Z[i] - Z[a] - ez * u)
                if d < roads[wi]["w"] / 2 + 2 and (best is None or d < best[0]): best = (d, y[a] + (y[b] - y[a]) * u)
            if best and y[i] < best[1] + CLEAR_ROAD - 0.05: ymin[i] = max(ymin[i], best[1] + CLEAR_ROAD); changed += 1
        if not changed: break
        y = run(y, 300)
    # exact grade guarantee: lower (cut) and upper (fill) Lipschitz envelopes over the road graph, averaged; then lifted to the
    # propagated hard minimums (bridge soffits / overpass clearance). Every term is Lipschitz with the class limit, so is the result.
    adj = [[] for _ in range(N)]
    for a, b, l in zip(A.tolist(), B.tolist(), LIM.tolist()): adj[a].append((b, l)); adj[b].append((a, l))
    def envelope(v0):
        v = v0.tolist(); h = [(v[i], i) for i in range(N)]; heapq.heapify(h)
        while h:
            d, u = heapq.heappop(h)
            if d > v[u]: continue
            for (k, l) in adj[u]:
                nd = d + l
                if nd < v[k] - 1e-9: v[k] = nd; heapq.heappush(h, (nd, k))
        return np.array(v)
    lo = envelope(y); hi = -envelope(-y); y = 0.5 * (lo + hi)
    has_min = ymin > -1e8
    if has_min.any(): y = np.maximum(y, -envelope(-np.where(has_min, ymin, -1e9)))
    # ---- stats (gates)
    d = np.abs(y[B] - y[A]); L = LIM / np.array([GRADE[min(c, 8)] for c in np.minimum(np.array(CLS)[A], 8)])
    over = (d - LIM) > 0.02
    DBG.update(A=A, B=B, y=y, G=G, ymin=ymin, BRI=BRI, CLS=np.array(CLS), LIM=LIM, deg=deg, over=over, X=X, Z=Z)
    stats = {"vertices": int(N), "edges": int(len(A)), "edges_over_limit": int(over.sum()), "max_grade_pct": round(float((d / np.maximum(L, 0.05)).max() * 100), 1),
             "max_fill_m": round(float((y - G)[~BRI].max()), 1), "max_cut_m": round(float((G - y)[~BRI].max()), 1)}
    # ---- write back: densified p, absolute y (dm), dz (rise above ground, only where elevated)
    for wi, ids in enumerate(ways):
        if not ids: continue
        r = roads[wi]
        r["p"] = [int(round(v)) for i in ids for v in (X[i] * 10, Z[i] * 10)]
        r["y"] = [int(round(y[i] * 100)) for i in ids]   # centimetres
        rise = [y[i] - G[i] for i in ids]
        if (r.get("bk") or r.get("dz")) and max(rise) > 0.25: r["dz"] = [int(round(max(0.0, v) * 10)) for v in rise]
        else: r.pop("dz", None)
        r["br"] = 1 if ((r.get("bk") and r["c"] <= 6) or r.get("dz")) else 0
    # ---- terrain conform: posts near ground-level roads take the road height, blended out on 1:2 side slopes
    nx, nz, S, x0, z0 = dem["nx"], dem["nz"], dem["step"], dem["x0"], dem["z0"]
    bw = np.zeros((nz, nx)); by = np.zeros((nz, nx))
    for wi, ids in enumerate(ways):
        if not ids: continue
        r = roads[wi]; hw = r["w"] / 2
        if r["c"] > 8: continue
        lf = lift[min(r["c"], len(lift) - 1)]
        for a, b in zip(ids, ids[1:]):
            if BRI[a] or BRI[b] or TG[a] > 0.25 or TG[b] > 0.25: continue   # bridge decks and overpass ramps keep the ground under them
            dev = max(abs(y[a] - G[a]), abs(y[b] - G[b])); reach = hw + 1 + 4 + 2 * dev; reach = min(reach, hw + 40)
            i0 = max(0, int((min(X[a], X[b]) - reach - x0) // S)); i1 = min(nx - 1, int((max(X[a], X[b]) + reach - x0) // S) + 1)
            j0 = max(0, int((min(Z[a], Z[b]) - reach - z0) // S)); j1 = min(nz - 1, int((max(Z[a], Z[b]) + reach - z0) // S) + 1)
            if i1 < i0 or j1 < j0: continue
            jj, ii = np.mgrid[j0:j1 + 1, i0:i1 + 1]; px = x0 + ii * S; pz = z0 + jj * S
            ex, ez = X[b] - X[a], Z[b] - Z[a]; l2 = ex * ex + ez * ez or 1e-9
            u = np.clip(((px - X[a]) * ex + (pz - Z[a]) * ez) / l2, 0, 1); dd = np.hypot(px - X[a] - ex * u, pz - Z[a] - ez * u)
            ry = y[a] + (y[b] - y[a]) * u + lf - 0.02
            fade = 4 + 2 * np.abs(ry - H[jj, ii])
            wt = np.clip(1 - (dd - (hw + 1)) / fade, 0, 1)
            sub_w = bw[j0:j1 + 1, i0:i1 + 1]; upd = wt > sub_w
            sub_w[upd] = wt[upd]; by[j0:j1 + 1, i0:i1 + 1][upd] = ry[upd]
    Hn = H * (1 - bw) + by * bw
    stats["posts_conformed"] = int((bw > 0).sum())
    return roads, Hn.ravel().tolist(), stats

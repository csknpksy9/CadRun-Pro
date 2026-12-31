// The inner loops of backend/cam/drop.py, for places without numba (phones and tablets). Same steps, same order.
#include <math.h>
#include <stdint.h>
#define KEEP __attribute__((visibility("default"), used))
typedef double d;
static inline d max2(d a, d b) { return a > b ? a : b; }
static inline d min2(d a, d b) { return a < b ? a : b; }
static inline d under(d e, d a, d rc) {
  if (e <= a || rc <= 0) return 0;
  d q = rc * rc - (e - a) * (e - a);
  return q > 0 ? rc - sqrt(q) : rc;
}
static d edge(d px, d py, const d *a, const d *b, d R, d rc, d best) {
  d m = max2(a[2], b[2]);
  if (m <= best) return best;
  d dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, flat = R - rc;
  if (L2 < 1e-18) { d e = hypot(px - a[0], py - a[1]); return e <= R ? max2(best, m - under(e, flat, rc)) : best; }
  d t0 = ((px - a[0]) * dx + (py - a[1]) * dy) / L2, ex = a[0] + t0 * dx - px, ey = a[1] + t0 * dy - py, d2 = ex * ex + ey * ey;
  if (d2 > R * R) return best;
  d w = sqrt((R * R - d2) / L2), lo = max2(0, t0 - w), hi = min2(1, t0 + w), dz = b[2] - a[2];
  if (lo > hi) return best;
  if (rc <= 0) return max2(best, a[2] + dz * (dz > 0 ? hi : lo));
  for (int i = 0; i < 40; i++) {
    if ((hi - lo) * (hi - lo) * L2 < 1e-10) break;
    d p = lo + (hi - lo) * 0.382, q = lo + (hi - lo) * 0.618;
    d fp = a[2] + dz * p - under(sqrt(d2 + (p - t0) * (p - t0) * L2), flat, rc), fq = a[2] + dz * q - under(sqrt(d2 + (q - t0) * (q - t0) * L2), flat, rc);
    if (fp < fq) lo = p; else hi = q;
  }
  d t = (lo + hi) / 2;
  return max2(best, a[2] + dz * t - under(sqrt(d2 + (t - t0) * (t - t0) * L2), flat, rc));
}
static d facet(d px, d py, const d *t, const d *n, d R, d rc, d best) {
  if (n[2] < 1e-6) return best;
  d s = hypot(n[0], n[1]), cx = px, cy = py;
  if (s > 1e-9) { d k = (R - rc + rc * s) / s; cx = px - n[0] * k; cy = py - n[1] * k; }
  int sign = 0;
  for (int i = 0; i < 3; i++) {
    int j = (i + 1) % 3;
    d c = (t[3 * j] - t[3 * i]) * (cy - t[3 * i + 1]) - (t[3 * j + 1] - t[3 * i + 1]) * (cx - t[3 * i]);
    if (c > 1e-12) { if (sign < 0) return best; sign = 1; }
    else if (c < -1e-12) { if (sign > 0) return best; sign = -1; }
  }
  d z = t[2] - (n[0] * (cx - t[0]) + n[1] * (cy - t[1])) / n[2];
  return max2(best, z - rc * (1 - n[2]));
}
// box: m*4, at: nx*ny+1 → how many places the list needs
KEEP int32_t cells_count(const d *T, int32_t m, d x0, d y0, d c, int32_t nx, int32_t ny, d R, int64_t *box, int64_t *at) {
  for (int32_t i = 0; i <= nx * ny; i++) at[i] = 0;
  for (int32_t k = 0; k < m; k++) {
    const d *t = T + 9 * k; int64_t *b = box + 4 * k, v;
    v = (int64_t)((min2(min2(t[0], t[3]), t[6]) - R - x0) / c); b[0] = v > 0 ? v : 0;
    v = (int64_t)((max2(max2(t[0], t[3]), t[6]) + R - x0) / c); b[1] = v < nx - 1 ? v : nx - 1;
    v = (int64_t)((min2(min2(t[1], t[4]), t[7]) - R - y0) / c); b[2] = v > 0 ? v : 0;
    v = (int64_t)((max2(max2(t[1], t[4]), t[7]) + R - y0) / c); b[3] = v < ny - 1 ? v : ny - 1;
    for (int64_t i = b[0]; i <= b[1]; i++) for (int64_t j = b[2]; j <= b[3]; j++) at[i * ny + j + 1]++;
  }
  for (int32_t i = 0; i < nx * ny; i++) at[i + 1] += at[i];
  return (int32_t)at[nx * ny];
}
KEEP void cells_fill(int32_t m, int32_t ny, const int64_t *box, int64_t *fill, int64_t *lst) {
  for (int32_t k = 0; k < m; k++) { const int64_t *b = box + 4 * k;
    for (int64_t i = b[0]; i <= b[1]; i++) for (int64_t j = b[2]; j <= b[3]; j++) lst[fill[i * ny + j]++] = k; }
}
KEEP void drop(const d *P, int32_t n, const d *T, const d *N, const int64_t *at, const int64_t *lst, d x0, d y0, d c, int32_t nx, int32_t ny, d R, d rc, d floor_, d *out) {
  for (int32_t i = 0; i < n; i++) {
    d px = P[2 * i], py = P[2 * i + 1], best = floor_;
    out[i] = best;
    int64_t ix = (int64_t)((px - x0) / c), iy = (int64_t)((py - y0) / c);
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) continue;
    int64_t q = ix * ny + iy;
    for (int64_t u = at[q]; u < at[q + 1]; u++) {
      const d *t = T + 9 * lst[u], *nn = N + 3 * lst[u];
      if (max2(max2(t[2], t[5]), t[8]) <= best) continue;
      best = facet(px, py, t, nn, R, rc, best);
      for (int e = 0; e < 3; e++) best = edge(px, py, t + 3 * e, t + 3 * ((e + 1) % 3), R, rc, best);
    }
    out[i] = best;
  }
}

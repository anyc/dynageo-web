(function (root) {
  // Real roots are isolated between derivative roots, including repeated roots.
  function realRoots(coefficients) {
    const scale = Math.max(...coefficients.map(Math.abs));
    if (!scale || !Number.isFinite(scale)) return [];
    const c = coefficients.map((x) => x / scale);
    while (c.length > 1 && Math.abs(c.at(-1)) < 1e-14) c.pop();
    function within(p) {
      const magnitude = Math.max(...p.map(Math.abs));
      if (!magnitude) return [];
      while (p.length > 1 && Math.abs(p.at(-1)) < magnitude * 1e-14) p.pop();
      const degree = p.length - 1;
      if (!degree) return [];
      if (degree === 1) {
        const x = -p[0] / p[1];
        return x >= -1 - 1e-12 && x <= 1 + 1e-12
          ? [Math.max(-1, Math.min(1, x))]
          : [];
      }
      const evaluate = (x) => p.reduceRight((v, a) => v * x + a, 0),
        tolerance = (x) =>
          Math.max(
            magnitude * 1e-12,
            p.reduceRight((v, a) => v * Math.abs(x) + Math.abs(a), 0) * 1e-10,
          ),
        critical = within(p.slice(1).map((v, i) => v * (i + 1))).filter((x) =>
          x > -1 && x < 1
        ).sort((a, b) => a - b),
        cuts = [-1, ...critical, 1],
        roots = [];
      for (const x of cuts) {
        if (Math.abs(evaluate(x)) <= tolerance(x)) roots.push(x);
      }
      for (let i = 0; i < cuts.length - 1; i++) {
        let a = cuts[i], b = cuts[i + 1], fa = evaluate(a), fb = evaluate(b);
        if (fa * fb >= 0) continue;
        for (let j = 0; j < 80; j++) {
          const m = (a + b) / 2, fm = evaluate(m);
          if (fa * fm <= 0) {
            b = m;
            fb = fm;
          } else {
            a = m;
            fa = fm;
          }
        }
        roots.push((a + b) / 2);
      }
      return roots.sort((a, b) => a - b).filter((x, i, arr) =>
        !i || Math.abs(x - arr[i - 1]) > 1e-8
      );
    }
    const central = within(c.slice()),
      outer = within(c.slice().reverse()).filter((x) =>
        Math.abs(x) > 1e-14 && Math.abs(x) < 1 - 1e-10
      ).map((x) => 1 / x);
    return [...central, ...outer].sort((a, b) => a - b).filter((x, i, arr) =>
      !i || Math.abs(x - arr[i - 1]) > 1e-7 * Math.max(1, Math.abs(x))
    );
  }

  // Ellipses are center + u*cos(t) + v*sin(t); circles use orthogonal u,v.
  function intersectConics(first, second) {
    const { center: c, u, v } = first,
      { center: d, u: w, v: z } = second,
      det = w.x * z.y - w.y * z.x;
    if (Math.abs(det) < 1e-12) return [];
    function inverse(q) {
      return {
        x: (q.x * z.y - q.y * z.x) / det,
        y: (w.x * q.y - w.y * q.x) / det,
      };
    }
    const k = inverse({ x: c.x - d.x, y: c.y - d.y }),
      a = inverse(u),
      b = inverse(v),
      dot = (p, q) => p.x * q.x + p.y * q.y;
    const A = dot(a, a),
      B = dot(b, b),
      C = 2 * dot(a, b),
      D = 2 * dot(k, a),
      E = 2 * dot(k, b),
      F = dot(k, k) - 1;
    const poly = [
      A + D + F,
      2 * C + 2 * E,
      -2 * A + 4 * B + 2 * F,
      -2 * C + 2 * E,
      A - D + F,
    ];
    if (Math.max(...poly.map(Math.abs)) < 1e-12) return [];
    const angles = realRoots(poly).map((t) => 2 * Math.atan(t));
    if (Math.abs(A - D + F) < 1e-9 * Math.max(1, A, B, Math.abs(F))) {
      angles.push(Math.PI);
    }
    const points = angles.map((t) => ({
      x: c.x + u.x * Math.cos(t) + v.x * Math.sin(t),
      y: c.y + u.y * Math.cos(t) + v.y * Math.sin(t),
    }));
    return points.filter((p, i) => {
      const q = inverse({ x: p.x - d.x, y: p.y - d.y });
      return Math.abs(q.x * q.x + q.y * q.y - 1) < 1e-6 &&
        points.findIndex((candidate) =>
            Math.hypot(candidate.x - p.x, candidate.y - p.y) <
              1e-7 * Math.max(1, Math.hypot(u.x, u.y), Math.hypot(v.x, v.y))
          ) === i;
    });
  }
  function intersectConicLine(conic, p, q) {
    const { center: c, u, v } = conic, det = u.x * v.y - u.y * v.x;
    if (Math.abs(det) < 1e-12) return [];
    const x = p.x - c.x,
      y = p.y - c.y,
      dx = q.x - p.x,
      dy = q.y - p.y,
      px = (x * v.y - y * v.x) / det,
      py = (u.x * y - u.y * x) / det,
      vx = (dx * v.y - dy * v.x) / det,
      vy = (u.x * dy - u.y * dx) / det;
    const a = vx * vx + vy * vy,
      b = 2 * (px * vx + py * vy),
      d = px * px + py * py - 1,
      disc = b * b - 4 * a * d;
    if (a < 1e-20 || disc < -1e-9) return [];
    const root = Math.sqrt(Math.max(0, disc)),
      ts = disc < 1e-9
        ? [-b / (2 * a)]
        : [(-b - root) / (2 * a), (-b + root) / (2 * a)];
    return ts.map((t) => ({ x: p.x + t * dx, y: p.y + t * dy }));
  }
  // Intersect an inverted ellipse with an ellipse by substituting the latter's
  // rational parameterization into the former's implicit equation.
  function intersectInvertedConic(source, inversion, other) {
    const { center: s, u, v } = source,
      { center: c, radius } = inversion,
      { center: o, u: a, v: b } = other,
      det = u.x * v.y - u.y * v.x;
    if (Math.abs(det) < 1e-12 || radius <= 0) return [];
    const add = (p, q) =>
      Array.from(
        { length: Math.max(p.length, q.length) },
        (_, i) => (p[i] || 0) + (q[i] || 0),
      );
    const mul = (p, q) => {
      const r = Array(p.length + q.length - 1).fill(0);
      for (let i = 0; i < p.length; i++) {
        for (let j = 0; j < q.length; j++) r[i + j] += p[i] * q[j];
      }
      return r;
    };
    const scale = (p, k) => p.map((x) => x * k),
      nx = [o.x - c.x + a.x, 2 * b.x, o.x - c.x - a.x],
      ny = [o.y - c.y + a.y, 2 * b.y, o.y - c.y - a.y],
      den = add(mul(nx, nx), mul(ny, ny)),
      dx = add(
        scale(den, c.x - s.x),
        scale(mul(nx, [1, 0, 1]), radius * radius),
      ),
      dy = add(
        scale(den, c.y - s.y),
        scale(mul(ny, [1, 0, 1]), radius * radius),
      );
    const x = scale(add(scale(dx, v.y), scale(dy, -v.x)), 1 / det),
      y = scale(add(scale(dy, u.x), scale(dx, -u.y)), 1 / det),
      poly = add(add(mul(x, x), mul(y, y)), scale(mul(den, den), -1));
    if (Math.max(...poly.map(Math.abs)) < 1e-12) return [];
    const angles = realRoots(poly).map((t) => 2 * Math.atan(t)),
      last = poly.at(-1),
      magnitude = Math.max(...poly.map(Math.abs));
    if (Math.abs(last) <= magnitude * 1e-10) angles.push(Math.PI);
    const result = [];
    for (const angle of angles) {
      const p = {
          x: o.x + a.x * Math.cos(angle) + b.x * Math.sin(angle),
          y: o.y + a.y * Math.cos(angle) + b.y * Math.sin(angle),
        },
        dx = p.x - c.x,
        dy = p.y - c.y,
        d = dx * dx + dy * dy;
      if (d < 1e-16) continue;
      const qx = c.x + radius * radius * dx / d - s.x,
        qy = c.y + radius * radius * dy / d - s.y,
        tx = (qx * v.y - qy * v.x) / det,
        ty = (u.x * qy - u.y * qx) / det;
      if (Math.abs(tx * tx + ty * ty - 1) > 1e-6) continue;
      if (
        !result.some((q) =>
          Math.hypot(q.x - p.x, q.y - p.y) <
            1e-7 * Math.max(1, Math.hypot(a.x, a.y), Math.hypot(b.x, b.y))
        )
      ) result.push(p);
    }
    return result;
  }
  root.DynaGeometry = {
    realRoots,
    intersectConics,
    intersectConicLine,
    intersectInvertedConic,
  };
})(typeof globalThis === "object" ? globalThis : this);

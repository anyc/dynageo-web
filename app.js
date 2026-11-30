(() => {
  const canvas = document.querySelector("#board"),
    ctx = canvas.getContext("2d");
  const $ = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  const colors = {
    point: "#287d72",
    line: "#597c82",
    segment: "#718b8c",
    ray: "#597c82",
    vector: "#597c82",
    arc: "#60808a",
    circle: "#60808a",
    intersection: "#d18b55",
  };
  function colorFor(o) {
    if (o.color) return o.color;
    if (
      [
        "text",
        "comment",
        "number",
        "expression",
        "distance",
        "length",
        "area",
        "angle",
      ].includes(o.type)
    ) return "#344e55";
    if (o.type === "ellipse" || o.type === "ellipsearc") return "#60808a";
    return colors[o.type] || "#597c82";
  }
  const languageKey = "dynageoweb.language.v1";
  const labelSizeKey = "dynageoweb.labelSize.v1";
  let labelSize = 11;
  let language = "en", lastStatus = "Ready";
  try {
    const savedLanguage = localStorage.getItem(languageKey);
    language = DynaTranslations[savedLanguage] ? savedLanguage : "en";
  } catch {}
  function t(value) {
    const dictionary = DynaTranslations[language];
    if (!dictionary) return value;
    if (dictionary[value]) return dictionary[value];
    if (language !== "de") return value;
    let match = /^Tool: (.+)$/.exec(value);
    if (match) {
      return "Werkzeug: " + t(
        toolOptions().find((o) => o.dataset.tool === match[1])?.dataset.label ||
          match[1],
      );
    }
    match = /^Click two points to create a (.+)$/.exec(value);
    if (match) return "Zwei Punkte für " + t(match[1]) + " anklicken";
    match = /^Delete (.+) and (\d+) dependent objects?\?$/.exec(value);
    if (match) return `${match[1]} und ${match[2]} abhängige Objekte löschen?`;
    match =
      /^(\d+) intersections?( \(approximate search\))? · click to create the nearest$/
        .exec(value);
    if (match) {
      return `${match[1]} Schnittpunkte${
        match[2] ? " (Näherungssuche)" : ""
      } · klicken für den nächstgelegenen`;
    }
    if (value.startsWith("Cannot export original format: unsupported ")) {
      return "Export im Originalformat nicht unterstützt: " + value.slice(43) +
        ". Bitte JSON verwenden.";
    }
    if (value.startsWith("Unsupported original object: ")) {
      return "Originalobjekt nicht unterstützt: " + value.slice(29);
    }
    if (value.startsWith("Unsupported original drawing: ")) {
      return "Originalzeichnung nicht unterstützt: " + value.slice(30);
    }
    if (value.startsWith("Unknown value: ")) {
      return "Unbekannter Wert: " + value.slice(15);
    }
    if (value.endsWith(" · approximate search")) {
      return t(value.slice(0, -21)) + " · Näherungssuche";
    }
    if (value.startsWith("Could not open this file: ")) {
      return "Datei konnte nicht geöffnet werden: " + t(value.slice(26));
    }
    if (value.startsWith("Grid snapping ")) {
      return "Rasterfang " +
        (value.endsWith("on") ? "eingeschaltet" : "ausgeschaltet");
    }
    return value;
  }
  const prompt = (message, ...args) => globalThis.prompt(t(message), ...args);
  // Intl supplies the locale's decimal separator and formatting rules. We avoid
  // grouping in editable numbers so separators cannot be mistaken for decimals.
  const numberFormatters = new Map();
  function numberFormatter(decimals = null, scientific = false) {
    const key = `${language}:${decimals}:${scientific}`;
    if (!numberFormatters.has(key)) {
      const options = { useGrouping: false, numberingSystem: "latn" };
      if (decimals === null) options.maximumSignificantDigits = 17;
      else {options.minimumFractionDigits =
          options.maximumFractionDigits =
            decimals;}
      if (scientific) options.notation = "scientific";
      numberFormatters.set(key, new Intl.NumberFormat(language, options));
    }
    return numberFormatters.get(key);
  }
  function decimalSeparator() {
    return numberFormatter(1).formatToParts(1.1).find((part) =>
      part.type === "decimal"
    ).value;
  }
  function formatNumber(value, decimals = null) {
    const magnitude = Math.abs(value);
    const scientific = decimals === null && magnitude !== 0 &&
      (magnitude < 1e-6 || magnitude >= 1e21);
    return numberFormatter(decimals, scientific).format(value);
  }
  function parseNumber(value) {
    const text = String(value).trim();
    const separator = decimalSeparator();
    const normalized = separator === "." ? text : text.replace(separator, ".");
    return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)
      ? Number(normalized)
      : NaN;
  }
  function displayExpression(value) {
    const separator = decimalSeparator();
    if (separator === ".") return value;
    return value.replace(/(\d)\.(?=\d)/g, (_, digit) => digit + separator)
      .replace(/(^|[^\w.])\.(?=\d)/g, (_, prefix) => prefix + separator);
  }
  function parseExpression(value) {
    const separator = decimalSeparator();
    if (separator === ".") return value;
    const escaped = separator.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return value.replace(new RegExp(`(\\d)${escaped}(?=\\d)`, "g"), "$1.")
      .replace(new RegExp(`(^|[^\\w.])${escaped}(?=\\d)`, "g"), "$10.");
  }
  const unitsPerGrid = 40;
  let objects = [],
    tool = "select",
    selected = null,
    hover = null,
    hoverPoint = null,
    intersectionsPreview = [],
    pending = [],
    drag = null,
    zoom = 1,
    pan = { x: 0, y: 0 },
    history = [],
    future = [],
    name = "Untitled construction",
    dpr = 1,
    snap = true,
    showAxisLabels = true,
    lastTransform = null,
    previewCache = null,
    geometryDirty = true;
  const imageCache = new Map();
  const curveLengthCache = new Map();
  let imagePosition = null, nextId = Date.now() * 1000;
  function newId() {
    return ++nextId;
  }
  function lengthOf(shape) {
    if (!shape) return null;
    if (shape.inverseDomain || shape.mappedDomain) {
      if (curveLengthCache.has(shape.id)) return curveLengthCache.get(shape.id);
      if (shape.inverseDomain) {
        const source = objects.find((o) => o.id === shape.inverseDomain.source);
        const circle = objects.find((o) => o.id === shape.inverseDomain.circle);
        const center = objects.find((o) => o.id === circle?.a);
        if (source && center && !source.inverseDomain && !source.mappedDomain) {
          const parameter = shapeParameter(source, center);
          const nearest = parameter === null
            ? null
            : shapePoint(source, parameter);
          if (
            nearest && Math.hypot(nearest.x - center.x, nearest.y - center.y) <=
              1e-10 * Math.max(1, Math.abs(center.x), Math.abs(center.y))
          ) {
            curveLengthCache.set(shape.id, null);
            return null;
          }
        }
      }
      let previous = null, estimate = null;
      for (let samples = 32; samples <= 2048; samples *= 2) {
        let sum = 0, last = parametricPosition(shape, 0), valid = !!last;
        for (let i = 1; valid && i <= samples; i++) {
          const point = parametricPosition(shape, i / samples);
          if (
            !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
          ) {
            valid = false;
            break;
          }
          sum += Math.hypot(point.x - last.x, point.y - last.y);
          last = point;
        }
        if (!valid || !Number.isFinite(sum)) break;
        if (
          previous !== null &&
          Math.abs(sum - previous) <= 1e-5 * Math.max(1, sum)
        ) {
          const labelPoint = parametricPosition(shape, 0.5);
          if (labelPoint) {
            estimate = {
              value: sum,
              x: labelPoint.x,
              y: labelPoint.y,
              approximate: true,
            };
          }
          break;
        }
        previous = sum;
      }
      curveLengthCache.set(shape.id, estimate);
      return estimate;
    }
    const a = objects.find((o) => o.id === shape.a),
      b = objects.find((o) => o.id === shape.b),
      c = objects.find((o) => o.id === shape.c);
    if (!a || !b || a.invalid || b.invalid) return null;
    const dx = b.x - a.x, dy = b.y - a.y, r = Math.hypot(dx, dy);
    if (["segment", "vector"].includes(shape.type)) {
      return { value: r, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    if (shape.type === "circle") {
      return { value: 2 * Math.PI * r, x: a.x, y: a.y };
    }
    const mod = (v) => (v % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    if (shape.type === "arc") {
      if (!c || c.invalid) return null;
      const start = Math.atan2(dy, dx),
        end = Math.atan2(c.y - a.y, c.x - a.x),
        sweep = shape.anticlockwise ? mod(start - end) : mod(end - start);
      return { value: r * sweep, x: a.x, y: a.y };
    }
    if (["ellipse", "ellipsearc"].includes(shape.type)) {
      if (!c || c.invalid) return null;
      let sweep = 2 * Math.PI;
      if (shape.type === "ellipsearc") {
        const end = objects.find((o) => o.id === shape.d),
          vx = c.x - a.x,
          vy = c.y - a.y,
          det = dx * vy - dy * vx;
        if (!end || end.invalid || Math.abs(det) < 1e-12) return null;
        const x = end.x - a.x,
          y = end.y - a.y,
          theta = Math.atan2((dx * y - dy * x) / det, (x * vy - y * vx) / det);
        sweep = shape.anticlockwise ? -mod(-theta) : mod(theta);
      }
      const vx = c.x - a.x,
        vy = c.y - a.y,
        steps = 256,
        h = sweep / steps,
        speed = (t) =>
          Math.hypot(
            -dx * Math.sin(t) + vx * Math.cos(t),
            -dy * Math.sin(t) + vy * Math.cos(t),
          );
      let sum = speed(0) + speed(sweep);
      for (let i = 1; i < steps; i++) sum += (i % 2 ? 4 : 2) * speed(i * h);
      return { value: Math.abs(sum * h / 3), x: a.x, y: a.y };
    }
    return null;
  }
  function areaOf(shape) {
    if (!shape || shape.inverseDomain) return null;
    if (shape.type === "polygon") {
      const pts = shape.points.map((id) => objects.find((p) => p.id === id));
      if (!pts.length || pts.some((p) => !p || p.invalid)) return null;
      let area = 0, x = 0, y = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        area += a.x * b.y - b.x * a.y;
        x += a.x;
        y += a.y;
      }
      return {
        value: Math.abs(area) / 2,
        x: x / pts.length,
        y: y / pts.length,
      };
    }
    const a = objects.find((o) => o.id === shape.a),
      b = objects.find((o) => o.id === shape.b),
      c = objects.find((o) => o.id === shape.c);
    if (!a || !b || a.invalid || b.invalid) return null;
    if (shape.type === "circle") {
      return {
        value: Math.PI * ((b.x - a.x) ** 2 + (b.y - a.y) ** 2),
        x: a.x,
        y: a.y,
      };
    }
    if (shape.type === "ellipse" && c && !c.invalid) {
      return {
        value: Math.PI *
          Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)),
        x: a.x,
        y: a.y,
      };
    }
    return null;
  }
  function expressionValues(until = null) {
    const vars = Object.create(null);
    for (const o of objects) {
      if (o.id === until) break;
      if (
        o.type === "point" && (!o.hidden || o.retainedForDependencies) &&
        !o.invalid &&
        /^[A-Za-z_][A-Za-z_0-9]*$/.test(o.label)
      ) {
        vars[o.label + "_x"] = o.x / unitsPerGrid;
        vars[o.label + "_y"] = displayY(o.y) / unitsPerGrid;
      } else if (o.type === "number") vars[o.name] = o.value;
      else if (o.type === "expression") {
        try {
          vars[o.name] = DynaExpressions.evaluate(o.expression, vars);
        } catch {}
      } else if (o.type === "distance") {
        const a = objects.find((p) => p.id === o.a),
          b = objects.find((p) => p.id === o.b);
        if (a && b && !a.invalid && !b.invalid) {
          vars[o.name || o.label.replace(/\s/g, "")] = Math.hypot(
            b.x - a.x,
            b.y - a.y,
          ) / unitsPerGrid;
        }
      } else if (o.type === "angle") {
        const [a, b, c] = [o.a, o.b, o.c].map((id) =>
          objects.find((p) => p.id === id)
        );
        if (a && b && c && !a.invalid && !b.invalid && !c.invalid) {
          let d = Math.abs(
            Math.atan2(a.y - b.y, a.x - b.x) -
              Math.atan2(c.y - b.y, c.x - b.x),
          ) % (2 * Math.PI);
          if (d > Math.PI) d = 2 * Math.PI - d;
          vars[o.name || o.label.replace(/\s/g, "")] = d * 180 / Math.PI;
        }
      } else if (o.type === "length") {
        const length = lengthOf(objects.find((x) => x.id === o.shape));
        if (length) {
          vars[o.name || o.label.replace(/\s/g, "")] = length.value /
            unitsPerGrid;
        }
      } else if (o.type === "area") {
        const area = areaOf(objects.find((x) => x.id === o.polygon));
        if (area) {
          vars[o.name || o.label.replace(/\s/g, "")] = area.value /
            (unitsPerGrid * unitsPerGrid);
        }
      }
    }
    return vars;
  }
  const escapeText = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[c]),
    );
  const displayY = (y) => y === 0 ? 0 : -y;
  const setStatus = (s) => {
    lastStatus = s;
    $("#status").textContent = t(s);
    $("#notice").textContent = t(s);
  };
  function saveHistory() {
    previewCache = null;
    geometryDirty = true;
    curveLengthCache.clear();
    history.push(JSON.stringify({ objects, name, lastTransform }));
    if (history.length > 80) history.shift();
    future = [];
    buttons();
  }
  function buttons() {
    $("#undo").disabled = !history.length;
    $("#redo").disabled = !future.length;
  }
  // Keep geometry coordinates aligned with canvas coordinates: +y points down.
  function world(p) {
    return {
      x: (p.x - canvas.clientWidth / 2 - pan.x) / zoom,
      y: (p.y - canvas.clientHeight / 2 - pan.y) / zoom,
    };
  }
  function screen(p) {
    return {
      x: canvas.clientWidth / 2 + pan.x + p.x * zoom,
      y: canvas.clientHeight / 2 + pan.y + p.y * zoom,
    };
  }
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = devicePixelRatio || 1;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function gridStep() {
    return unitsPerGrid * 2 ** Math.floor(Math.log2(1.4 / zoom));
  }
  function draw() {
    if (geometryDirty) {
      updateDerivedPoints();
      geometryDirty = false;
    }
    const w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#f8fafb";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2 + pan.x, h / 2 + pan.y);
    ctx.scale(zoom, zoom);
    // Grid extents are in world coordinates after the canvas transform.
    ctx.strokeStyle = "#eaf0f1";
    ctx.lineWidth = 1 / zoom;
    const step = gridStep();
    const left = (-w / 2 - pan.x) / zoom,
      right = (w / 2 - pan.x) / zoom,
      top = (-h / 2 - pan.y) / zoom,
      bottom = (h / 2 - pan.y) / zoom;
    for (let x = Math.floor(left / step) * step; x <= right; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    for (let y = Math.floor(top / step) * step; y <= bottom; y += step) {
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    ctx.strokeStyle = "#d5dfe1";
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();
    ctx.moveTo(left, 0);
    ctx.lineTo(right, 0);
    ctx.moveTo(0, top);
    ctx.lineTo(0, bottom);
    ctx.stroke();
    if (showAxisLabels) {
      ctx.fillStyle = "#687d83";
      ctx.font = "11px system-ui, sans-serif";
      const axisNumber = (value) =>
        formatNumber(Number((value / unitsPerGrid).toFixed(8)));
      let labelStep = step;
      if (top <= 0 && bottom >= 0) {
        for (;;) {
          let widest = 0;
          for (
            let x = Math.ceil(left / labelStep) * labelStep;
            x <= right;
            x += labelStep
          ) {
            widest = Math.max(widest, ctx.measureText(axisNumber(x)).width);
          }
          if (labelStep * zoom >= widest + 8) break;
          labelStep *= 2;
        }
      }
      labelStep = Math.max(labelStep, step * Math.ceil(20 / (step * zoom)));
      if (top <= 0 && bottom >= 0) {
        for (
          let x = Math.ceil(left / labelStep) * labelStep;
          x <= right;
          x += labelStep
        ) {
          ctx.save();
          ctx.translate(x, 0);
          ctx.scale(1 / zoom, 1 / zoom);
          ctx.fillText(
            axisNumber(x),
            4,
            bottom * zoom < 18 ? -5 : 14,
          );
          ctx.restore();
        }
      }
      if (left <= 0 && right >= 0) {
        for (
          let y = Math.ceil(top / labelStep) * labelStep;
          y <= bottom;
          y += labelStep
        ) {
          if (y === 0) continue;
          ctx.save();
          ctx.translate(0, y);
          ctx.scale(1 / zoom, 1 / zoom);
          const label = axisNumber(-y);
          ctx.fillText(
            label,
            right * zoom < 45 ? -ctx.measureText(label).width - 5 : 5,
            -4,
          );
          ctx.restore();
        }
      }
    }
    for (const o of objects) {
      if (o.type !== "point" && !o.hidden && !o.userHidden) drawShape(o);
    }
    for (const o of objects) {
      if (o.type === "distance" && !o.hidden && !o.userHidden) {
        const a = objects.find((p) => p.id === o.a),
          b = objects.find((p) => p.id === o.b);
        if (a && b && !a.invalid && !b.invalid) {
          ctx.save();
          ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
          ctx.scale(1 / zoom, 1 / zoom);
          ctx.font = "12px system-ui, sans-serif";
          ctx.fillStyle = o.color || "#344e55";
          ctx.fillText(
            formatNumber(Math.hypot(b.x - a.x, b.y - a.y) / unitsPerGrid, 2),
            8,
            -8,
          );
          ctx.restore();
        }
      }
    }
    for (const o of objects) {
      if (o.type === "length" && !o.hidden && !o.userHidden) {
        const length = lengthOf(objects.find((p) => p.id === o.shape));
        if (!length) continue;
        ctx.save();
        ctx.translate(length.x, length.y);
        ctx.scale(1 / zoom, 1 / zoom);
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillStyle = o.color || "#344e55";
        ctx.fillText(
          (length.approximate ? "≈" : "") +
            formatNumber(length.value / unitsPerGrid, 2),
          8,
          -8,
        );
        ctx.restore();
      }
    }
    for (const o of objects) {
      if (o.type === "image" && !o.hidden && !o.userHidden) {
        let image = imageCache.get(o.data);
        if (!image) {
          image = new Image();
          image.onload = () => draw();
          image.src = o.data;
          imageCache.set(o.data, image);
        }
        if (image.complete && image.naturalWidth) {
          ctx.drawImage(image, o.x, o.y, o.width, o.height);
        }
      }
    }
    for (const o of objects) {
      if (o.type === "area" && !o.hidden && !o.userHidden) {
        const area = areaOf(objects.find((p) => p.id === o.polygon));
        if (!area) continue;
        ctx.save();
        ctx.translate(area.x, area.y);
        ctx.scale(1 / zoom, 1 / zoom);
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillStyle = o.color || "#344e55";
        ctx.fillText(
          formatNumber(area.value / (unitsPerGrid * unitsPerGrid), 2),
          8,
          -8,
        );
        ctx.restore();
      }
    }
    for (const o of objects) {
      if (
        !o.hidden && !o.userHidden &&
        ["text", "comment", "angle", "number", "expression"].includes(o.type)
      ) {
        ctx.save();
        let x = o.x, y = o.y, text = o.text;
        if (o.type === "number") text = o.name + " = " + formatNumber(o.value);
        if (o.type === "expression") {
          const vars = expressionValues();
          try {
            text = o.name + " = " +
              formatNumber(DynaExpressions.evaluate(o.expression, vars), 3);
          } catch (e) {
            text = o.name + " = undefined";
          }
        }
        if (o.type === "angle") {
          const [a, b, c] = [o.a, o.b, o.c].map((id) =>
            objects.find((p) => p.id === id)
          );
          if (!a || !b || !c || a.invalid || b.invalid || c.invalid) {
            ctx.restore();
            continue;
          }
          x = b.x;
          y = b.y;
          const u = Math.atan2(a.y - b.y, a.x - b.x),
            v = Math.atan2(c.y - b.y, c.x - b.x);
          let delta = (v - u + 2 * Math.PI) % (2 * Math.PI);
          if (delta > Math.PI) delta -= 2 * Math.PI;
          const d = Math.abs(delta);
          ctx.beginPath();
          ctx.arc(b.x, b.y, 24 / zoom, u, u + delta, delta < 0);
          ctx.strokeStyle = o.color || "#d18b55";
          ctx.lineWidth = 1.4 / zoom;
          ctx.stroke();
          text = formatNumber(d * 180 / Math.PI, 1) + "°";
        }
        ctx.translate(x, y);
        ctx.scale(1 / zoom, 1 / zoom);
        ctx.font = "12px system-ui, sans-serif";
        ctx.fillStyle = o.color || "#344e55";
        String(text).split("\n").forEach((line, i) =>
          ctx.fillText(line, 8, -8 + i * 15)
        );
        ctx.restore();
      }
    }
    for (const q of intersectionsPreview) {
      ctx.beginPath();
      ctx.arc(q.x, q.y, 6 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.strokeStyle = "#d18b55";
      ctx.lineWidth = 2 / zoom;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(q.x, q.y, 1.8 / zoom, 0, Math.PI * 2);
      ctx.fillStyle = "#d18b55";
      ctx.fill();
    }
    for (const o of objects) {
      if (o.type === "point" && !o.hidden && !o.userHidden) drawPoint(o);
    }
    const highlightedAnnotation = objects.find((o) => o.id === hover);
    if (
      highlightedAnnotation &&
      [
        "text",
        "comment",
        "number",
        "expression",
        "image",
        "distance",
        "length",
        "angle",
        "area",
      ].includes(
        highlightedAnnotation.type,
      )
    ) {
      const bounds = annotationBounds(highlightedAnnotation);
      if (bounds) {
        ctx.strokeStyle = "#d18b55";
        ctx.lineWidth = 1.5 / zoom;
        ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
      }
    }
    if (tool === "point" && hoverPoint) {
      ctx.beginPath();
      ctx.arc(
        snapPoint(hoverPoint).x,
        snapPoint(hoverPoint).y,
        5 / zoom,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = "#287d7240";
      ctx.fill();
      ctx.strokeStyle = colors.point;
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
    }
    ctx.restore();
    renderList();
  }
  function visibleLine(a, b, ray = false) {
    const left = (-canvas.clientWidth / 2 - pan.x) / zoom,
      right = (canvas.clientWidth / 2 - pan.x) / zoom,
      top = (-canvas.clientHeight / 2 - pan.y) / zoom,
      bottom = (canvas.clientHeight / 2 - pan.y) / zoom,
      dx = b.x - a.x,
      dy = b.y - a.y;
    let lo = ray ? 0 : -Infinity, hi = Infinity;
    if (Math.abs(dx) < 1e-15) { if (a.x < left || a.x > right) return null; }
    else {
      const x1 = (left - a.x) / dx, x2 = (right - a.x) / dx;
      lo = Math.max(lo, Math.min(x1, x2));
      hi = Math.min(hi, Math.max(x1, x2));
    }
    if (Math.abs(dy) < 1e-15) { if (a.y < top || a.y > bottom) return null; }
    else {
      const y1 = (top - a.y) / dy, y2 = (bottom - a.y) / dy;
      lo = Math.max(lo, Math.min(y1, y2));
      hi = Math.min(hi, Math.max(y1, y2));
    }
    return Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi
      ? [{ x: a.x + lo * dx, y: a.y + lo * dy }, {
        x: a.x + hi * dx,
        y: a.y + hi * dy,
      }]
      : null;
  }
  const lineStyles = {
    solid: [],
    dashed: [8, 5],
    dotted: [2, 4],
    dashdot: [8, 4, 2, 4],
  };
  function strokeShape(o, hot) {
    const width = o.lineWidth ?? 1.7;
    ctx.setLineDash(
      (lineStyles[o.lineStyle] || lineStyles.solid).map((v) => v / zoom),
    );
    if (o.id === selected) {
      ctx.strokeStyle = "#e7a36b";
      ctx.lineWidth = (width + 3.8) / zoom;
      ctx.stroke();
    }
    ctx.strokeStyle = hot && o.id !== selected ? "#d18b55" : colorFor(o);
    ctx.lineWidth = (hot && o.id !== selected ? Math.max(3, width) : width) /
      zoom;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function drawLineName(o, a, b) {
    if (!o.lineName || !["line", "ray", "segment", "vector"].includes(o.type)) {
      return;
    }
    let position;
    if (o.mappedDomain || o.inverseDomain) position = parametricPosition(o, .5);
    else {
      const ends = o.type === "line" || o.type === "ray"
        ? visibleLine(a, b, o.type === "ray")
        : [a, b];
      if (!ends) return;
      position = {
        x: (ends[0].x + ends[1].x) / 2,
        y: (ends[0].y + ends[1].y) / 2,
      };
    }
    if (
      !position || !Number.isFinite(position.x) || !Number.isFinite(position.y)
    ) return;
    ctx.save();
    ctx.translate(position.x, position.y);
    ctx.scale(1 / zoom, 1 / zoom);
    ctx.font = `${labelSize}px system-ui, sans-serif`;
    ctx.fillStyle = colorFor(o);
    ctx.fillText(o.lineName, 8, -8);
    ctx.restore();
  }
  function drawShape(o) {
    if (o.mappedDomain) {
      drawParametric(
        o,
        o.id === (typeof hover === "object" ? hover?.id : hover),
      );
      drawLineName(o);
      return;
    }
    if (o.inverseDomain) {
      drawInverseDomain(
        o,
        o.id === (typeof hover === "object" ? hover?.id : hover),
      );
      drawLineName(o);
      return;
    }
    if (o.type === "ellipse" || o.type === "ellipsearc") {
      const a = objects.find((p) => p.id === o.a),
        b = objects.find((p) => p.id === o.b),
        c = objects.find((p) => p.id === o.c);
      if (!a || !b || !c || a.invalid || b.invalid || c.invalid) return;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.transform(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y, 0, 0);
      ctx.beginPath();
      if (o.type === "ellipsearc") {
        const end = objects.find((p) => p.id === o.d),
          ux = b.x - a.x,
          uy = b.y - a.y,
          vx = c.x - a.x,
          vy = c.y - a.y,
          det = ux * vy - uy * vx;
        if (!end || end.invalid || Math.abs(det) < 1e-12) {
          ctx.restore();
          return;
        }
        const x = end.x - a.x,
          y = end.y - a.y,
          angle = Math.atan2((ux * y - uy * x) / det, (x * vy - y * vx) / det);
        ctx.arc(0, 0, 1, 0, angle, !!o.anticlockwise);
      } else ctx.arc(0, 0, 1, 0, 2 * Math.PI);
      ctx.restore();
      strokeShape(o, o.id === (typeof hover === "object" ? hover?.id : hover));
      return;
    }
    if (o.type === "polygon") {
      const pts = o.points.map((id) => objects.find((p) => p.id === id));
      if (pts.some((p) => !p || p.invalid)) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = o.color ? o.color + "18" : "#287d7218";
      ctx.fill();
      strokeShape(o, o.id === (typeof hover === "object" ? hover?.id : hover));
      return;
    }
    let a = objects.find((p) => p.id === o.a),
      b = objects.find((p) => p.id === o.b);
    if (
      !a || !b || a.invalid || b.invalid ||
      ["distance", "angle", "text"].includes(o.type)
    ) return;
    const hot = o.id === (typeof hover === "object" ? hover?.id : hover);
    ctx.beginPath();
    if (o.type === "arc") {
      const c = objects.find((p) => p.id === o.c);
      if (!c || c.invalid) return;
      ctx.arc(
        a.x,
        a.y,
        Math.hypot(a.x - b.x, a.y - b.y),
        Math.atan2(b.y - a.y, b.x - a.x),
        Math.atan2(c.y - a.y, c.x - a.x),
        !!o.anticlockwise,
      );
    } else if (o.type === "circle") {
      ctx.arc(a.x, a.y, Math.hypot(a.x - b.x, a.y - b.y), 0, Math.PI * 2);
    } else if (o.type === "line" || o.type === "ray") {
      const points = visibleLine(a, b, o.type === "ray");
      if (points) {
        ctx.moveTo(points[0].x, points[0].y);
        ctx.lineTo(points[1].x, points[1].y);
      }
    } else if (o.type === "vector") {
      const dx = b.x - a.x,
        dy = b.y - a.y,
        len = Math.hypot(dx, dy),
        head = Math.min(12 / zoom, len / 2);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (len) {
        ctx.moveTo(
          b.x - head * (dx / len + dy / len * .5),
          b.y - head * (dy / len - dx / len * .5),
        );
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(
          b.x - head * (dx / len - dy / len * .5),
          b.y - head * (dy / len + dx / len * .5),
        );
      }
    } else {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    strokeShape(o, hot);
    drawLineName(o, a, b);
  }
  function drawPoint(o) {
    if (o.invalid) return;
    const hot = o.id === hover;
    ctx.beginPath();
    ctx.arc(
      o.x,
      o.y,
      (o.id === selected ? 5 : hot ? 6 : 4) / zoom,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = colorFor(o);
    ctx.fill();
    ctx.strokeStyle = hot || o.id === selected ? "#e7a36b" : "#fff";
    ctx.lineWidth = (hot || o.id === selected ? 2.5 : 1.5) / zoom;
    ctx.stroke();
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.scale(1 / zoom, 1 / zoom);
    ctx.font = `${labelSize}px system-ui, sans-serif`;
    ctx.fillStyle = "#53666c";
    if (o.label) ctx.fillText(o.label, 8, -8);
    ctx.restore();
  }
  let unnamedPointNumbers = new Map();
  function objectName(o) {
    if (o.type === "point" && !o.label) {
      const number = unnamedPointNumbers.get(o.id);
      return t("Unnamed point") + (number ? " " + number : "");
    }
    return o.lineName || o.label;
  }
  let objectSelectorSignature = "";
  function renderList() {
    const visible = objects.filter((o) => !o.hidden);
    unnamedPointNumbers = new Map();
    for (const item of visible) {
      if (item.type === "point" && !item.label) {
        unnamedPointNumbers.set(item.id, unnamedPointNumbers.size + 1);
      }
    }
    const o = visible.find((item) => item.id === selected);
    updatePointForm(o);
    updateValueForm(o);
    updateNameForm(o);
    const canStyle = !!o &&
      [
        "line",
        "ray",
        "segment",
        "vector",
        "circle",
        "arc",
        "ellipse",
        "ellipsearc",
        "polygon",
        "inverseCurve",
        "mappedCurve",
      ].includes(o.type);
    $("#lineStyleControls").hidden = !canStyle;
    $("#lineStyle").value = canStyle ? o.lineStyle || "solid" : "solid";
    if (document.activeElement !== $("#lineWidth")) {
      $("#lineWidth").value = String(canStyle ? o.lineWidth ?? 1.7 : 1.7);
    }
    $("#toggleVisibility").disabled = !o;
    $("#toggleVisibility").textContent = t(
      o?.userHidden ? "Show object" : "Hide object",
    );
    $("#showAllObjects").disabled = !visible.some((item) => item.userHidden);
    const canColor = !!o && o.type !== "image";
    $("#objectColor").disabled = !canColor;
    $("#objectColor").value = canColor ? colorFor(o) : "#000000";
    $("#resetColor").disabled = !canColor || !o.color;
    const select = $("#objectSelect");
    const signature = JSON.stringify([
      language,
      visible.map((
        item,
      ) => [item.id, objectName(item), item.type, !!item.userHidden]),
    ]);
    if (signature !== objectSelectorSignature) {
      select.innerHTML =
        `<option value="">${escapeText(t("Select an object"))}</option>` +
        visible.map((item) =>
          `<option value="${escapeText(item.id)}">${
            escapeText(objectName(item))
          } · ${escapeText(t(item.type))}${
            item.userHidden ? " (" + escapeText(t("Hidden")) + ")" : ""
          }</option>`
        ).join("");
      objectSelectorSignature = signature;
    }
    select.value = o ? String(o.id) : "";
    const box = $("#inspectContent");
    if (!o) {
      box.className = "inspect-empty";
      box.textContent = t("Select an object to see its details.");
      return;
    }
    box.className = "inspect-grid";
    const rows = [];
    const add = (key, value) =>
      rows.push(
        `<span>${escapeText(t(key))}</span><strong>${
          escapeText(value)
        }</strong>`,
      );
    const value = (number) =>
      Number.isFinite(number) ? formatNumber(number, 2) : t("Unavailable");
    const label = (id) => {
      const item = objects.find((candidate) => candidate.id === id);
      return item ? objectName(item) : "—";
    };
    add("Label", objectName(o));
    add("Type", t(o.type));
    if (o.type === "point") {
      add("Constraint", t(o.dependency?.type || "free"));
      add("Valid", t(o.invalid ? "No" : "Yes"));
    } else if (
      ["text", "comment", "number", "expression", "image"].includes(o.type)
    ) {
      add(
        "Position",
        `${value(o.x / unitsPerGrid)}, ${value(displayY(o.y) / unitsPerGrid)}`,
      );
      if (["text", "comment"].includes(o.type)) add("Text", o.text);
      if (o.type === "number") add("Value", formatNumber(o.value));
      if (o.type === "expression") {
        add("Expression", displayExpression(o.expression));
        const result = expressionValues()[o.name];
        add("Value", value(result));
      }
      if (o.type === "image") {
        add("Size", `${formatNumber(o.width)} × ${formatNumber(o.height)}`);
      }
    } else if (o.type === "polygon") {
      add("Vertices", o.points.map(label).join(", "));
    } else if (o.type === "angle") {
      add("Points", [o.a, o.b, o.c].map(label).join(", "));
    } else if (o.type === "length") add("Object", label(o.shape));
    else if (o.type === "area") add("Object", label(o.polygon));
    else if (o.a != null && o.b != null) {
      const ids = [o.a, o.b, o.c, o.d].filter((id) => id != null);
      add("Points", ids.map(label).join(", "));
    }
    if (
      o.type === "distance" || o.type === "length" || o.type === "area" ||
      o.type === "angle"
    ) {
      const result = expressionValues()[o.name || o.label.replace(/\s/g, "")];
      add(
        "Value",
        value(result) +
          (o.type === "angle" && Number.isFinite(result) ? "°" : ""),
      );
    }
    if (o.type === "circle" || o.type === "arc") {
      const a = objects.find((item) => item.id === o.a),
        b = objects.find((item) => item.id === o.b);
      if (a && b && !a.invalid && !b.invalid) {
        add("Radius", value(Math.hypot(b.x - a.x, b.y - a.y) / unitsPerGrid));
      }
    }
    if (
      [
        "segment",
        "vector",
        "circle",
        "arc",
        "ellipse",
        "ellipsearc",
        "inverseCurve",
        "mappedCurve",
      ].includes(o.type)
    ) {
      const length = lengthOf(o);
      if (length) {
        add(
          o.type === "circle" || o.type === "ellipse"
            ? "Circumference"
            : "Length",
          (length.approximate ? "≈" : "") + value(length.value / unitsPerGrid),
        );
      }
    }
    if (["polygon", "circle", "ellipse"].includes(o.type)) {
      const area = areaOf(o);
      if (area) add("Area", value(area.value / (unitsPerGrid * unitsPerGrid)));
    }
    const parents = [...new Set(parentIds(o))].map((id) =>
      objects.find((item) => item.id === id)
    ).filter((item) => item && !item.hidden).map((item) => objectName(item));
    if (parents.length) add("Defined by", parents.join(", "));
    box.innerHTML = rows.join("");
  }
  $("#objectSelect").onchange = (event) => {
    const item = objects.find((o) =>
      !o.hidden && String(o.id) === event.target.value
    );
    selected = item?.id ?? null;
    hover = null;
    draw();
  };
  $("#toggleVisibility").onclick = () => {
    const o = objects.find((item) => item.id === selected && !item.hidden);
    if (!o) return;
    saveHistory();
    const wasHidden = !!o.userHidden;
    if (wasHidden) delete o.userHidden;
    else o.userHidden = true;
    hover = null;
    pending = [];
    intersectionsPreview = [];
    draw();
    setStatus(wasHidden ? "Object shown" : "Object hidden");
  };
  $("#showAllObjects").onclick = () => {
    if (!objects.some((o) => !o.hidden && o.userHidden)) return;
    saveHistory();
    for (const o of objects) if (!o.hidden) delete o.userHidden;
    draw();
    setStatus("All objects shown");
  };
  function toggleProperties(open) {
    $("#propertiesPanel").dataset.open = String(open);
    $("#panelToggle").setAttribute("aria-expanded", String(open));
  }
  $("#panelToggle").onclick = () =>
    toggleProperties($("#propertiesPanel").dataset.open !== "true");
  $("#panelClose").onclick = () => {
    toggleProperties(false);
    $("#panelToggle").focus();
  };
  function snapPoint(p) {
    const step = gridStep();
    return snap
      ? { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step }
      : p;
  }
  function nextPointLabel() {
    const used = new Set(
      objects.filter((o) =>
        o.type === "point" && (!o.hidden || o.retainedForDependencies)
      ).map((o) => o.label.toLowerCase()),
    );
    for (let n = 0;; n++) {
      const label = String.fromCharCode(65 + n % 26) +
        (n >= 26 ? Math.floor(n / 26) : "");
      if (!used.has(label.toLowerCase())) return label;
    }
  }
  function nextLineName() {
    const used = new Set(
      objects.filter((o) => !o.hidden || o.retainedForDependencies).map((o) =>
        o.lineName
      ).filter(Boolean),
    );
    for (let n = 0;; n++) {
      const name = "g" + (n ? n : "");
      if (!used.has(name)) return name;
    }
  }
  function addPoint(p, dependency = null, named = true) {
    objects.push({
      id: newId(),
      type: "point",
      label: named ? nextPointLabel() : "",
      x: p.x,
      y: p.y,
      ...(dependency ? { dependency } : {}),
    });
    draw();
  }
  function pointDependencies(o) {
    const d = o.dependency;
    if (!d) return null;
    return d.points?.map((id) => objects.find((p) => p.id === id)) || null;
  }
  function nearest(p) {
    let best = null, d = 12 / zoom;
    for (const o of objects) {
      if (o.type === "point" && !o.hidden && !o.userHidden && !o.invalid) {
        let q = Math.hypot(o.x - p.x, o.y - p.y);
        if (q < d) {
          best = o;
          d = q;
        }
      }
    }
    return best;
  }
  function annotationBounds(o) {
    if (o.type === "image") {
      return { x: o.x, y: o.y, width: o.width, height: o.height };
    }
    let text = o.text, x = o.x, y = o.y;
    if (o.type === "number") text = o.name + " = " + formatNumber(o.value);
    if (o.type === "expression") {
      try {
        text = o.name + " = " +
          formatNumber(
            DynaExpressions.evaluate(o.expression, expressionValues()),
            3,
          );
      } catch {
        text = o.name + " = undefined";
      }
    }
    if (o.type === "distance") {
      const a = objects.find((p) => p.id === o.a),
        b = objects.find((p) => p.id === o.b);
      if (!a || !b || a.invalid || b.invalid) return null;
      x = (a.x + b.x) / 2;
      y = (a.y + b.y) / 2;
      text = formatNumber(Math.hypot(b.x - a.x, b.y - a.y) / unitsPerGrid, 2);
    } else if (o.type === "length") {
      const length = lengthOf(objects.find((p) => p.id === o.shape));
      if (!length) return null;
      ({ x, y } = length);
      text = (length.approximate ? "≈" : "") +
        formatNumber(length.value / unitsPerGrid, 2);
    } else if (o.type === "area") {
      const area = areaOf(objects.find((p) => p.id === o.polygon));
      if (!area) return null;
      ({ x, y } = area);
      text = formatNumber(area.value / (unitsPerGrid * unitsPerGrid), 2);
    } else if (o.type === "angle") {
      const [a, b, c] = [o.a, o.b, o.c].map((id) =>
        objects.find((p) => p.id === id)
      );
      if (!a || !b || !c || a.invalid || b.invalid || c.invalid) return null;
      x = b.x;
      y = b.y;
      let angle = Math.abs(
        Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x),
      ) % (2 * Math.PI);
      if (angle > Math.PI) angle = 2 * Math.PI - angle;
      text = formatNumber(angle * 180 / Math.PI, 1) + "°";
    }
    const lines = String(text).split("\n");
    ctx.save();
    ctx.font = "12px system-ui, sans-serif";
    const width = Math.max(
      ...lines.map((line) => ctx.measureText(line).width),
      0,
    );
    ctx.restore();
    return {
      x,
      y: y - 20 / zoom,
      width: (width + 16) / zoom,
      height: (lines.length * 15 + 6) / zoom,
    };
  }
  function pickAnnotation(p, type = null) {
    for (const o of [...objects].reverse()) {
      if (
        !o.hidden && !o.userHidden && (!type || o.type === type) &&
        [
          "text",
          "comment",
          "number",
          "expression",
          "image",
          "distance",
          "length",
          "angle",
          "area",
        ].includes(o.type)
      ) {
        const bounds = annotationBounds(o);
        if (!bounds) continue;
        if (
          p.x >= bounds.x && p.x <= bounds.x + bounds.width &&
          p.y >= bounds.y && p.y <= bounds.y + bounds.height
        ) return o;
      }
    }
    return null;
  }
  const constrainable = [
    "line",
    "segment",
    "ray",
    "vector",
    "circle",
    "arc",
    "ellipse",
    "ellipsearc",
    "polygon",
    "inverseCurve",
    "mappedCurve",
  ];
  function shapePoint(shape, t) {
    if (shape.mappedDomain) {
      const src = objects.find((o) => o.id === shape.mappedDomain.source);
      return src
        ? mapCoordinates(shapePoint(src, t), shape.mappedDomain.spec)
        : null;
    }
    if (shape.inverseDomain) {
      const src = objects.find((o) => o.id === shape.inverseDomain.source),
        circle = objects.find((o) => o.id === shape.inverseDomain.circle);
      return src && circle ? invertCoords(shapePoint(src, t), circle) : null;
    }
    if (shape.type === "polygon") {
      const pts = shape.points.map((id) => objects.find((o) => o.id === id));
      if (!pts.length || pts.some((p) => !p || p.invalid)) return null;
      const i = Math.min(pts.length - 1, Math.max(0, Math.floor(t))),
        f = Math.max(0, Math.min(1, t - i)),
        a = pts[i],
        b = pts[(i + 1) % pts.length];
      return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) };
    }
    const a = objects.find((o) => o.id === shape.a),
      b = objects.find((o) => o.id === shape.b),
      c = objects.find((o) => o.id === shape.c);
    if (
      !a || !b || a.invalid || b.invalid ||
      ["arc", "ellipse", "ellipsearc"].includes(shape.type) && (!c || c.invalid)
    ) return null;
    if (shape.type === "circle") {
      return {
        x: a.x + Math.hypot(b.x - a.x, b.y - a.y) * Math.cos(t),
        y: a.y + Math.hypot(b.x - a.x, b.y - a.y) * Math.sin(t),
      };
    }
    if (shape.type === "ellipse" || shape.type === "ellipsearc") {
      let angle = t;
      if (shape.type === "ellipsearc") {
        const end = objects.find((o) => o.id === shape.d),
          ux = b.x - a.x,
          uy = b.y - a.y,
          vx = c.x - a.x,
          vy = c.y - a.y,
          det = ux * vy - uy * vx;
        if (!end || end.invalid || Math.abs(det) < 1e-12) return null;
        const x = end.x - a.x,
          y = end.y - a.y,
          mod = (v) => (v % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI),
          finish = Math.atan2((ux * y - uy * x) / det, (x * vy - y * vx) / det);
        angle = (shape.anticlockwise ? -mod(-finish) : mod(finish)) * t;
      }
      return {
        x: a.x + (b.x - a.x) * Math.cos(angle) + (c.x - a.x) * Math.sin(angle),
        y: a.y + (b.y - a.y) * Math.cos(angle) + (c.y - a.y) * Math.sin(angle),
      };
    }
    if (shape.type === "arc") {
      const mod = (v) => (v % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI),
        start = Math.atan2(b.y - a.y, b.x - a.x),
        end = Math.atan2(c.y - a.y, c.x - a.x),
        sweep = shape.anticlockwise ? -mod(start - end) : mod(end - start),
        angle = start + sweep * t,
        r = Math.hypot(b.x - a.x, b.y - a.y);
      return { x: a.x + r * Math.cos(angle), y: a.y + r * Math.sin(angle) };
    }
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  }
  function shapeParameter(shape, p) {
    if (shape.mappedDomain) {
      const src = objects.find((o) => o.id === shape.mappedDomain.source),
        q = mapCoordinates(p, shape.mappedDomain.spec, true);
      return src && q ? shapeParameter(src, q) : null;
    }
    if (shape.inverseDomain) {
      const src = objects.find((o) => o.id === shape.inverseDomain.source),
        circle = objects.find((o) => o.id === shape.inverseDomain.circle),
        q = invertCoords(p, circle);
      return src && q ? shapeParameter(src, q) : null;
    }
    if (shape.type === "polygon") {
      const pts = shape.points.map((id) => objects.find((o) => o.id === id));
      if (pts.length < 2 || pts.some((q) => !q || q.invalid)) return null;
      let best = null, distance = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i],
          b = pts[(i + 1) % pts.length],
          dx = b.x - a.x,
          dy = b.y - a.y,
          len = dx * dx + dy * dy;
        if (!len) continue;
        const t = Math.max(
            0,
            Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len),
          ),
          d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
        if (d < distance) {
          distance = d;
          best = i + t;
        }
      }
      return best;
    }
    const a = objects.find((o) => o.id === shape.a),
      b = objects.find((o) => o.id === shape.b),
      c = objects.find((o) => o.id === shape.c);
    if (!a || !b) return null;
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    if (len < 1e-12) return null;
    if (shape.type === "circle") return Math.atan2(p.y - a.y, p.x - a.x);
    if (shape.type === "ellipse" || shape.type === "ellipsearc") {
      if (!c) return null;
      const vx = c.x - a.x, vy = c.y - a.y, det = dx * vy - dy * vx;
      if (Math.abs(det) < 1e-12) return null;
      const x = p.x - a.x, y = p.y - a.y;
      const angle = Math.atan2(
        (dx * y - dy * x) / det,
        (x * vy - y * vx) / det,
      );
      if (shape.type === "ellipse") return angle;
      const end = objects.find((o) => o.id === shape.d);
      if (!end) return null;
      const ex = end.x - a.x,
        ey = end.y - a.y,
        finish = Math.atan2(
          (dx * ey - dy * ex) / det,
          (ex * vy - ey * vx) / det,
        ),
        mod = (v) => (v % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI),
        sweep = shape.anticlockwise ? mod(-finish) : mod(finish),
        offset = shape.anticlockwise ? mod(-angle) : mod(angle);
      if (!sweep) return 0;
      if (offset <= sweep) return offset / sweep;
      return offset - sweep < 2 * Math.PI - offset ? 1 : 0;
    }
    if (shape.type === "arc") {
      if (!c) return null;
      const mod = (v) => (v % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI),
        start = Math.atan2(dy, dx),
        end = Math.atan2(c.y - a.y, c.x - a.x),
        angle = Math.atan2(p.y - a.y, p.x - a.x),
        sweep = shape.anticlockwise ? mod(start - end) : mod(end - start),
        offset = shape.anticlockwise ? mod(start - angle) : mod(angle - start);
      if (!sweep) return 0;
      if (offset <= sweep) return offset / sweep;
      return mod(offset - sweep) < mod(2 * Math.PI - offset) ? 1 : 0;
    }
    let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len;
    if (["segment", "vector"].includes(shape.type)) {
      t = Math.max(0, Math.min(1, t));
    }
    if (shape.type === "ray") t = Math.max(0, t);
    return t;
  }
  function shapeContains(o, p) {
    if (o.mappedDomain) {
      const src = objects.find((x) => x.id === o.mappedDomain.source),
        q = mapCoordinates(p, o.mappedDomain.spec, true);
      return !!(src && q && shapeContains(src, q));
    }
    if (o.inverseDomain) {
      const src = objects.find((x) => x.id === o.inverseDomain.source),
        circle = objects.find((x) => x.id === o.inverseDomain.circle),
        q = invertCoords(p, circle);
      return !!(src && q && shapeContains(src, q));
    }
    if (o.type === "circle" || o.type === "line" || o.type === "ellipse") {
      return true;
    }
    if (o.type === "ellipsearc") {
      const a = objects.find((x) => x.id === o.a),
        b = objects.find((x) => x.id === o.b),
        c = objects.find((x) => x.id === o.c),
        d = objects.find((x) => x.id === o.d);
      if (
        !a || !b || !c || !d || a.invalid || b.invalid || c.invalid || d.invalid
      ) return false;
      const ux = b.x - a.x,
        uy = b.y - a.y,
        vx = c.x - a.x,
        vy = c.y - a.y,
        det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-12) return false;
      const angle = (q) =>
          Math.atan2(
            (ux * (q.y - a.y) - uy * (q.x - a.x)) / det,
            ((q.x - a.x) * vy - (q.y - a.y) * vx) / det,
          ),
        mod = (v) => (v % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI),
        at = angle(p),
        end = angle(d);
      return o.anticlockwise
        ? mod(-at) <= mod(-end) + 1e-9
        : mod(at) <= mod(end) + 1e-9;
    }
    if (o.type === "arc") {
      const a = objects.find((x) => x.id === o.a),
        b = objects.find((x) => x.id === o.b),
        c = objects.find((x) => x.id === o.c);
      if (!a || !b || !c || a.invalid || b.invalid || c.invalid) return false;
      const mod = (t) => (t % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI),
        start = Math.atan2(b.y - a.y, b.x - a.x),
        end = mod(Math.atan2(c.y - a.y, c.x - a.x) - start),
        at = mod(Math.atan2(p.y - a.y, p.x - a.x) - start);
      return o.anticlockwise ? mod(-at) <= mod(-end) + 1e-9 : at <= end + 1e-9;
    }
    const a = objects.find((x) => x.id === o.a),
      b = objects.find((x) => x.id === o.b);
    if (!a || !b) return false;
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    if (len < 1e-16) return false;
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len;
    return t >= -1e-9 &&
      (!["segment", "vector"].includes(o.type) || t <= 1 + 1e-9);
  }
  function pickShape(p) {
    for (const o of [...objects].reverse()) {
      if (
        !o.hidden && !o.userHidden &&
        ![
          "point",
          "distance",
          "length",
          "angle",
          "text",
          "comment",
          "area",
          "image",
          "number",
          "expression",
        ].includes(o.type)
      ) {
        if (o.type === "mappedCurve") {
          let prev = null;
          for (let i = 0; i <= 512; i++) {
            const q = parametricPosition(o, i / 512);
            if (q && prev) {
              const dx = q.x - prev.x,
                dy = q.y - prev.y,
                len = dx * dx + dy * dy;
              if (len) {
                const u = Math.max(
                  0,
                  Math.min(
                    1,
                    ((p.x - prev.x) * dx + (p.y - prev.y) * dy) / len,
                  ),
                );
                if (
                  Math.hypot(p.x - prev.x - u * dx, p.y - prev.y - u * dy) <
                    9 / zoom
                ) return o;
              }
            }
            prev = q;
          }
          continue;
        }
        if (o.type === "inverseCurve") {
          const source = objects.find((x) => x.id === o.inverseDomain.source),
            circle = objects.find((x) => x.id === o.inverseDomain.circle);
          if (!source || !circle) continue;
          let prev = null;
          for (let i = 0; i <= 512; i++) {
            const q = parametricPosition(o, i / 512);
            if (q && prev) {
              const dx = q.x - prev.x,
                dy = q.y - prev.y,
                len = dx * dx + dy * dy;
              if (len) {
                const u = Math.max(
                  0,
                  Math.min(
                    1,
                    ((p.x - prev.x) * dx + (p.y - prev.y) * dy) / len,
                  ),
                );
                if (
                  Math.hypot(p.x - prev.x - u * dx, p.y - prev.y - u * dy) <
                    9 / zoom
                ) return o;
              }
            }
            prev = q;
          }
          continue;
        }
        if (o.type === "ellipse" || o.type === "ellipsearc") {
          const a = objects.find((x) => x.id === o.a),
            b = objects.find((x) => x.id === o.b),
            c = objects.find((x) => x.id === o.c);
          if (!a || !b || !c || a.invalid || b.invalid || c.invalid) continue;
          const ux = b.x - a.x,
            uy = b.y - a.y,
            vx = c.x - a.x,
            vy = c.y - a.y,
            det = ux * vy - uy * vx;
          if (Math.abs(det) < 1e-9) continue;
          const x = p.x - a.x,
            y = p.y - a.y,
            t = (x * vy - y * vx) / det,
            u = (ux * y - uy * x) / det;
          if (
            Math.abs(Math.hypot(t, u) - 1) *
                Math.min(Math.hypot(ux, uy), Math.hypot(vx, vy)) < 9 / zoom
          ) {
            if (o.type === "ellipse") return o;
            const end = objects.find((x) => x.id === o.d);
            if (!end) continue;
            const mod = (v) =>
                (v % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI),
              x = end.x - a.x,
              y = end.y - a.y,
              finish = Math.atan2(
                (ux * y - uy * x) / det,
                (x * vy - y * vx) / det,
              ),
              angle = Math.atan2(u, t);
            if (
              o.anticlockwise
                ? mod(-angle) <= mod(-finish) + 1e-9
                : mod(angle) <= mod(finish) + 1e-9
            ) return o;
          }
          continue;
        }
        if (o.type === "polygon") {
          const pts = o.points.map((id) => objects.find((x) => x.id === id));
          if (pts.some((x) => !x || x.invalid)) continue;
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i],
              b = pts[(i + 1) % pts.length],
              dx = b.x - a.x,
              dy = b.y - a.y,
              den = dx * dx + dy * dy;
            if (!den) continue;
            const t = Math.max(
              0,
              Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / den),
            );
            if (Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < 9 / zoom) {
              return o;
            }
          }
          continue;
        }
        const a = objects.find((x) => x.id === o.a),
          b = objects.find((x) => x.id === o.b);
        if (!a || !b || a.invalid || b.invalid || !shapeContains(o, p)) {
          continue;
        }
        let d = ["circle", "arc"].includes(o.type)
          ? Math.abs(
            Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(a.x - b.x, a.y - b.y),
          )
          : Math.abs(
            (b.y - a.y) * p.x - (b.x - a.x) * p.y + b.x * a.y - b.y * a.x,
          ) / Math.hypot(b.x - a.x, b.y - a.y);
        if (d < 9 / zoom) return o;
      }
    }
    return null;
  }
  function lineOverlap(first, second) {
    if (
      first.inverseDomain || second.inverseDomain ||
      !["line", "ray", "segment", "vector"].includes(first.type) ||
      !["line", "ray", "segment", "vector"].includes(second.type)
    ) return null;
    const a = objects.find((o) => o.id === first.a),
      b = objects.find((o) => o.id === first.b),
      c = objects.find((o) => o.id === second.a),
      d = objects.find((o) => o.id === second.b);
    if (
      !a || !b || !c || !d || a.invalid || b.invalid || c.invalid || d.invalid
    ) return null;
    const dx = b.x - a.x,
      dy = b.y - a.y,
      ex = d.x - c.x,
      ey = d.y - c.y,
      len = dx * dx + dy * dy,
      other = ex * ex + ey * ey;
    if (
      len < 1e-20 || other < 1e-20 ||
      Math.abs(dx * ey - dy * ex) > 1e-10 * Math.sqrt(len * other) ||
      Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) >
        1e-10 * Math.sqrt(len) * Math.max(1, Math.hypot(c.x - a.x, c.y - a.y))
    ) return null;
    const start = ((c.x - a.x) * dx + (c.y - a.y) * dy) / len,
      end = ((d.x - a.x) * dx + (d.y - a.y) * dy) / len,
      firstRange = first.type === "line"
        ? [-Infinity, Infinity]
        : first.type === "ray"
        ? [0, Infinity]
        : [0, 1],
      secondRange = second.type === "line"
        ? [-Infinity, Infinity]
        : second.type === "ray"
        ? (end >= start ? [start, Infinity] : [-Infinity, start])
        : [Math.min(start, end), Math.max(start, end)];
    return {
      lo: Math.max(firstRange[0], secondRange[0]),
      hi: Math.min(firstRange[1], secondRange[1]),
      a,
      dx,
      dy,
    };
  }
  function overlapStatus(a, b) {
    const line = lineOverlap(a, b);
    if (line && line.hi - line.lo > 1e-9) return true;
    if (
      a.type === "circle" && b.type === "circle" && !a.inverseDomain &&
      !b.inverseDomain
    ) {
      const A = objects.find((o) => o.id === a.a),
        B = objects.find((o) => o.id === a.b),
        C = objects.find((o) => o.id === b.a),
        D = objects.find((o) => o.id === b.b);
      if (
        !A || !B || !C || !D || A.invalid || B.invalid || C.invalid || D.invalid
      ) return false;
      const r = Math.hypot(B.x - A.x, B.y - A.y),
        s = Math.hypot(D.x - C.x, D.y - C.y),
        scale = Math.max(1, r, s);
      return Math.hypot(A.x - C.x, A.y - C.y) < 1e-10 * scale &&
        Math.abs(r - s) < 1e-10 * scale;
    }
    return false;
  }
  function supportsIntersection(a, b) {
    return DynaRational.canIntersect(
      a,
      b,
      (id) => objects.find((o) => o.id === id),
    );
  }

  function previewIntersections(first, second) {
    if (
      previewCache && previewCache.first === first.id &&
      previewCache.second === second.id
    ) return previewCache.points;
    const points = intersections(first, second);
    previewCache = { first: first.id, second: second.id, points };
    return points;
  }
  function intersections(o1, o2) {
    return rawIntersections(o1, o2).filter((p) =>
      shapeContains(o1, p) && shapeContains(o2, p)
    );
  }
  function describeConic(o) {
    const c = objects.find((p) => p.id === o.a),
      edge = objects.find((p) => p.id === o.b),
      v = objects.find((p) => p.id === o.c);
    if (!c || !edge || c.invalid || edge.invalid) return null;
    if (["circle", "arc"].includes(o.type)) {
      const r = Math.hypot(edge.x - c.x, edge.y - c.y);
      return { center: c, u: { x: r, y: 0 }, v: { x: 0, y: r } };
    }
    if (!v || v.invalid) return null;
    return {
      center: c,
      u: { x: edge.x - c.x, y: edge.y - c.y },
      v: { x: v.x - c.x, y: v.y - c.y },
    };
  }
  function inverseSupportingCurve(shape, circle) {
    const a = objects.find((o) => o.id === shape.a),
      b = objects.find((o) => o.id === shape.b),
      c = objects.find((o) => o.id === circle.a),
      r = objects.find((o) => o.id === circle.b);
    if (
      !a || !b || !c || !r || a.invalid || b.invalid || c.invalid || r.invalid
    ) return null;
    const k = (r.x - c.x) ** 2 + (r.y - c.y) ** 2;
    if (k < 1e-20) return null;
    let center, radius;
    if (["circle", "arc"].includes(shape.type)) {
      const dx = a.x - c.x,
        dy = a.y - c.y,
        rr = (b.x - a.x) ** 2 + (b.y - a.y) ** 2,
        dist = dx * dx + dy * dy,
        d = dist - rr;
      if (Math.abs(d) < 1e-9) {
        if (!dist) return null;
        const p = {
          x: c.x + k * dx / (2 * dist),
          y: c.y + k * dy / (2 * dist),
        };
        return { line: [p, { x: p.x - dy, y: p.y + dx }] };
      }
      center = { x: c.x + k * dx / d, y: c.y + k * dy / d };
      radius = Math.abs(k * Math.sqrt(rr) / d);
    } else {
      const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
      if (!len) return null;
      const t = ((c.x - a.x) * dx + (c.y - a.y) * dy) / len,
        fx = a.x + t * dx - c.x,
        fy = a.y + t * dy - c.y,
        dist = fx * fx + fy * fy;
      if (dist < 1e-12) return { line: [a, b] };
      center = { x: c.x + k * fx / (2 * dist), y: c.y + k * fy / (2 * dist) };
      radius = k / (2 * Math.sqrt(dist));
    }
    return {
      conic: { center, u: { x: radius, y: 0 }, v: { x: 0, y: radius } },
    };
  }
  function rawIntersections(o1, o2) {
    if (o1.type === "mappedCurve" || o2.type === "mappedCurve") {
      if (o1.type === "mappedCurve" && o2.type === "mappedCurve") {
        if (
          JSON.stringify(o1.mappedDomain.spec) !==
            JSON.stringify(o2.mappedDomain.spec)
        ) {
          return DynaRational.intersect(
            o1,
            o2,
            (id) => objects.find((o) => o.id === id),
            mapCoordinates,
          ) || [];
        }
        const a = objects.find((o) => o.id === o1.mappedDomain.source),
          b = objects.find((o) => o.id === o2.mappedDomain.source);
        return a && b
          ? rawIntersections(a, b).map((p) =>
            mapCoordinates(p, o1.mappedDomain.spec)
          ).filter(Boolean)
          : [];
      }
      const mapped = o1.type === "mappedCurve" ? o1 : o2,
        other = o1.type === "mappedCurve" ? o2 : o1;
      if (
        ![
          "line",
          "segment",
          "ray",
          "vector",
          "circle",
          "arc",
          "ellipse",
          "ellipsearc",
        ].includes(other.type)
      ) {
        return DynaRational.intersect(
          o1,
          o2,
          (id) => objects.find((o) => o.id === id),
          mapCoordinates,
        ) || [];
      }
      const spec = mapped.mappedDomain.spec,
        isConic = ["circle", "arc", "ellipse", "ellipsearc"].includes(
          other.type,
        ),
        source = objects.find((o) => o.id === mapped.mappedDomain.source),
        a = objects.find((o) => o.id === other.a),
        b = objects.find((o) => o.id === other.b),
        c = objects.find((o) => o.id === other.c);
      if (!source || !a || !b) return [];
      const third = ["circle", "arc"].includes(other.type)
          ? { x: a.x - (b.y - a.y), y: a.y + (b.x - a.x) }
          : c,
        p = mapCoordinates(a, spec, true),
        q = mapCoordinates(b, spec, true),
        r = isConic && third ? mapCoordinates(third, spec, true) : null;
      if (!p || !q || (isConic && !r)) return [];
      const aid = Symbol("a"),
        bid = Symbol("b"),
        cid = Symbol("c"),
        temp = [{ id: aid, type: "point", x: p.x, y: p.y }, {
          id: bid,
          type: "point",
          x: q.x,
          y: q.y,
        }];
      if (isConic) temp.push({ id: cid, type: "point", x: r.x, y: r.y });
      objects.push(...temp);
      try {
        return rawIntersections(source, {
          type: isConic ? "ellipse" : "line",
          a: aid,
          b: bid,
          c: cid,
        }).map((x) => mapCoordinates(x, spec)).filter(Boolean);
      } finally {
        objects.splice(objects.length - temp.length, temp.length);
      }
    }

    function collapsedInverse(o) {
      if (o.type !== "inverseCurve") return o;
      const parent = objects.find((p) => p.id === o.inverseDomain.source);
      return parent?.type === "inverseCurve" &&
          parent.inverseDomain.circle === o.inverseDomain.circle
        ? objects.find((p) => p.id === parent.inverseDomain.source) || o
        : o;
    }
    const collapsed1 = collapsedInverse(o1), collapsed2 = collapsedInverse(o2);
    if (collapsed1 !== o1 || collapsed2 !== o2) {
      return rawIntersections(collapsed1, collapsed2);
    }
    if (o1.type === "inverseCurve" || o2.type === "inverseCurve") {
      if (o1.type === "inverseCurve" && o2.type === "inverseCurve") {
        if (o1.inverseDomain.circle !== o2.inverseDomain.circle) {
          return DynaRational.intersect(
            o1,
            o2,
            (id) => objects.find((o) => o.id === id),
            mapCoordinates,
          ) || [];
        }
        const a = objects.find((o) => o.id === o1.inverseDomain.source),
          b = objects.find((o) => o.id === o2.inverseDomain.source),
          circle = objects.find((o) => o.id === o1.inverseDomain.circle),
          first = a && describeConic(a),
          second = b && describeConic(b);
        return first && second && circle
          ? DynaGeometry.intersectConics(first, second).map((p) =>
            invertCoords(p, circle)
          ).filter(Boolean)
          : (DynaRational.intersect(
            o1,
            o2,
            (id) => objects.find((o) => o.id === id),
            mapCoordinates,
          ) || []);
      }
      const inverse = o1.type === "inverseCurve" ? o1 : o2,
        other = o1.type === "inverseCurve" ? o2 : o1;
      if (
        ![
          "line",
          "segment",
          "ray",
          "vector",
          "circle",
          "arc",
          "ellipse",
          "ellipsearc",
        ].includes(other.type)
      ) return [];
      const source = objects.find((o) => o.id === inverse.inverseDomain.source),
        circle = objects.find((o) => o.id === inverse.inverseDomain.circle),
        base = source && describeConic(source);
      if (!base || !circle) {
        return DynaRational.intersect(
          o1,
          o2,
          (id) => objects.find((o) => o.id === id),
          mapCoordinates,
        ) || [];
      }
      if (["ellipse", "ellipsearc"].includes(other.type)) {
        const target = describeConic(other),
          center = objects.find((o) => o.id === circle.a),
          edge = objects.find((o) => o.id === circle.b);
        return target && center && edge
          ? DynaGeometry.intersectInvertedConic(base, {
            center,
            radius: Math.hypot(edge.x - center.x, edge.y - center.y),
          }, target)
          : [];
      }
      const mapped = inverseSupportingCurve(other, circle);
      if (!mapped) return [];
      const points = mapped.line
        ? DynaGeometry.intersectConicLine(base, ...mapped.line)
        : DynaGeometry.intersectConics(base, mapped.conic);
      return points.map((p) => invertCoords(p, circle)).filter(Boolean);
    }
    const A = objects.find((o) => o.id === o1.a),
      B = objects.find((o) => o.id === o1.b),
      C = objects.find((o) => o.id === o2.a),
      D = objects.find((o) => o.id === o2.b);
    if (
      !A || !B || !C || !D || A.invalid || B.invalid || C.invalid || D.invalid
    ) return [];
    const ellipse1 = ["ellipse", "ellipsearc"].includes(o1.type),
      ellipse2 = ["ellipse", "ellipsearc"].includes(o2.type);
    if (ellipse1 || ellipse2) {
      if (
        ellipse1 && ellipse2 ||
        ["circle", "arc"].includes((ellipse1 ? o2 : o1).type)
      ) {
        const conic = (o) => {
          const c = objects.find((p) => p.id === o.a),
            edge = objects.find((p) => p.id === o.b),
            v = objects.find((p) => p.id === o.c);
          if (!c || !edge || c.invalid || edge.invalid) return null;
          if (["circle", "arc"].includes(o.type)) {
            const r = Math.hypot(edge.x - c.x, edge.y - c.y);
            return { center: c, u: { x: r, y: 0 }, v: { x: 0, y: r } };
          }
          if (!v || v.invalid) return null;
          return {
            center: c,
            u: { x: edge.x - c.x, y: edge.y - c.y },
            v: { x: v.x - c.x, y: v.y - c.y },
          };
        };
        const first = conic(o1), second = conic(o2);
        return first && second
          ? DynaGeometry.intersectConics(first, second)
          : [];
      }
      const ellipse = ellipse1 ? o1 : o2,
        line = ellipse1 ? o2 : o1,
        center = objects.find((o) => o.id === ellipse.a),
        axis1 = objects.find((o) => o.id === ellipse.b),
        axis2 = objects.find((o) => o.id === ellipse.c),
        p = objects.find((o) => o.id === line.a),
        q = objects.find((o) => o.id === line.b);
      if (
        !center || !axis1 || !axis2 || !p || !q || center.invalid ||
        axis1.invalid || axis2.invalid || p.invalid || q.invalid
      ) return [];
      const ux = axis1.x - center.x,
        uy = axis1.y - center.y,
        vx = axis2.x - center.x,
        vy = axis2.y - center.y,
        det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-12) return [];
      const x = p.x - center.x,
        y = p.y - center.y,
        dx = q.x - p.x,
        dy = q.y - p.y,
        px = (x * vy - y * vx) / det,
        py = (ux * y - uy * x) / det,
        vpx = (dx * vy - dy * vx) / det,
        vpy = (ux * dy - uy * dx) / det,
        aa = vpx * vpx + vpy * vpy,
        bb = 2 * (px * vpx + py * vpy),
        cc = px * px + py * py - 1,
        disc = bb * bb - 4 * aa * cc;
      if (aa < 1e-20 || disc < -1e-9) return [];
      const root = Math.sqrt(Math.max(0, disc)),
        ts = disc < 1e-9
          ? [-bb / (2 * aa)]
          : [(-bb - root) / (2 * aa), (-bb + root) / (2 * aa)];
      return ts.map((t) => ({ x: p.x + t * dx, y: p.y + t * dy }));
    }
    const circ1 = ["circle", "arc"].includes(o1.type),
      circ2 = ["circle", "arc"].includes(o2.type);
    if (!circ1 && !circ2) {
      const den = (B.x - A.x) * (D.y - C.y) - (B.y - A.y) * (D.x - C.x);
      const norm1 = Math.hypot(B.x - A.x, B.y - A.y),
        norm2 = Math.hypot(D.x - C.x, D.y - C.y);
      if (norm1 < 1e-12 || norm2 < 1e-12) return [];
      if (Math.abs(den) < 1e-12 * norm1 * norm2) {
        const overlap = lineOverlap(o1, o2);
        if (
          overlap && Number.isFinite(overlap.lo) &&
          Number.isFinite(overlap.hi) &&
          Math.abs(overlap.hi - overlap.lo) <= 1e-9
        ) {
          return [{
            x: overlap.a.x + overlap.lo * overlap.dx,
            y: overlap.a.y + overlap.lo * overlap.dy,
          }];
        }
        return [];
      }
      const t = ((C.x - A.x) * (D.y - C.y) - (C.y - A.y) * (D.x - C.x)) / den;
      return [{ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) }];
    }
    const circleLine = (center, radius, P, Q) => {
      const dx = Q.x - P.x,
        dy = Q.y - P.y,
        fx = P.x - center.x,
        fy = P.y - center.y,
        aa = dx * dx + dy * dy;
      if (!aa) return [];
      const bb = 2 * (fx * dx + fy * dy),
        cc = fx * fx + fy * fy - radius * radius,
        disc = bb * bb - 4 * aa * cc;
      if (disc < -1e-9) return [];
      const root = Math.sqrt(Math.max(0, disc)),
        ts = disc < 1e-9
          ? [-bb / (2 * aa)]
          : [(-bb - root) / (2 * aa), (-bb + root) / (2 * aa)];
      return ts.map((t) => ({ x: P.x + t * dx, y: P.y + t * dy }));
    };
    if (circ1 !== circ2) {
      const circle = circ1
          ? { c: A, r: Math.hypot(B.x - A.x, B.y - A.y) }
          : { c: C, r: Math.hypot(D.x - C.x, D.y - C.y) },
        P = circ1 ? C : A,
        Q = circ1 ? D : B;
      return circleLine(circle.c, circle.r, P, Q);
    }
    const r0 = Math.hypot(B.x - A.x, B.y - A.y),
      r1 = Math.hypot(D.x - C.x, D.y - C.y),
      dx = C.x - A.x,
      dy = C.y - A.y,
      dist = Math.hypot(dx, dy);
    if (
      dist < 1e-9 || dist > r0 + r1 + 1e-9 || dist < Math.abs(r0 - r1) - 1e-9
    ) return [];
    const along = (r0 * r0 - r1 * r1 + dist * dist) / (2 * dist),
      height = Math.sqrt(Math.max(0, r0 * r0 - along * along)),
      ux = dx / dist,
      uy = dy / dist,
      base = { x: A.x + along * ux, y: A.y + along * uy };
    return height < 1e-9
      ? [base]
      : [{ x: base.x - height * uy, y: base.y + height * ux }, {
        x: base.x + height * uy,
        y: base.y - height * ux,
      }];
  }
  function invertCoords(p, circle) {
    const c = objects.find((o) => o.id === circle?.a),
      edge = objects.find((o) => o.id === circle?.b);
    if (!p || !c || !edge || c.invalid || edge.invalid) return null;
    const dx = p.x - c.x,
      dy = p.y - c.y,
      d = dx * dx + dy * dy,
      k = (edge.x - c.x) ** 2 + (edge.y - c.y) ** 2;
    if (d < 1e-20 || k < 1e-20) return null;
    return { x: c.x + k * dx / d, y: c.y + k * dy / d };
  }
  function drawInverseDomain(o, hot) {
    drawParametric(o, hot);
  }
  function mapCoordinates(p, spec, inverse = false) {
    if (!p || !spec) return null;
    let x = p.x, y = p.y;
    const c = objects.find((o) => o.id === spec.center),
      from = objects.find((o) => o.id === spec.from),
      to = objects.find((o) => o.id === spec.to),
      line = objects.find((o) => o.id === spec.line),
      a = objects.find((o) => o.id === line?.a),
      b = objects.find((o) => o.id === line?.b);
    if (spec.kind === "affine") {
      const m = spec.matrix;
      if (inverse) {
        const det = m[0] * m[3] - m[1] * m[2];
        if (!det) return null;
        const X = x - m[4], Y = y - m[5];
        x = (m[3] * X - m[1] * Y) / det;
        y = (-m[2] * X + m[0] * Y) / det;
      } else {
        const X = m[0] * x + m[1] * y + m[4], Y = m[2] * x + m[3] * y + m[5];
        x = X;
        y = Y;
      }
    } else if (spec.kind === "translate") {
      if (!from || !to || from.invalid || to.invalid) return null;
      const sign = inverse ? -1 : 1;
      x += sign * (to.x - from.x);
      y += sign * (to.y - from.y);
    } else if (spec.kind === "reflect") {
      if (!a || !b || a.invalid || b.invalid) return null;
      const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
      if (!len) return null;
      const t = ((x - a.x) * dx + (y - a.y) * dy) / len;
      x = 2 * (a.x + t * dx) - x;
      y = 2 * (a.y + t * dy) - y;
    } else {
      if (!c || c.invalid) return null;
      const dx = x - c.x, dy = y - c.y;
      if (spec.kind === "reflectpoint") {
        x = c.x - dx;
        y = c.y - dy;
      } else if (spec.kind === "rotate") {
        const angle = (inverse ? -1 : 1) * spec.value * Math.PI / 180;
        x = c.x + dx * Math.cos(angle) - dy * Math.sin(angle);
        y = c.y + dx * Math.sin(angle) + dy * Math.cos(angle);
      } else if (spec.kind === "dilate") {
        if (!spec.value) return null;
        const scale = inverse ? 1 / spec.value : spec.value;
        x = c.x + dx * scale;
        y = c.y + dy * scale;
      } else return null;
    }
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }
  function parametricRoot(shape) {
    const seen = new Set();
    while (shape && (shape.inverseDomain || shape.mappedDomain)) {
      if (seen.has(shape.id)) return null;
      seen.add(shape.id);
      shape = objects.find((o) =>
        o.id === (shape.inverseDomain || shape.mappedDomain).source
      );
    }
    return shape;
  }
  function parametricPosition(shape, u) {
    const root = parametricRoot(shape);
    if (!root) return null;
    const t = root.type === "ray"
      ? (u === 1 ? 1e9 : u / (1 - u))
      : root.type === "ellipse"
      ? 2 * Math.PI * u
      : u;
    return shapePoint(shape, t);
  }
  function drawParametric(shape, hot) {
    ctx.beginPath();
    let previous = null;
    const limit = 4 * Math.hypot(canvas.clientWidth, canvas.clientHeight) /
      zoom;
    for (let i = 0; i <= 512; i++) {
      const q = parametricPosition(shape, i / 512);
      if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)) {
        previous = null;
        continue;
      }
      if (!previous || Math.hypot(q.x - previous.x, q.y - previous.y) > limit) {
        ctx.moveTo(q.x, q.y);
      } else ctx.lineTo(q.x, q.y);
      previous = q;
    }
    strokeShape(shape, hot);
  }
  function invertObject(source, circle) {
    if (
      ["ellipse", "ellipsearc", "inverseCurve", "mappedCurve"].includes(
        source.type,
      )
    ) {
      objects.push({
        id: newId(),
        type: "inverseCurve",
        label: source.label + "⁻¹",
        inverseDomain: { source: source.id, circle: circle.id },
      });
      return true;
    }
    if (source.type === "polygon") {
      for (let i = 0; i < source.points.length; i++) {
        const edge = {
          id: newId(),
          type: "segment",
          hidden: true,
          label: source.label + " edge " + (i + 1),
          owner: source.id,
          a: source.points[i],
          b: source.points[(i + 1) % source.points.length],
        };
        objects.push(edge);
        invertObject(edge, circle);
      }
      return true;
    }
    if (source.type === "point") {
      addPoint({ x: source.x, y: source.y }, {
        type: "inversion",
        source: source.id,
        circle: circle.id,
      });
      return true;
    }
    if (
      !["line", "circle", "segment", "ray", "vector", "arc"].includes(
        source.type,
      )
    ) return false;
    const id = newId(),
      a = {
        id: newId(),
        type: "point",
        hidden: true,
        label: "",
        x: 0,
        y: 0,
        dependency: {
          type: "inverseShape",
          source: source.id,
          circle: circle.id,
          result: id,
          endpoint: false,
        },
      },
      b = {
        id: newId(),
        type: "point",
        hidden: true,
        label: "",
        x: 0,
        y: 0,
        dependency: {
          type: "inverseShape",
          source: source.id,
          circle: circle.id,
          result: id,
          endpoint: true,
        },
      };
    objects.push(a, b, {
      id,
      type: "circle",
      label: source.label + "⁻¹",
      a: a.id,
      b: b.id,
      ...((source.inverseDomain ||
          ["segment", "ray", "vector", "arc"].includes(source.type))
        ? { inverseDomain: { source: source.id, circle: circle.id } }
        : {}),
    });
    return true;
  }
  function transformPoint(source, spec, hidden) {
    const point = {
      id: newId(),
      type: "point",
      label: hidden ? "" : nextPointLabel(),
      hidden,
      x: source.x,
      y: source.y,
      dependency: { type: "transform", source: source.id, ...spec },
    };
    objects.push(point);
    return point;
  }
  function transformObject(source, spec) {
    if (
      source.inverseDomain || source.type === "inverseCurve" ||
      source.type === "mappedCurve"
    ) {
      objects.push({
        id: newId(),
        type: "mappedCurve",
        label: source.label + "′",
        mappedDomain: { source: source.id, spec },
      });
      return;
    }
    if (source.type === "point") {
      transformPoint(source, spec, false);
      return;
    }
    let ids = source.type === "polygon"
      ? source.points
      : source.type === "ellipsearc"
      ? [source.a, source.b, source.c, source.d]
      : ["ellipse", "arc"].includes(source.type)
      ? [source.a, source.b, source.c]
      : [source.a, source.b];
    if (["circle", "arc"].includes(source.type) && spec.kind === "affine") {
      const quarter = {
        id: newId(),
        type: "point",
        hidden: true,
        label: "",
        x: 0,
        y: 0,
        dependency: { type: "quarter", a: source.a, b: source.b },
      };
      objects.push(quarter);
      updateDerivedPoints();
      ids = source.type === "arc"
        ? [source.a, source.b, quarter.id, source.c]
        : [source.a, source.b, quarter.id];
    }
    const refs = ids.map((id) => objects.find((o) => o.id === id));
    if (refs.some((p) => !p || p.type !== "point")) return;
    const mapped = refs.map((p) => transformPoint(p, spec, true));
    const copy = {
      id: newId(),
      type: source.type === "circle" && spec.kind === "affine"
        ? "ellipse"
        : source.type === "arc" && spec.kind === "affine"
        ? "ellipsearc"
        : source.type,
      label: source.label + "′",
      sourceObject: source.id,
    };
    if (source.type === "polygon") copy.points = mapped.map((p) => p.id);
    else [copy.a, copy.b, copy.c, copy.d] = mapped.map((p) => p.id);
    if (["arc", "ellipsearc"].includes(source.type)) {
      copy.anticlockwise = source.type === "arc" && spec.kind === "reflect"
        ? !source.anticlockwise
        : !!source.anticlockwise;
    }
    objects.push(copy);
  }
  function parentIds(object) {
    const dep = object.dependency || {}, ids = [];
    for (
      const key of [
        "a",
        "b",
        "c",
        "d",
        "polygon",
        "shape",
        "owner",
        "sourceObject",
      ]
    ) {
      if (object[key] != null) ids.push(object[key]);
    }
    if (object.inverseDomain) {
      ids.push(object.inverseDomain.source, object.inverseDomain.circle);
    }
    if (object.mappedDomain) {
      ids.push(object.mappedDomain.source);
      for (const key of ["center", "from", "to", "line"]) {
        if (object.mappedDomain.spec[key] != null) {
          ids.push(object.mappedDomain.spec[key]);
        }
      }
    }
    if (Array.isArray(object.points)) ids.push(...object.points);
    for (
      const key of [
        "point",
        "center",
        "line",
        "object",
        "source",
        "from",
        "to",
        "a",
        "b",
        "circle",
        "curve",
      ]
    ) if (dep[key] != null) ids.push(dep[key]);
    for (const key of ["points", "objects", "circles"]) {
      if (Array.isArray(dep[key])) ids.push(...dep[key]);
    }
    return ids;
  }
  function expressionVariableNames(object) {
    if (
      object.type === "point" &&
      (!object.hidden || object.retainedForDependencies) &&
      /^[A-Za-z_][A-Za-z_0-9]*$/.test(object.label)
    ) {
      return [object.label + "_x", object.label + "_y"];
    }
    if (["number", "expression"].includes(object.type)) return [object.name];
    if (["distance", "length", "angle", "area"].includes(object.type)) {
      return [object.name || object.label.replace(/\s/g, "")];
    }
    return [];
  }
  function deletionParents(object) {
    const ids = parentIds(object);
    // Older saved drawings predate explicit ownership for inverted polygons.
    if (object.hidden && object.type === "segment" && object.owner == null) {
      for (const polygon of objects.filter((o) => o.type === "polygon")) {
        const i = polygon.points.findIndex((id, index) =>
          id === object.a &&
          polygon.points[(index + 1) % polygon.points.length] === object.b &&
          object.label === polygon.label + " edge " + (index + 1)
        );
        if (i >= 0) ids.push(polygon.id);
      }
    }
    // Older transformed figures contain the source point references and label,
    // but did not store the source figure itself.
    if (
      !object.sourceObject && object.type !== "point" &&
      object.label.endsWith("′")
    ) {
      const sourceLabel = object.label.slice(0, -1);
      const mappedIds = object.type === "polygon"
        ? object.points
        : [object.a, object.b];
      if (mappedIds?.length >= 2) {
        const mapped = mappedIds.map((id) => objects.find((o) => o.id === id));
        for (const candidate of objects) {
          if (candidate.label !== sourceLabel) continue;
          const originalIds = candidate.type === "polygon"
            ? candidate.points
            : [candidate.a, candidate.b];
          if (
            originalIds?.length >= 2 && mapped.length >= originalIds.length &&
            originalIds.every((id, i) =>
              mapped[i]?.dependency?.type === "transform" &&
              mapped[i].dependency.source === id
            )
          ) ids.push(candidate.id);
        }
      }
    }
    if (object.type === "expression") {
      const previous = objects.slice(0, objects.indexOf(object));
      const tokens = object.expression.match(
        /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|\*\*|[^\s]/gi,
      ) || [];
      for (let i = 0; i < tokens.length; i++) {
        if (!/^[A-Za-z_]/.test(tokens[i]) || tokens[i + 1] === "(") continue;
        const name = tokens[i].toLowerCase();
        const source = [...previous].reverse().find((item) =>
          expressionVariableNames(item).some((value) =>
            value.toLowerCase() === name
          )
        );
        if (source) ids.push(source.id);
      }
    }
    return ids;
  }
  let deletionTarget = null;
  function deleteObject(target, mode = null) {
    if (!target) {
      setStatus("Select an object to delete");
      return;
    }
    const removed = new Set([target.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const object of objects) {
        if (
          !removed.has(object.id) &&
          deletionParents(object).some((id) => removed.has(id))
        ) {
          removed.add(object.id);
          changed = true;
        }
      }
    }
    const dependentCount =
      objects.filter((o) =>
        o.id !== target.id && removed.has(o.id) && !o.hidden
      ).length;
    if (dependentCount && !mode) {
      deletionTarget = target.id;
      $("#deleteDialogDescription").textContent = language === "de"
        ? `${
          objectName(target)
        } hat ${dependentCount} abhängige Objekte. Wie möchten Sie fortfahren?`
        : `${objectName(target)} has ${dependentCount} dependent object${
          dependentCount === 1 ? "" : "s"
        }. How would you like to proceed?`;
      $("#deleteDialog").showModal();
      return;
    }
    saveHistory();
    if (dependentCount && mode === "only") {
      target.hidden = true;
      target.retainedForDependencies = true;
      selected = null;
      pending = [];
      hover = null;
      intersectionsPreview = [];
      draw();
      setStatus("Object removed; dependent constructions remain");
      return;
    }
    objects = objects.filter((o) => !removed.has(o.id));
    // Remove internal construction helpers once nothing refers to them.
    do {
      changed = false;
      const referenced = new Set(objects.flatMap(deletionParents));
      const unused = objects.filter((o) => o.hidden && !referenced.has(o.id));
      if (unused.length) {
        const unusedIds = new Set(unused.map((o) => o.id));
        for (const id of unusedIds) removed.add(id);
        objects = objects.filter((o) => !unusedIds.has(o.id));
        changed = true;
      }
    } while (changed);
    if (
      lastTransform &&
      ["center", "from", "to", "line", "circle"].some((key) =>
        lastTransform[key] != null && removed.has(lastTransform[key])
      )
    ) lastTransform = null;
    selected = null;
    pending = [];
    hover = null;
    intersectionsPreview = [];
    draw();
    setStatus(
      `Deleted ${objectName(target)}${
        dependentCount
          ? ` and ${dependentCount} dependent object${
            dependentCount === 1 ? "" : "s"
          }`
          : ""
      }`,
    );
  }
  $("#deleteCancel").onclick = () => $("#deleteDialog").close();
  for (
    const [selector, mode] of [["#deleteOnly", "only"], ["#deleteAll", "all"]]
  ) {
    $(selector).onclick = () => {
      const target = objects.find((o) => o.id === deletionTarget && !o.hidden);
      $("#deleteDialog").close();
      deletionTarget = null;
      if (target) deleteObject(target, mode);
    };
  }
  function dependsOn(object, id, seen = new Set()) {
    if (!object || seen.has(object.id)) return false;
    if (object.id === id) return true;
    seen.add(object.id);
    return parentIds(object).some((parent) =>
      dependsOn(objects.find((o) => o.id === parent), id, seen)
    );
  }
  function dependencyOrder() {
    const result = [], done = new Set(), visiting = new Set();
    function visit(o) {
      if (done.has(o.id)) return;
      if (visiting.has(o.id)) {
        o.invalid = true;
        return;
      }
      visiting.add(o.id);
      for (const id of parentIds(o)) {
        const parent = objects.find((p) => p.id === id);
        if (parent) visit(parent);
      }
      visiting.delete(o.id);
      done.add(o.id);
      result.push(o);
    }
    for (const o of objects) visit(o);
    return result;
  }
  function updateDerivedPoints() {
    for (const point of dependencyOrder()) {
      if (!point.dependency) continue;
      const dep = point.dependency;
      if (dep.type === "radical") {
        const first = objects.find((o) => o.id === dep.circles[0]),
          second = objects.find((o) => o.id === dep.circles[1]),
          a = objects.find((o) => o.id === first?.a),
          b = objects.find((o) => o.id === first?.b),
          c = objects.find((o) => o.id === second?.a),
          d = objects.find((o) => o.id === second?.b);
        if (
          !a || !b || !c || !d || a.invalid || b.invalid || c.invalid ||
          d.invalid
        ) {
          point.invalid = true;
          continue;
        }
        const dx = c.x - a.x,
          dy = c.y - a.y,
          len = dx * dx + dy * dy,
          r = (b.x - a.x) ** 2 + (b.y - a.y) ** 2,
          s = (d.x - c.x) ** 2 + (d.y - c.y) ** 2;
        if (len < 1e-20) {
          point.invalid = true;
          continue;
        }
        const t = (len + r - s) / (2 * len);
        point.x = a.x + t * dx -
          (dep.direction ? 100 * dy / Math.sqrt(len) : 0);
        point.y = a.y + t * dy +
          (dep.direction ? 100 * dx / Math.sqrt(len) : 0);
        point.invalid = false;
        continue;
      }
      if (dep.type === "curveTangent") {
        const p = objects.find((o) => o.id === dep.point),
          curve = objects.find((o) => o.id === dep.curve);
        if (!p || !curve || p.invalid) {
          point.invalid = true;
          continue;
        }
        const t = shapeParameter(curve, p),
          on = t === null ? null : shapePoint(curve, t);
        if (
          !on ||
          Math.hypot(p.x - on.x, p.y - on.y) >
            1e-5 * Math.max(1, Math.hypot(p.x, p.y))
        ) {
          point.invalid = true;
          continue;
        }
        const before = shapePoint(curve, t - 1e-5),
          after = shapePoint(curve, t + 1e-5);
        if (!before || !after) {
          point.invalid = true;
          continue;
        }
        let dx = after.x - before.x, dy = after.y - before.y;
        const len = Math.hypot(dx, dy);
        if (len < 1e-12) {
          point.invalid = true;
          continue;
        }
        dx /= len;
        dy /= len;
        point.x = p.x + 50 * (dep.normal ? -dy : dx);
        point.y = p.y + 50 * (dep.normal ? dx : dy);
        point.invalid = false;
        continue;
      }
      if (dep.type === "foot") {
        const p = objects.find((o) => o.id === dep.point),
          line = objects.find((o) => o.id === dep.line),
          a = objects.find((o) => o.id === line?.a),
          b = objects.find((o) => o.id === line?.b);
        if (!p || !a || !b || p.invalid || a.invalid || b.invalid) {
          point.invalid = true;
          continue;
        }
        const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
        if (!len) {
          point.invalid = true;
          continue;
        }
        const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len;
        point.x = a.x + t * dx;
        point.y = a.y + t * dy;
        point.invalid = false;
        continue;
      }
      if (dep.type === "inversion") {
        const source = objects.find((o) => o.id === dep.source),
          circle = objects.find((o) => o.id === dep.circle),
          c = objects.find((o) => o.id === circle?.a),
          r = objects.find((o) => o.id === circle?.b);
        if (!source || !c || !r || source.invalid || c.invalid || r.invalid) {
          point.invalid = true;
          continue;
        }
        const dx = source.x - c.x,
          dy = source.y - c.y,
          d = dx * dx + dy * dy,
          k = (r.x - c.x) ** 2 + (r.y - c.y) ** 2;
        if (!d || !k) {
          point.invalid = true;
          continue;
        }
        point.x = c.x + k * dx / d;
        point.y = c.y + k * dy / d;
        point.invalid = false;
        continue;
      }
      if (dep.type === "inverseShape") {
        const source = objects.find((o) => o.id === dep.source),
          circle = objects.find((o) => o.id === dep.circle),
          result = objects.find((o) => o.id === dep.result),
          a = objects.find((o) => o.id === source?.a),
          b = objects.find((o) => o.id === source?.b),
          c = objects.find((o) => o.id === circle?.a),
          r = objects.find((o) => o.id === circle?.b);
        if (
          !a || !b || !c || !r || !result || a.invalid || b.invalid ||
          c.invalid || r.invalid
        ) {
          point.invalid = true;
          continue;
        }
        const k = (r.x - c.x) ** 2 + (r.y - c.y) ** 2;
        if (k < 1e-12) {
          point.invalid = true;
          continue;
        }
        let cx, cy, ex, ey, type;
        if (["circle", "arc"].includes(source.type)) {
          const dx = a.x - c.x,
            dy = a.y - c.y,
            rr = (b.x - a.x) ** 2 + (b.y - a.y) ** 2,
            d = dx * dx + dy * dy - rr;
          if (Math.abs(d) < 1e-9) {
            if (dx * dx + dy * dy < 1e-12) {
              point.invalid = true;
              continue;
            }
            type = "line";
            cx = c.x + k * dx / (2 * (dx * dx + dy * dy));
            cy = c.y + k * dy / (2 * (dx * dx + dy * dy));
            ex = cx - dy;
            ey = cy + dx;
          } else {
            type = "circle";
            cx = c.x + k * dx / d;
            cy = c.y + k * dy / d;
            ex = cx + Math.abs(k * Math.sqrt(rr) / d);
            ey = cy;
          }
        } else if (["line", "segment", "ray", "vector"].includes(source.type)) {
          const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
          if (!len) {
            point.invalid = true;
            continue;
          }
          const t = ((c.x - a.x) * dx + (c.y - a.y) * dy) / len,
            fx = a.x + t * dx - c.x,
            fy = a.y + t * dy - c.y,
            d = fx * fx + fy * fy;
          if (d < 1e-12) {
            type = "line";
            cx = a.x;
            cy = a.y;
            ex = b.x;
            ey = b.y;
          } else {
            type = "circle";
            cx = c.x + k * fx / (2 * d);
            cy = c.y + k * fy / (2 * d);
            ex = cx + k / (2 * Math.sqrt(d));
            ey = cy;
          }
        } else {
          point.invalid = true;
          continue;
        }
        result.type = type;
        point.x = dep.endpoint ? ex : cx;
        point.y = dep.endpoint ? ey : cy;
        point.invalid = false;
        continue;
      }
      if (dep.type === "quarter") {
        const a = objects.find((o) => o.id === dep.a),
          b = objects.find((o) => o.id === dep.b);
        if (!a || !b || a.invalid || b.invalid) {
          point.invalid = true;
          continue;
        }
        point.x = a.x - (b.y - a.y);
        point.y = a.y + (b.x - a.x);
        point.invalid = false;
        continue;
      }
      if (dep.type === "circleline") {
        const p = objects.find((o) => o.id === dep.point),
          circle = objects.find((o) => o.id === dep.circle),
          center = objects.find((o) => o.id === circle?.a),
          edge = objects.find((o) => o.id === circle?.b);
        if (
          !p || !center || !edge || p.invalid || center.invalid || edge.invalid
        ) {
          point.invalid = true;
          continue;
        }
        let dx = p.x - center.x, dy = p.y - center.y;
        if (["ellipse", "ellipsearc"].includes(circle.type)) {
          const other = objects.find((o) => o.id === circle.c);
          if (!other || other.invalid) {
            point.invalid = true;
            continue;
          }
          const ux = edge.x - center.x,
            uy = edge.y - center.y,
            vx = other.x - center.x,
            vy = other.y - center.y,
            det = ux * vy - uy * vx;
          if (Math.abs(det) < 1e-12) {
            point.invalid = true;
            continue;
          }
          const t = (dx * vy - dy * vx) / det, u = (ux * dy - uy * dx) / det;
          if (Math.abs(Math.hypot(t, u) - 1) > 1e-6) {
            point.invalid = true;
            continue;
          }
          dx = (vy * t - uy * u) / det;
          dy = (ux * u - vx * t) / det;
        } else {
          const dist = Math.hypot(dx, dy),
            r = Math.hypot(edge.x - center.x, edge.y - center.y);
          if (!dist || Math.abs(dist - r) > 1e-6 * Math.max(1, r)) {
            point.invalid = true;
            continue;
          }
        }
        point.x = p.x + (dep.normal ? dx : -dy);
        point.y = p.y + (dep.normal ? dy : dx);
        point.invalid = false;
        continue;
      }
      if (dep.type === "polar") {
        const p = objects.find((o) => o.id === dep.point),
          conic = objects.find((o) => o.id === dep.circle),
          c = objects.find((o) => o.id === conic?.a),
          a = objects.find((o) => o.id === conic?.b),
          b = objects.find((o) => o.id === conic?.c);
        if (
          !p || !c || !a || p.invalid || c.invalid || a.invalid ||
          conic.type === "ellipse" && (!b || b.invalid)
        ) {
          point.invalid = true;
          continue;
        }
        const ux = a.x - c.x,
          uy = a.y - c.y,
          vx = conic.type === "ellipse" ? b.x - c.x : -uy,
          vy = conic.type === "ellipse" ? b.y - c.y : ux,
          det = ux * vy - uy * vx,
          px = p.x - c.x,
          py = p.y - c.y;
        if (Math.abs(det) < 1e-12) {
          point.invalid = true;
          continue;
        }
        const alpha = (px * vy - py * vx) / det,
          beta = (ux * py - uy * px) / det,
          nx = (vy * alpha - uy * beta) / det,
          ny = (ux * beta - vx * alpha) / det,
          len = nx * nx + ny * ny;
        if (len < 1e-24) {
          point.invalid = true;
          continue;
        }
        point.x = c.x + nx / len -
          (dep.direction ? 100 * ny / Math.sqrt(len) : 0);
        point.y = c.y + ny / len +
          (dep.direction ? 100 * nx / Math.sqrt(len) : 0);
        point.invalid = false;
        continue;
      }
      if (dep.type === "pole") {
        const line = objects.find((o) => o.id === dep.line),
          conic = objects.find((o) => o.id === dep.circle),
          a = objects.find((o) => o.id === line?.a),
          b = objects.find((o) => o.id === line?.b),
          c = objects.find((o) => o.id === conic?.a),
          u = objects.find((o) => o.id === conic?.b),
          v = objects.find((o) => o.id === conic?.c);
        if (
          !a || !b || !c || !u || a.invalid || b.invalid || c.invalid ||
          u.invalid || conic.type === "ellipse" && (!v || v.invalid)
        ) {
          point.invalid = true;
          continue;
        }
        const dx = b.x - a.x,
          dy = b.y - a.y,
          nx = -dy,
          ny = dx,
          ux = u.x - c.x,
          uy = u.y - c.y,
          vx = conic.type === "ellipse" ? v.x - c.x : -uy,
          vy = conic.type === "ellipse" ? v.y - c.y : ux,
          h = nx * (a.x - c.x) + ny * (a.y - c.y),
          det = ux * vy - uy * vx;
        if (
          Math.hypot(dx, dy) < 1e-12 || Math.abs(det) < 1e-12 ||
          Math.abs(h) < 1e-12
        ) {
          point.invalid = true;
          continue;
        }
        const alpha = ux * nx + uy * ny, beta = vx * nx + vy * ny;
        point.x = c.x + (ux * alpha + vx * beta) / h;
        point.y = c.y + (uy * alpha + vy * beta) / h;
        point.invalid = false;
        continue;
      }
      if (dep.type === "offset") {
        const a = objects.find((o) => o.id === dep.center);
        if (!a || a.invalid) {
          point.invalid = true;
          continue;
        }
        point.x = a.x + dep.radius;
        point.y = a.y;
        point.invalid = false;
        continue;
      }
      if (dep.type === "regular") {
        const a = objects.find((o) => o.id === dep.a),
          b = objects.find((o) => o.id === dep.b);
        if (!a || !b || a.invalid || b.invalid) {
          point.invalid = true;
          continue;
        }
        let x = a.x, y = a.y, dx = b.x - a.x, dy = b.y - a.y;
        for (let i = 0; i < dep.index; i++) {
          x += dx;
          y += dy;
          const angle = 2 * Math.PI / dep.count,
            tx = dx * Math.cos(angle) - dy * Math.sin(angle);
          dy = dx * Math.sin(angle) + dy * Math.cos(angle);
          dx = tx;
        }
        point.x = x;
        point.y = y;
        point.invalid = false;
        continue;
      }
      if (dep.type === "anglebisector") {
        const [a, b, c] = dep.points.map((id) =>
          objects.find((o) => o.id === id)
        );
        if (!a || !b || !c || a.invalid || b.invalid || c.invalid) {
          point.invalid = true;
          continue;
        }
        const u = Math.hypot(a.x - b.x, a.y - b.y),
          v = Math.hypot(c.x - b.x, c.y - b.y);
        if (!u || !v) {
          point.invalid = true;
          continue;
        }
        let x = (a.x - b.x) / u + (c.x - b.x) / v,
          y = (a.y - b.y) / u + (c.y - b.y) / v;
        if (Math.hypot(x, y) < 1e-9) {
          x = -(a.y - b.y) / u;
          y = (a.x - b.x) / u;
        }
        point.x = b.x + x * 50;
        point.y = b.y + y * 50;
        point.invalid = false;
        continue;
      }
      if (dep.type === "transform") {
        const src = objects.find((o) => o.id === dep.source),
          c = objects.find((o) => o.id === dep.center),
          from = objects.find((o) => o.id === dep.from),
          to = objects.find((o) => o.id === dep.to),
          line = objects.find((o) => o.id === dep.line),
          a = objects.find((o) => o.id === line?.a),
          b = objects.find((o) => o.id === line?.b);
        if (!src || src.invalid) {
          point.invalid = true;
          continue;
        }
        let x = src.x, y = src.y;
        if (dep.kind === "affine") {
          const m = dep.matrix,
            tx = m[0] * x + m[1] * y + m[4],
            ty = m[2] * x + m[3] * y + m[5];
          x = tx;
          y = ty;
        } else if (dep.kind === "translate") {
          if (!from || !to || from.invalid || to.invalid) {
            point.invalid = true;
            continue;
          }
          x += to.x - from.x;
          y += to.y - from.y;
        } else if (dep.kind === "reflect") {
          if (!a || !b || a.invalid || b.invalid) {
            point.invalid = true;
            continue;
          }
          const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
          if (!len) {
            point.invalid = true;
            continue;
          }
          const t = ((x - a.x) * dx + (y - a.y) * dy) / len;
          x = 2 * (a.x + t * dx) - x;
          y = 2 * (a.y + t * dy) - y;
        } else {
          if (!c || c.invalid) {
            point.invalid = true;
            continue;
          }
          const dx = x - c.x, dy = y - c.y;
          if (dep.kind === "reflectpoint") {
            x = c.x - dx;
            y = c.y - dy;
          } else if (dep.kind === "rotate") {
            const angle = dep.value * Math.PI / 180;
            x = c.x + dx * Math.cos(angle) - dy * Math.sin(angle);
            y = c.y + dx * Math.sin(angle) + dy * Math.cos(angle);
          } else {
            x = c.x + dx * dep.value;
            y = c.y + dy * dep.value;
          }
        }
        point.x = x;
        point.y = y;
        point.invalid = false;
        continue;
      }
      if (dep.type === "circumcenter") {
        const [a, b, c] = dep.points.map((id) =>
          objects.find((o) => o.id === id)
        );
        if (!a || !b || !c || a.invalid || b.invalid || c.invalid) {
          point.invalid = true;
          continue;
        }
        const d = 2 *
          (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
        if (Math.abs(d) < 1e-9) {
          point.invalid = true;
          continue;
        }
        const u = a.x * a.x + a.y * a.y,
          v = b.x * b.x + b.y * b.y,
          w = c.x * c.x + c.y * c.y;
        point.x = (u * (b.y - c.y) + v * (c.y - a.y) + w * (a.y - b.y)) / d;
        point.y = (u * (c.x - b.x) + v * (a.x - c.x) + w * (b.x - a.x)) / d;
        point.invalid = false;
        continue;
      }
      if (dep.type === "bisector") {
        const [a, b] = dep.points.map((id) => objects.find((o) => o.id === id));
        if (
          !a || !b || a.invalid || b.invalid ||
          Math.hypot(a.x - b.x, a.y - b.y) < 1e-9
        ) {
          point.invalid = true;
          continue;
        }
        point.x = (a.x + b.x) / 2 - (dep.direction ? (b.y - a.y) : 0);
        point.y = (a.y + b.y) / 2 + (dep.direction ? (b.x - a.x) : 0);
        point.invalid = false;
        continue;
      }
      if (dep.type === "fixedlength") {
        const [a, b] = dep.points.map((id) => objects.find((o) => o.id === id));
        if (!a || !b || a.invalid || b.invalid) {
          point.invalid = true;
          continue;
        }
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
        if (len < 1e-9) {
          point.invalid = true;
          continue;
        }
        point.x = a.x + dep.length * dx / len;
        point.y = a.y + dep.length * dy / len;
        point.invalid = false;
        continue;
      }
      if (dep.type === "rotate" || dep.type === "dilate") {
        const source = objects.find((o) => o.id === dep.point),
          center = objects.find((o) => o.id === dep.center);
        if (!source || !center || source.invalid || center.invalid) {
          point.invalid = true;
          continue;
        }
        const dx = source.x - center.x, dy = source.y - center.y;
        if (dep.type === "rotate") {
          const a = dep.value * Math.PI / 180;
          point.x = center.x + dx * Math.cos(a) - dy * Math.sin(a);
          point.y = center.y + dx * Math.sin(a) + dy * Math.cos(a);
        } else {
          point.x = center.x + dx * dep.value;
          point.y = center.y + dy * dep.value;
        }
        point.invalid = false;
        continue;
      }
      if (dep.type === "reflect") {
        const source = objects.find((o) => o.id === dep.point),
          line = objects.find((o) => o.id === dep.line),
          a = objects.find((o) => o.id === line?.a),
          b = objects.find((o) => o.id === line?.b);
        if (!source || !a || !b || source.invalid || a.invalid || b.invalid) {
          point.invalid = true;
          continue;
        }
        const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
        if (!len) {
          point.invalid = true;
          continue;
        }
        const t = ((source.x - a.x) * dx + (source.y - a.y) * dy) / len;
        point.x = 2 * (a.x + t * dx) - source.x;
        point.y = 2 * (a.y + t * dy) - source.y;
        point.invalid = false;
        continue;
      }
      if (dep.type === "onshape") {
        const shape = objects.find((o) => o.id === dep.object),
          q = shape && shapePoint(shape, dep.t);
        if (!q) {
          point.invalid = true;
          continue;
        }
        point.x = q.x;
        point.y = q.y;
        point.invalid = false;
        continue;
      }
      if (dep.type === "direction") {
        const base = objects.find((o) => o.id === dep.point),
          line = objects.find((o) => o.id === dep.line),
          a = objects.find((o) => o.id === line?.a),
          b = objects.find((o) => o.id === line?.b);
        if (base && a && b) {
          const dx = b.x - a.x, dy = b.y - a.y;
          point.x = base.x + (dep.perpendicular ? -dy : dx);
          point.y = base.y + (dep.perpendicular ? dx : dy);
          point.invalid = !!(base.invalid || a.invalid || b.invalid);
        } else point.invalid = true;
        continue;
      }
      if (dep.type === "midpoint") {
        const [a, b] = pointDependencies(point) || [];
        if (a && b && !a.invalid && !b.invalid) {
          point.x = (a.x + b.x) / 2;
          point.y = (a.y + b.y) / 2;
          point.invalid = false;
        } else point.invalid = true;
        continue;
      }
      const [first, second] = dep.objects.map((id) =>
        objects.find((o) => o.id === id)
      );
      if (!first || !second) {
        point.invalid = true;
        continue;
      }
      const raw = rawIntersections(first, second);
      let index = dep.rawBranch ?? dep.branch;
      if (raw.length > 1) {
        let best = Number.isInteger(index) && raw[index] ? index : 0,
          bestDistance = Math.hypot(
            raw[best].x - point.x,
            raw[best].y - point.y,
          );
        for (let i = 0; i < raw.length; i++) {
          const distance = Math.hypot(raw[i].x - point.x, raw[i].y - point.y);
          if (distance + 1e-8 < bestDistance) {
            best = i;
            bestDistance = distance;
          }
        }
        index = best;
        dep.rawBranch = best;
      }
      const q = raw[index] || (raw.length === 1 ? raw[0] : null);
      if (q && shapeContains(first, q) && shapeContains(second, q)) {
        point.x = q.x;
        point.y = q.y;
        point.invalid = false;
      } else point.invalid = true;
    }
  }
  function construct(p) {
    const previousIds = new Set(objects.map((o) => o.id));
    constructAt(p);
    const created = objects.findLast((o) =>
      !o.hidden && !previousIds.has(o.id)
    );
    if (created) {
      selected = created.id;
      hover = null;
      draw();
    }
  }
  function constructAt(p) {
    if (["text", "comment", "number", "expression", "image"].includes(tool)) {
      const existing = pickAnnotation(p, tool);
      if (existing) {
        selected = existing.id;
        draw();
        editObject(existing);
        return;
      }
    }
    if (tool === "delete") {
      deleteObject(nearest(p) || pickAnnotation(p) || pickShape(p));
      return;
    }
    if (tool === "radical") {
      const circle = pickShape(p);
      if (!circle || circle.type !== "circle" || circle.inverseDomain) {
        setStatus("Choose a circle");
        return;
      }
      if (!pending.length) {
        pending = [circle];
        setStatus("Choose the second circle");
        return;
      }
      const first = pending[0];
      if (first.id === circle.id) {
        setStatus("Choose two different circles");
        return;
      }
      const a = objects.find((o) => o.id === first.a),
        c = objects.find((o) => o.id === circle.a);
      if (Math.hypot(c.x - a.x, c.y - a.y) < 1e-10) {
        setStatus("Concentric circles have no unique radical axis");
        return;
      }
      saveHistory();
      const circles = [first.id, circle.id],
        p1 = {
          id: newId(),
          type: "point",
          hidden: true,
          label: "",
          x: 0,
          y: 0,
          dependency: { type: "radical", circles, direction: false },
        },
        p2 = {
          id: newId(),
          type: "point",
          hidden: true,
          label: "",
          x: 0,
          y: 0,
          dependency: { type: "radical", circles, direction: true },
        };
      objects.push(p1, p2, {
        id: newId(),
        type: "line",
        label: "Radical axis",
        a: p1.id,
        b: p2.id,
      });
      pending = [];
      draw();
      setStatus("Radical axis created");
      return;
    }
    if (tool === "coordinates") {
      const x = prompt("X coordinate", formatNumber(p.x / unitsPerGrid, 2));
      if (x === null) return;
      const y = prompt(
        "Y coordinate",
        formatNumber(displayY(p.y) / unitsPerGrid, 2),
      );
      if (y === null) return;
      if (
        !x.trim() || !y.trim() || !Number.isFinite(parseNumber(x)) ||
        !Number.isFinite(parseNumber(y))
      ) {
        setStatus("Enter valid coordinates");
        return;
      }
      saveHistory();
      addPoint({
        x: parseNumber(x) * unitsPerGrid,
        y: -parseNumber(y) * unitsPerGrid,
      });
      setStatus("Point created");
      return;
    }
    if (tool === "length") {
      const shape = pickShape(p);
      if (!shape || !lengthOf(shape)) {
        setStatus("Choose a finite curve whose length can be measured");
        return;
      }
      saveHistory();
      objects.push({
        id: newId(),
        type: "length",
        label: "Length " +
          (objects.filter((o) => o.type === "length").length + 1),
        shape: shape.id,
      });
      draw();
      setStatus("Length measured");
      return;
    }
    if (tool === "foot") {
      if (!pending.length) {
        const source = nearest(p);
        if (!source) {
          setStatus("Choose a point");
          return;
        }
        pending = [source];
        setStatus("Choose a line");
        return;
      }
      const line = pickShape(p), source = pending[0];
      if (!line || !["line", "segment", "ray"].includes(line.type)) {
        setStatus("Choose a line");
        return;
      }
      saveHistory();
      const q = {
        id: newId(),
        type: "point",
        label: nextPointLabel(),
        x: 0,
        y: 0,
        dependency: { type: "foot", point: source.id, line: line.id },
      };
      objects.push(q, {
        id: newId(),
        type: "segment",
        label: "Perpendicular segment",
        a: source.id,
        b: q.id,
      });
      pending = [];
      draw();
      setStatus("Perpendicular segment created");
      return;
    }
    if (tool === "invert") {
      if (!pending.length) {
        const source = nearest(p) || pickShape(p);
        if (
          !source ||
          ![
            "point",
            "line",
            "circle",
            "segment",
            "ray",
            "vector",
            "polygon",
            "arc",
            "ellipse",
            "ellipsearc",
            "inverseCurve",
            "mappedCurve",
          ].includes(source.type)
        ) {
          setStatus("Choose a point, line, or circle to invert");
          return;
        }
        pending = [source];
        setStatus("Choose the inversion circle");
        return;
      }
      const circle = pickShape(p), source = pending[0];
      if (!circle || circle.type !== "circle") {
        setStatus("Choose an inversion circle");
        return;
      }
      saveHistory();
      invertObject(source, circle);
      lastTransform = { kind: "inversion", circle: circle.id };
      pending = [];
      draw();
      setStatus("Inverted object created");
      return;
    }
    if (tool === "affine" || tool === "repeatmap") {
      const source = nearest(p) || pickShape(p);
      if (
        !source ||
        ![
          "point",
          "line",
          "segment",
          "ray",
          "vector",
          "circle",
          "ellipse",
          "ellipsearc",
          "polygon",
          "arc",
          "inverseCurve",
          "mappedCurve",
        ].includes(source.type)
      ) {
        setStatus("Choose a point or shape");
        return;
      }
      let spec = lastTransform;
      if (tool === "affine") {
        const raw = prompt(
          "Matrix a,b,c,d,tx,ty: x′=a*x+b*y+tx; y′=c*x+d*y+ty",
          decimalSeparator() === "," ? "1;0;0;1;0;0" : "1,0,0,1,0,0",
        );
        if (raw === null) return;
        const matrix = parseMatrix(raw);
        if (!matrix) {
          setStatus("Enter six numbers and an invertible matrix");
          return;
        }
        spec = { kind: "affine", matrix };
      }
      if (!spec) {
        setStatus("No previous transformation");
        return;
      }
      if (
        spec.kind === "inversion" &&
        (![
          "point",
          "line",
          "circle",
          "segment",
          "ray",
          "vector",
          "polygon",
          "arc",
          "ellipse",
          "ellipsearc",
          "inverseCurve",
          "mappedCurve",
        ].includes(source.type) || !objects.find((o) => o.id === spec.circle))
      ) {
        setStatus("Choose a point, line or circle for inversion");
        return;
      }
      saveHistory();
      if (spec.kind === "inversion") {
        invertObject(
          source,
          objects.find((o) => o.id === spec.circle),
        );
      } else transformObject(source, spec);
      lastTransform = spec;
      draw();
      setStatus("Transformed object created");
      return;
    }
    if (tool === "image") {
      imagePosition = p;
      $("#imageFile").click();
      return;
    }
    if (tool === "number" || tool === "expression") {
      const name = prompt(
        "Name (letters, numbers and underscores)",
        "n" +
          (objects.filter((o) => o.type === "number" || o.type === "expression")
            .length + 1),
      );
      if (name === null) return;
      if (
        !/^[A-Za-z_][A-Za-z_0-9]*$/.test(name) ||
        Object.keys(expressionValues()).some((key) =>
          key.toLowerCase() === name.toLowerCase()
        )
      ) {
        setStatus("Choose a unique name");
        return;
      }
      const raw = prompt(
        tool === "number"
          ? "Numeric value"
          : "Expression (for example 2*n1 + sin(pi/2))",
        tool === "number" ? "1" : "1",
      );
      if (raw === null) return;
      if (
        tool === "number" && (!raw.trim() || !Number.isFinite(parseNumber(raw)))
      ) {
        setStatus("Enter a valid number");
        return;
      }
      if (tool === "expression") {
        const vars = expressionValues();
        try {
          DynaExpressions.evaluate(parseExpression(raw), vars);
        } catch (e) {
          setStatus(e.message);
          return;
        }
      }
      saveHistory();
      objects.push({
        id: newId(),
        type: tool,
        label: name,
        name,
        x: p.x,
        y: p.y,
        ...(tool === "number"
          ? { value: parseNumber(raw) }
          : { expression: parseExpression(raw) }),
      });
      draw();
      setStatus("Value created");
      return;
    }
    if (["tangent", "normal", "polar", "pole", "chord"].includes(tool)) {
      if (!pending.length) {
        const item = ["pole", "chord"].includes(tool)
          ? pickShape(p)
          : nearest(p);
        if (
          !item ||
          (tool === "pole" &&
            !["line", "ray", "segment"].includes(item.type)) ||
          (tool === "chord" && item.type !== "circle")
        ) {
          setStatus(
            tool === "chord"
              ? "Choose a circle"
              : tool === "pole"
              ? "Choose a line"
              : "Choose a point",
          );
          return;
        }
        pending = [item];
        setStatus(tool === "chord" ? "Choose a line" : "Choose a circle");
        return;
      }
      const first = pending[0], second = pickShape(p);
      if (
        !second ||
        (tool === "chord"
          ? !["line", "ray", "segment"].includes(second.type)
          : ["tangent", "normal"].includes(tool)
          ? ![
            "circle",
            "arc",
            "ellipse",
            "ellipsearc",
            "inverseCurve",
            "mappedCurve",
          ].includes(second.type)
          : !["circle", "ellipse"].includes(second.type))
      ) {
        setStatus(tool === "chord" ? "Choose a line" : "Choose a circle");
        return;
      }
      if (["tangent", "normal"].includes(tool)) {
        const t = shapeParameter(second, first),
          q = t === null ? null : shapePoint(second, t);
        if (
          !q ||
          Math.hypot(first.x - q.x, first.y - q.y) >
            1e-6 * Math.max(1, Math.hypot(first.x, first.y))
        ) {
          setStatus("The point must lie on the curve");
          return;
        }
      }
      if (tool === "chord" && intersections(first, second).length < 2) {
        setStatus("The line must cross the circle twice");
        return;
      }
      saveHistory();
      if (tool === "pole") {
        addPoint({ x: 0, y: 0 }, {
          type: "pole",
          line: first.id,
          circle: second.id,
        });
      } else if (tool === "chord") {
        const values = intersections(first, second);
        const a = {
            id: newId(),
            type: "point",
            hidden: true,
            label: "",
            ...values[0],
            dependency: {
              type: "intersection",
              objects: [first.id, second.id],
              branch: 0,
              rawBranch: rawIntersections(first, second).findIndex((q) =>
                Math.hypot(q.x - values[0].x, q.y - values[0].y) < 1e-7
              ),
            },
          },
          b = {
            id: newId(),
            type: "point",
            hidden: true,
            label: "",
            ...values[1],
            dependency: {
              type: "intersection",
              objects: [first.id, second.id],
              branch: 1,
              rawBranch: rawIntersections(first, second).findIndex((q) =>
                Math.hypot(q.x - values[1].x, q.y - values[1].y) < 1e-7
              ),
            },
          };
        objects.push(a, b, {
          id: newId(),
          type: "segment",
          label: "Chord",
          a: a.id,
          b: b.id,
        });
      } else if (tool === "polar") {
        const a = {
            id: newId(),
            type: "point",
            hidden: true,
            label: "",
            x: 0,
            y: 0,
            dependency: {
              type: "polar",
              point: first.id,
              circle: second.id,
              direction: false,
            },
          },
          b = {
            id: newId(),
            type: "point",
            hidden: true,
            label: "",
            x: 0,
            y: 0,
            dependency: {
              type: "polar",
              point: first.id,
              circle: second.id,
              direction: true,
            },
          };
        objects.push(a, b, {
          id: newId(),
          type: "line",
          label: "Polar",
          a: a.id,
          b: b.id,
        });
      } else {
        const q = {
          id: newId(),
          type: "point",
          hidden: true,
          label: "",
          x: 0,
          y: 0,
          dependency: ["inverseCurve", "mappedCurve"].includes(second.type)
            ? {
              type: "curveTangent",
              point: first.id,
              curve: second.id,
              normal: tool === "normal",
            }
            : {
              type: "circleline",
              point: first.id,
              circle: second.id,
              normal: tool === "normal",
            },
        };
        objects.push(q, {
          id: newId(),
          type: "line",
          label: tool === "normal" ? "Normal" : "Tangent",
          a: first.id,
          b: q.id,
        });
      }
      pending = [];
      draw();
      setStatus("Construction created");
      return;
    }
    if (tool === "arc") {
      let point = nearest(p) || (snap && nearest(snapPoint(p)));
      if (!point) {
        saveHistory();
        addPoint(snapPoint(p));
        point = objects[objects.length - 1];
      }
      if (pending.some((o) => o.id === point.id)) {
        setStatus("Choose a different point");
        return;
      }
      pending.push(point);
      if (pending.length < 3) {
        setStatus(
          pending.length === 1
            ? "Choose the arc start"
            : "Choose the arc end direction",
        );
        return;
      }
      saveHistory();
      objects.push({
        id: newId(),
        type: "arc",
        label: "Arc",
        a: pending[0].id,
        b: pending[1].id,
        c: pending[2].id,
      });
      pending = [];
      draw();
      setStatus("Arc created");
      return;
    }
    if (["regular", "circlefixed", "anglebisector"].includes(tool)) {
      let point = nearest(p) || (snap && nearest(snapPoint(p)));
      if (!point) {
        saveHistory();
        addPoint(snapPoint(p));
        point = objects[objects.length - 1];
      }
      if (pending.some((o) => o.id === point.id)) {
        setStatus("Choose a different point");
        return;
      }
      pending.push(point);
      const count = tool === "circlefixed" ? 1 : tool === "regular" ? 2 : 3;
      if (pending.length < count) {
        setStatus("Choose another point");
        return;
      }
      const pts = pending.slice();
      pending = [];
      if (tool === "circlefixed") {
        const raw = prompt("Circle radius (grid units)", formatNumber(2.5));
        if (raw === null) return;
        const radius = parseNumber(raw) * unitsPerGrid;
        if (!raw.trim() || !Number.isFinite(radius) || radius <= 0) {
          setStatus("Radius must be positive");
          return;
        }
        saveHistory();
        const r = {
          id: newId(),
          type: "point",
          hidden: true,
          label: "",
          x: 0,
          y: 0,
          dependency: { type: "offset", center: pts[0].id, radius },
        };
        objects.push(r, {
          id: newId(),
          type: "circle",
          label: "Circle",
          a: pts[0].id,
          b: r.id,
        });
      } else if (tool === "regular") {
        const raw = prompt("Number of sides", "5");
        if (raw === null) return;
        const count = parseNumber(raw);
        if (!Number.isInteger(count) || count < 3 || count > 100) {
          setStatus("Enter an integer from 3 to 100");
          return;
        }
        saveHistory();
        const ids = pts.map((o) => o.id);
        for (let i = 2; i < count; i++) {
          const q = {
            id: newId(),
            type: "point",
            hidden: false,
            label: "",
            x: 0,
            y: 0,
            dependency: {
              type: "regular",
              a: pts[0].id,
              b: pts[1].id,
              count,
              index: i,
            },
          };
          q.label = nextPointLabel();
          objects.push(q);
          ids.push(q.id);
        }
        objects.push({
          id: newId(),
          type: "polygon",
          label: "Regular polygon",
          points: ids,
        });
      } else {
        saveHistory();
        const q = {
          id: newId(),
          type: "point",
          hidden: true,
          label: "",
          x: 0,
          y: 0,
          dependency: { type: "anglebisector", points: pts.map((o) => o.id) },
        };
        objects.push(q, {
          id: newId(),
          type: "line",
          label: "Angle bisector",
          a: pts[1].id,
          b: q.id,
        });
      }
      draw();
      setStatus("Construction created");
      return;
    }
    if (tool === "bind") {
      if (!pending.length) {
        const point = nearest(p);
        if (!point || point.dependency) {
          setStatus("Select a free point");
          return;
        }
        pending = [point];
        setStatus("Choose its parent object");
        return;
      }
      const point = pending[0], shape = pickShape(p);
      if (
        !shape || !constrainable.includes(shape.type) ||
        dependsOn(shape, point.id)
      ) {
        setStatus("Choose an object that does not depend on this point");
        return;
      }
      const t = shapeParameter(shape, point);
      if (t === null) {
        setStatus("Cannot bind to a degenerate object");
        return;
      }
      saveHistory();
      point.dependency = { type: "onshape", object: shape.id, t };
      pending = [];
      draw();
      setStatus("Point bound to object");
      return;
    }
    if (["triangle", "circle3", "bisector", "fixedsegment"].includes(tool)) {
      let pt = nearest(p) || (snap && nearest(snapPoint(p)));
      if (!pt) {
        saveHistory();
        addPoint(snapPoint(p));
        pt = objects[objects.length - 1];
      }
      if (pending.some((o) => o.id === pt.id)) {
        setStatus("Choose a different point");
        return;
      }
      pending.push(pt);
      const count = ["triangle", "circle3"].includes(tool) ? 3 : 2;
      if (pending.length < count) {
        setStatus("Choose another point");
        return;
      }
      const pts = pending.slice();
      pending = [];
      if (tool === "triangle") {
        saveHistory();
        objects.push({
          id: newId(),
          type: "polygon",
          label: "Triangle " +
            (objects.filter((o) => o.type === "polygon").length + 1),
          points: pts.map((o) => o.id),
        });
      } else if (tool === "circle3") {
        const [a, b, c] = pts,
          det = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (Math.abs(det) < 1e-9) {
          setStatus("Three non-collinear points are required");
          draw();
          return;
        }
        saveHistory();
        const center = {
          id: newId(),
          type: "point",
          hidden: true,
          label: "",
          x: 0,
          y: 0,
          dependency: { type: "circumcenter", points: pts.map((o) => o.id) },
        };
        objects.push(center, {
          id: newId(),
          type: "circle",
          label: "Circle " +
            (objects.filter((o) => o.type === "circle").length + 1),
          a: center.id,
          b: a.id,
        });
      } else if (tool === "bisector") {
        saveHistory();
        const ids = pts.map((o) => o.id),
          a = {
            id: newId(),
            type: "point",
            hidden: true,
            label: "",
            x: 0,
            y: 0,
            dependency: { type: "bisector", points: ids, direction: false },
          },
          b = {
            id: newId(),
            type: "point",
            hidden: true,
            label: "",
            x: 0,
            y: 0,
            dependency: { type: "bisector", points: ids, direction: true },
          };
        objects.push(a, b, {
          id: newId(),
          type: "line",
          label: "Bisector " +
            (objects.filter((o) => o.type === "line").length + 1),
          a: a.id,
          b: b.id,
        });
      } else {
        const raw = prompt("Segment length (grid units)", formatNumber(2.5));
        if (raw === null) {
          draw();
          return;
        }
        const length = parseNumber(raw) * unitsPerGrid;
        if (!raw.trim() || !Number.isFinite(length) || length <= 0) {
          setStatus("Length must be positive");
          draw();
          return;
        }
        saveHistory();
        const end = {
          id: newId(),
          type: "point",
          hidden: false,
          label: "",
          x: 0,
          y: 0,
          dependency: {
            type: "fixedlength",
            points: pts.map((o) => o.id),
            length,
          },
        };
        end.label = nextPointLabel();
        objects.push(end, {
          id: newId(),
          type: "segment",
          label: "Fixed segment",
          a: pts[0].id,
          b: end.id,
        });
      }
      draw();
      setStatus("Construction created");
      return;
    }
    if (
      ["rotate", "dilate", "reflect", "reflectpoint", "translate"].includes(
        tool,
      )
    ) {
      if (!pending.length) {
        const source = nearest(p) || pickShape(p);
        if (
          !source ||
          ![
            "point",
            "line",
            "segment",
            "ray",
            "vector",
            "circle",
            "ellipse",
            "ellipsearc",
            "polygon",
            "arc",
            "inverseCurve",
            "mappedCurve",
          ].includes(source.type)
        ) {
          setStatus("Choose a point or shape");
          return;
        }
        pending = [source];
        setStatus(
          tool === "reflect"
            ? "Choose the reflection axis"
            : tool === "translate"
            ? "Choose the first translation point"
            : "Choose the center",
        );
        return;
      }
      const source = pending[0];
      if (tool === "reflect") {
        const axis = pickShape(p);
        if (!axis || !["line", "segment", "ray"].includes(axis.type)) {
          setStatus("Choose a line as the reflection axis");
          return;
        }
        saveHistory();
        lastTransform = { kind: "reflect", line: axis.id };
        transformObject(source, lastTransform);
      } else {
        const center = nearest(p);
        if (!center) {
          setStatus("Choose a point");
          return;
        }
        if (tool === "translate" && pending.length === 1) {
          pending.push(center);
          setStatus("Choose the second translation point");
          return;
        }
        let value;
        if (tool === "rotate" || tool === "dilate") {
          const raw = prompt(
            tool === "rotate"
              ? "Rotation angle in degrees (clockwise)"
              : "Scale factor",
            tool === "rotate" ? "90" : "2",
          );
          if (raw === null) {
            pending = [];
            return;
          }
          value = parseNumber(raw);
          if (
            !raw.trim() || !Number.isFinite(value) ||
            tool === "dilate" && value === 0
          ) {
            setStatus("Enter a valid nonzero scale or angle");
            pending = [];
            return;
          }
        }
        saveHistory();
        lastTransform = tool === "translate"
          ? { kind: tool, from: pending[1].id, to: center.id }
          : { kind: tool, center: center.id, value };
        transformObject(source, lastTransform);
      }
      pending = [];
      draw();
      setStatus("Transformed object created");
      return;
    }
    if (tool === "polygon") {
      let pt = nearest(p) || (snap && nearest(snapPoint(p)));
      if (pt && pending.length >= 3 && pt.id === pending[0].id) {
        saveHistory();
        objects.push({
          id: newId(),
          type: "polygon",
          label: "Polygon " +
            (objects.filter((o) => o.type === "polygon").length + 1),
          points: pending.map((o) => o.id),
        });
        pending = [];
        setStatus("Polygon created");
        draw();
        return;
      }
      if (pt && pending.some((o) => o.id === pt.id)) {
        setStatus("Choose a different vertex or close the polygon");
        return;
      }
      if (!pt) {
        saveHistory();
        addPoint(snapPoint(p));
        pt = objects[objects.length - 1];
      }
      pending.push(pt);
      setStatus(
        pending.length >= 3
          ? "Click the first point to close the polygon"
          : "Choose another vertex",
      );
      return;
    }
    if (tool === "area") {
      const poly = pickShape(p);
      if (
        !poly || poly.inverseDomain ||
        !["polygon", "circle", "ellipse"].includes(poly.type)
      ) {
        setStatus("Select a polygon, circle, or ellipse");
        return;
      }
      saveHistory();
      objects.push({
        id: newId(),
        type: "area",
        label: "Area " + (objects.filter((o) => o.type === "area").length + 1),
        polygon: poly.id,
      });
      draw();
      setStatus("Area measured");
      return;
    }
    if (tool === "text" || tool === "comment") {
      const text = prompt(
        tool === "comment" ? "Comment text" : "Annotation text",
      );
      if (text) {
        saveHistory();
        objects.push({
          id: newId(),
          type: tool,
          label: tool === "comment" ? "Comment" : "Text",
          text,
          x: p.x,
          y: p.y,
        });
        draw();
      }
      return;
    }
    if (tool === "angle") {
      let pt = nearest(p);
      if (!pt) {
        setStatus("Select an existing point");
        return;
      }
      if (pending.some((o) => o.id === pt.id)) {
        setStatus("Choose three distinct points");
        return;
      }
      pending.push(pt);
      if (pending.length === 3) {
        saveHistory();
        objects.push({
          id: newId(),
          type: "angle",
          label: "Angle " +
            (objects.filter((o) => o.type === "angle").length + 1),
          a: pending[0].id,
          b: pending[1].id,
          c: pending[2].id,
        });
        pending = [];
        setStatus("Angle measured");
        draw();
      } else {setStatus(
          pending.length === 1 ? "Choose the vertex" : "Choose the third point",
        );}
      return;
    }
    if (tool === "onshape") {
      const shape = pickShape(p);
      if (!shape || !constrainable.includes(shape.type)) {
        setStatus("Choose a line, curve or circle");
        return;
      }
      const t = shapeParameter(shape, p);
      if (t === null) {
        setStatus("Cannot use a degenerate object");
        return;
      }
      saveHistory();
      addPoint(p, { type: "onshape", object: shape.id, t });
      setStatus("Constrained point created");
      return;
    }
    if (tool === "parallel" || tool === "perpendicular") {
      if (!pending.length) {
        const point = nearest(p);
        if (!point) {
          setStatus("Select a point first");
          return;
        }
        pending = [point];
        setStatus("Select a line, ray, or segment");
        return;
      }
      const line = pickShape(p), base = pending[0];
      if (!line || !["line", "segment", "ray"].includes(line.type)) {
        setStatus("Select a line, ray, or segment");
        return;
      }
      saveHistory();
      const a = objects.find((o) => o.id === line.a),
        b = objects.find((o) => o.id === line.b),
        dx = b.x - a.x,
        dy = b.y - a.y,
        id = newId();
      objects.push({
        id,
        type: "point",
        hidden: true,
        label: "",
        x: base.x + (tool === "perpendicular" ? -dy : dx),
        y: base.y + (tool === "perpendicular" ? dx : dy),
        dependency: {
          type: "direction",
          point: base.id,
          line: line.id,
          perpendicular: tool === "perpendicular",
        },
      });
      objects.push({
        id: newId(),
        type: "line",
        label: "L" + (objects.filter((o) => o.type === "line").length + 1),
        a: base.id,
        b: id,
      });
      pending = [];
      setStatus("Line created");
      draw();
      return;
    }
    if (tool === "point") {
      saveHistory();
      addPoint(snapPoint(p));
      return;
    }
    if (tool === "intersection") {
      const hit = pickShape(p);
      if (
        !hit ||
        ![
          "line",
          "segment",
          "ray",
          "circle",
          "arc",
          "ellipse",
          "ellipsearc",
          "inverseCurve",
          "mappedCurve",
        ].includes(hit.type)
      ) {
        pending = [];
        setStatus("Click on a line or circle");
        return;
      }
      if (!pending.length) {
        pending = [hit];
        setStatus("Now click the other line or circle");
        return;
      }
      const first = pending[0];
      pending = [];
      if (first.id === hit.id) {
        setStatus("Choose two different objects");
        return;
      }
      if (!supportsIntersection(first, hit)) {
        setStatus(
          "Intersection of these transformed curves is not supported yet",
        );
        return;
      }
      const pts = intersections(first, hit);
      if (!pts.length) {
        setStatus(
          overlapStatus(first, hit)
            ? "These objects overlap; there is no unique intersection"
            : DynaRational.isApproximate(
                first,
                hit,
                (id) => objects.find((o) => o.id === id),
              )
            ? "No intersections found by the approximate search"
            : "These objects do not intersect",
        );
        return;
      }
      let branch = 0;
      for (let i = 1; i < pts.length; i++) {
        if (
          Math.hypot(pts[i].x - p.x, pts[i].y - p.y) <
            Math.hypot(pts[branch].x - p.x, pts[branch].y - p.y)
        ) branch = i;
      }
      const raw = rawIntersections(first, hit),
        rawBranch = raw.findIndex((q) =>
          Math.hypot(q.x - pts[branch].x, q.y - pts[branch].y) < 1e-7
        );
      saveHistory();
      addPoint(pts[branch], {
        type: "intersection",
        objects: [first.id, hit.id],
        branch,
        rawBranch: Math.max(0, rawBranch),
      });
      setStatus(
        (pts.length > 1
          ? "Dynamic intersection created (nearest crossing)"
          : "Dynamic intersection created") +
          (DynaRational.isApproximate(
              first,
              hit,
              (id) => objects.find((o) => o.id === id),
            )
            ? " · approximate search"
            : ""),
      );
      return;
    }
    let pt = nearest(p) || (snap && nearest(snapPoint(p)));
    if (!pt) {
      saveHistory();
      addPoint(snapPoint(p), null, tool !== "line");
      pt = objects[objects.length - 1];
    }
    pending.push(pt);
    const needed = 2;
    if (pending.length === needed) {
      if (pending[0].id !== pending[1].id) {
        if (tool === "distance") {
          saveHistory();
          objects.push({
            id: newId(),
            type: "distance",
            label: "Distance " +
              (objects.filter((o) => o.type === "distance").length + 1),
            a: pending[0].id,
            b: pending[1].id,
          });
        } else if (tool === "midpoint") {
          const a = pending[0], b = pending[1];
          saveHistory();
          addPoint({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, {
            type: "midpoint",
            points: [a.id, b.id],
          });
        } else {
          saveHistory();
          objects.push({
            id: newId(),
            type: tool,
            label: `${tool[0].toUpperCase()}${
              objects.filter((o) => o.type === tool).length + 1
            }`,
            a: pending[0].id,
            b: pending[1].id,
            ...(tool === "line" ? { lineName: nextLineName() } : {}),
          });
        }
      }
      pending = [];
      draw();
    }
  }
  function hoverTarget(p) {
    const point = nearest(p), shape = pickShape(p);
    if (tool === "select" || tool === "delete") {
      return point || pickAnnotation(p) || shape;
    }
    if (["text", "comment", "number", "expression", "image"].includes(tool)) {
      return pickAnnotation(p, tool);
    }
    if (tool === "point" || tool === "coordinates") return null;
    if (tool === "radical") {
      return shape && shape.type === "circle" && !shape.inverseDomain &&
          (!pending.length || shape.id !== pending[0].id)
        ? shape
        : null;
    }
    if (tool === "onshape") {
      return shape && constrainable.includes(shape.type) ? shape : null;
    }
    if (tool === "area") {
      return shape && !shape.inverseDomain &&
          ["polygon", "circle", "ellipse"].includes(shape.type)
        ? shape
        : null;
    }
    if (tool === "length") return shape && lengthOf(shape) ? shape : null;
    if (tool === "intersection") {
      return shape &&
          [
            "line",
            "segment",
            "ray",
            "circle",
            "arc",
            "ellipse",
            "ellipsearc",
            "inverseCurve",
            "mappedCurve",
          ].includes(shape.type) &&
          (!pending.length || shape.id !== pending[0].id)
        ? shape
        : null;
    }
    if (["affine", "repeatmap"].includes(tool)) return point || shape;
    if (["rotate", "dilate", "reflectpoint", "translate"].includes(tool)) {
      return pending.length ? point : point || shape;
    }
    if (tool === "invert") {
      return pending.length
        ? (shape?.type === "circle" ? shape : null)
        : point || shape;
    }
    if (tool === "bind") {
      return pending.length
        ? (shape && constrainable.includes(shape.type) &&
            !dependsOn(shape, pending[0].id)
          ? shape
          : null)
        : (point && !point.dependency ? point : null);
    }
    if (["parallel", "perpendicular", "foot", "reflect"].includes(tool)) {
      return pending.length
        ? (shape && ["line", "segment", "ray"].includes(shape.type)
          ? shape
          : null)
        : (tool === "reflect" ? point || shape : point);
    }
    if (["tangent", "normal", "polar", "pole", "chord"].includes(tool)) {
      if (!pending.length) {
        return tool === "pole"
          ? (shape && ["line", "ray", "segment"].includes(shape.type)
            ? shape
            : null)
          : tool === "chord"
          ? (shape?.type === "circle" ? shape : null)
          : point;
      }
      if (tool === "chord") {
        return shape && ["line", "ray", "segment"].includes(shape.type)
          ? shape
          : null;
      }
      return shape &&
          (["tangent", "normal"].includes(tool)
            ? [
              "circle",
              "arc",
              "ellipse",
              "ellipsearc",
              "inverseCurve",
              "mappedCurve",
            ]
            : ["circle", "ellipse"]).includes(shape.type)
        ? shape
        : null;
    }
    return point;
  }
  function pointer(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * canvas.clientWidth / r.width,
      y: (e.clientY - r.top) * canvas.clientHeight / r.height,
    };
  }
  canvas.onpointerdown = (e) => {
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    const s = pointer(e), p = world(s);
    if (tool === "select") {
      let hit = nearest(p);
      if (hit) {
        selected = hit.id;
        drag = hit.fixed || hit.dependency && hit.dependency.type !== "onshape"
          ? null
          : { id: hit.id };
        draw();
      } else {
        const annotation = pickAnnotation(p),
          shape = annotation || pickShape(p);
        selected = shape?.id ?? null;
        drag = annotation &&
            ["text", "comment", "number", "expression", "image"].includes(
              annotation.type,
            )
          ? {
            id: annotation.id,
            offsetX: p.x - annotation.x,
            offsetY: p.y - annotation.y,
          }
          : shape
          ? null
          : { pan: true, x: s.x - pan.x, y: s.y - pan.y };
        draw();
      }
    } else {
      construct(p);
      if (!pending.length && intersectionsPreview.length) {
        intersectionsPreview = [];
        draw();
      }
    }
  };
  canvas.onpointermove = (e) => {
    const s = pointer(e), p = world(s);
    $("#coords").textContent = `x: ${formatNumber(p.x / unitsPerGrid, 1)}  y: ${
      formatNumber(displayY(p.y) / unitsPerGrid, 1)
    }`;
    if (drag?.id) {
      previewCache = null;
      geometryDirty = true;
      curveLengthCache.clear();
      const o = objects.find((x) => x.id === drag.id);
      if (o) {
        if (!drag.saved) {
          saveHistory();
          drag.saved = true;
        }
        if (o.dependency?.type === "onshape") {
          const shape = objects.find((x) => x.id === o.dependency.object),
            t = shape && shapeParameter(shape, p);
          if (t !== null && t !== undefined) o.dependency.t = t;
        } else {
          const x = p.x - (drag.offsetX || 0), y = p.y - (drag.offsetY || 0);
          const position = o.type === "point" ? snapPoint({ x, y }) : { x, y };
          o.x = position.x;
          o.y = position.y;
        }
        draw();
      }
    } else if (drag?.pan) {
      pan = { x: s.x - drag.x, y: s.y - drag.y };
      draw();
    } else {
      const pointHit = nearest(p), shapeHit = pickShape(p);
      hoverPoint = p;
      hover = hoverTarget(p)?.id ?? null;
      intersectionsPreview =
        tool === "intersection" && pending.length && shapeHit &&
          [
            "line",
            "segment",
            "ray",
            "circle",
            "arc",
            "ellipse",
            "ellipsearc",
            "inverseCurve",
            "mappedCurve",
          ].includes(shapeHit.type) && shapeHit.id !== pending[0].id
          ? previewIntersections(pending[0], shapeHit)
          : [];
      if (
        tool === "intersection" && pending.length && shapeHit &&
        shapeHit.id !== pending[0].id
      ) {
        $("#hint").textContent = !supportsIntersection(pending[0], shapeHit)
          ? "Intersection of these transformed curves is not supported yet"
          : intersectionsPreview.length
          ? `${intersectionsPreview.length} intersection${
            intersectionsPreview.length === 1 ? "" : "s"
          }${
            DynaRational.isApproximate(pending[0], shapeHit, (id) =>
                objects.find((o) =>
                  o.id === id
                ))
              ? " (approximate search)"
              : ""
          } · click to create the nearest`
          : overlapStatus(pending[0], shapeHit)
          ? "These objects overlap; there is no unique intersection"
          : DynaRational.isApproximate(
              pending[0],
              shapeHit,
              (id) => objects.find((o) => o.id === id),
            )
          ? "No intersections found by the approximate search"
          : "These objects do not intersect";
      } else if (tool === "intersection") {
        $("#hint").textContent = pending.length
          ? "Choose the second object"
          : "Click an object";
      }
      if (tool === "intersection") {
        $("#hint").textContent = t($("#hint").textContent);
      }
      canvas.style.cursor = tool === "point"
        ? "crosshair"
        : hover
        ? "pointer"
        : "crosshair";
      draw();
    }
  };
  canvas.onpointerup = () => {
    drag = null;
  };
  canvas.ondblclick = (event) => {
    if (tool !== "select") return;
    const o = pickAnnotation(world(pointer(event)));
    if (
      !o ||
      !["text", "comment", "number", "expression", "image"].includes(o.type)
    ) return;
    selected = o.id;
    draw();
    editObject(o);
  };
  canvas.onpointerleave = () => {
    $("#coords").textContent = "x: —  y: —";
    hover = null;
    hoverPoint = null;
    intersectionsPreview = [];
    canvas.style.cursor = "";
    draw();
  };
  const favoriteStorageKey = "dynageoweb.favoriteTools.v1";
  const defaultFavorites = [
    "select",
    "delete",
    "point",
    "line",
    "segment",
    "circle",
    "intersection",
  ];
  let favorites = [];
  function toolOptions() {
    return all(".menu-tool");
  }
  function toolLabel(value) {
    return t(
      toolOptions().find((option) => option.dataset.tool === value)
        ?.dataset.label || value,
    );
  }
  function toolIcon(value) {
    return `assets/legacy-icons-svg/${value}.svg`;
  }
  function loadFavorites() {
    try {
      const stored = localStorage.getItem(favoriteStorageKey);
      const parsed = stored === null ? defaultFavorites : JSON.parse(stored);
      const valid = new Set(toolOptions().map((option) => option.dataset.tool));
      favorites = Array.isArray(parsed)
        ? [
          ...new Set(parsed.filter((value) =>
            typeof value === "string" && valid.has(value)
          )),
        ]
        : defaultFavorites.slice();
    } catch {
      favorites = defaultFavorites.slice();
    }
  }
  function saveFavorites() {
    try {
      localStorage.setItem(favoriteStorageKey, JSON.stringify(favorites));
      return true;
    } catch {
      return false;
    }
  }
  function renderFavorites() {
    const bar = $("#favoriteTools");
    bar.replaceChildren();
    for (const value of favorites) {
      const label = toolLabel(value);
      const item = document.createElement("span");
      item.className = "favorite-item" + (tool === value ? " active" : "");
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "favorite-choice";
      const icon = document.createElement("img");
      icon.src = toolIcon(value);
      icon.alt = "";
      icon.width = 28;
      icon.height = 28;
      const text = document.createElement("span");
      text.textContent = label;
      choose.append(icon, text);
      choose.setAttribute("aria-pressed", String(tool === value));
      choose.onclick = () => {
        setTool(value);
        bar.children[favorites.indexOf(value)]?.firstElementChild?.focus();
      };
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "favorite-remove";
      remove.textContent = "×";
      remove.setAttribute(
        "aria-label",
        language === "de"
          ? label + " aus Favoriten entfernen"
          : "Remove " + label + " from favorites",
      );
      remove.onclick = () => changeFavorite(value, "remove");
      item.append(choose, remove);
      bar.append(item);
    }
    for (const star of all(".tool-star")) {
      const pinned = favorites.includes(star.dataset.tool);
      const label = toolLabel(star.dataset.tool);
      const description = language === "de"
        ? (pinned
          ? label + " aus Favoriten entfernen"
          : label + " zu Favoriten hinzufügen")
        : (pinned
          ? "Remove " + label + " from favorites"
          : "Add " + label + " to favorites");
      star.textContent = pinned ? "★" : "☆";
      star.setAttribute("aria-pressed", String(pinned));
      star.setAttribute("aria-label", description);
      star.title = description;
    }
  }
  function changeFavorite(value, focusTarget) {
    const pinned = favorites.includes(value);
    const previousIndex = favorites.indexOf(value);
    favorites = pinned
      ? favorites.filter((item) => item !== value)
      : [...favorites, value];
    const saved = saveFavorites();
    renderFavorites();
    if (focusTarget === "remove") {
      const next = $("#favoriteTools")
        .children[Math.min(previousIndex, favorites.length - 1)];
      if (next?.firstElementChild) next.firstElementChild.focus();
      else $("#toolMenuSummary").focus();
    }
    setStatus(
      saved
        ? (pinned ? "Removed from favorites" : "Added to favorites")
        : "Favorites changed for this session; browser storage is unavailable",
    );
  }
  function setTool(next) {
    previewCache = null;
    tool = next;
    $("#toolMenu").open = false;
    $("#activeToolIcon").src = toolIcon(tool);
    $("#activeToolLabel").textContent = toolLabel(tool);
    for (const option of toolOptions()) {
      option.setAttribute("aria-pressed", String(option.dataset.tool === tool));
    }
    pending = [];
    intersectionsPreview = [];
    hover = null;
    hoverPoint = null;
    draw();
    refreshToolHint();
    setStatus("Tool: " + tool);
    renderFavorites();
  }
  function refreshToolHint() {
    $("#hint").textContent = t(
      tool === "select"
        ? "Select and drag points · Double-click text or values to edit"
        : tool === "delete"
        ? "Click an object to delete it"
        : ["text", "comment", "number", "expression", "image"].includes(tool)
        ? "Click an existing object to edit, or an empty area to create"
        : tool === "point"
        ? "Click anywhere to place a free point"
        : tool === "coordinates"
        ? "Click to enter point coordinates"
        : ["rotate", "dilate", "reflectpoint", "translate"].includes(tool)
        ? "Click an object, then its transformation points"
        : tool === "radical"
        ? "Click two circles to construct their radical axis"
        : tool === "bind"
        ? "Click a free point, then its parent object"
        : tool === "invert"
        ? "Click an object, then the inversion circle"
        : tool === "affine"
        ? "Click an object, then enter the affine map"
        : tool === "repeatmap"
        ? "Click an object to repeat the last map"
        : ["tangent", "normal"].includes(tool)
        ? "Click a point, then its curve"
        : tool === "polar"
        ? "Click a point, then a circle or ellipse"
        : tool === "pole"
        ? "Click a line, then a circle or ellipse"
        : tool === "chord"
        ? "Click a circle, then a line"
        : tool === "arc"
        ? "Click center, start, then end direction clockwise"
        : tool === "reflect"
        ? "Click a point, then its reflection axis"
        : ["triangle", "circle3", "anglebisector"].includes(tool)
        ? "Click three points"
        : tool === "circlefixed"
        ? "Click the center"
        : tool === "regular"
        ? "Click two adjacent vertices"
        : ["bisector", "fixedsegment"].includes(tool)
        ? "Click two points"
        : tool === "polygon"
        ? "Click vertices, then click the first point to close"
        : tool === "area"
        ? "Click a polygon, circle or ellipse to measure its area"
        : tool === "length"
        ? "Click a finite curve to measure its length"
        : ["text", "comment", "number", "expression", "image"].includes(tool)
        ? "Click to place " + tool
        : tool === "angle"
        ? "Click three points, with the vertex second"
        : tool === "onshape"
        ? "Click an object to place a constrained point"
        : tool === "circle"
        ? "Click a center point, then a point on the circle"
        : tool === "intersection"
        ? "Click two objects to mark their intersection"
        : tool === "midpoint"
        ? "Click two points to construct their midpoint"
        : (tool === "parallel" || tool === "perpendicular" || tool === "foot")
        ? "Click a point, then a line or segment"
        : "Click two points to create a " + tool,
    );
  }
  for (const option of toolOptions()) {
    option.onclick = () => {
      setTool(option.dataset.tool);
      $("#toolMenuSummary").focus();
    };
  }
  const toolbarMenus = [
    {
      menu: $("#settingsMenu"),
      summary: $("#settingsMenuSummary"),
      panel: $("#settingsMenuPanel"),
    },
  ];
  function positionToolbarMenus() {
    for (const item of toolbarMenus) {
      if (!item.menu.open) continue;
      const rect = item.summary.getBoundingClientRect();
      const width = Math.min(220, (globalThis.innerWidth || 800) - 16);
      item.panel.style.left = Math.max(
        8,
        Math.min(rect.left, (globalThis.innerWidth || 800) - width - 8),
      ) + "px";
      item.panel.style.top = (rect.top + rect.height + 6) + "px";
    }
  }
  for (const item of toolbarMenus) {
    item.menu.ontoggle = () => {
      if (!item.menu.open) return;
      for (const other of toolbarMenus) {
        if (other !== item) other.menu.open = false;
      }
      $("#toolMenu").open = false;
      positionToolbarMenus();
    };
  }
  $("#actions").addEventListener("scroll", positionToolbarMenus);
  addEventListener("resize", positionToolbarMenus);
  document.addEventListener("click", (event) => {
    const menu = $("#toolMenu");
    if (menu.open && !menu.contains(event.target)) menu.open = false;
    for (const item of toolbarMenus) {
      if (item.menu.open && !item.menu.contains(event.target)) {
        item.menu.open = false;
      }
    }
  });
  for (const star of all(".tool-star")) {
    star.onclick = () => changeFavorite(star.dataset.tool, "star");
  }
  function restore(from, to) {
    if (!from.length) return;
    previewCache = null;
    geometryDirty = true;
    curveLengthCache.clear();
    to.push(JSON.stringify({ objects, name, lastTransform }));
    ({ objects, name, lastTransform = null } = JSON.parse(from.pop()));
    pending = [];
    intersectionsPreview = [];
    hover = null;
    selected = null;
    buttons();
    draw();
  }
  $("#undo").onclick = () => restore(history, future);
  $("#redo").onclick = () => restore(future, history);
  $("#new").onclick = () => {
    saveHistory();
    objects = [];
    selected = null;
    pending = [];
    intersectionsPreview = [];
    lastTransform = null;
    name = "Untitled construction";
    draw();
    setStatus("New drawing");
  };
  function validateDocument(doc) {
    if (
      !doc || doc.format !== "DynaGeoWeb" || !Array.isArray(doc.objects) ||
      doc.version !== 1
    ) throw Error("Unsupported drawing format");
    if (doc.name !== undefined && typeof doc.name !== "string") {
      throw Error("Invalid drawing name");
    }
    const allowed = new Set([
      "point",
      "line",
      "ray",
      "segment",
      "vector",
      "circle",
      "arc",
      "ellipse",
      "ellipsearc",
      "inverseCurve",
      "mappedCurve",
      "polygon",
      "distance",
      "length",
      "angle",
      "area",
      "text",
      "comment",
      "image",
      "number",
      "expression",
    ]);
    const ids = new Set();
    for (const o of doc.objects) {
      if (
        !o || !allowed.has(o.type) || typeof o.id !== "number" ||
        !Number.isFinite(o.id) || ids.has(o.id) || typeof o.label !== "string"
      ) throw Error("Invalid object");
      ids.add(o.id);
      if (o.userHidden !== undefined && typeof o.userHidden !== "boolean") {
        throw Error("Invalid object");
      }
      if (
        o.lineStyle !== undefined && !Object.hasOwn(lineStyles, o.lineStyle)
      ) throw Error("Invalid object");
      if (
        o.lineWidth !== undefined &&
        (typeof o.lineWidth !== "number" || !Number.isFinite(o.lineWidth) ||
          o.lineWidth < 0.5 || o.lineWidth > 10)
      ) throw Error("Invalid object");
      if (o.lineName !== undefined && typeof o.lineName !== "string") {
        throw Error("Invalid object");
      }
      if (
        o.retainedForDependencies !== undefined &&
        (o.retainedForDependencies !== true || o.hidden !== true)
      ) throw Error("Invalid object");
      if (
        o.color !== undefined &&
        (typeof o.color !== "string" || !/^#[0-9a-f]{6}$/i.test(o.color))
      ) {
        throw Error("Invalid object color");
      }
      if (
        ["point", "text", "comment", "image", "number", "expression"].includes(
          o.type,
        ) && (!Number.isFinite(o.x) || !Number.isFinite(o.y))
      ) throw Error("Invalid object coordinates");
      if (
        o.type === "image" &&
        (typeof o.data !== "string" || !o.data.startsWith("data:image/") ||
          !Number.isFinite(o.width) || !Number.isFinite(o.height) ||
          o.width <= 0 || o.height <= 0)
      ) throw Error("Invalid image");
      if (
        o.type === "number" &&
        (!Number.isFinite(o.value) || typeof o.name !== "string")
      ) throw Error("Invalid number");
      if (
        o.type === "expression" &&
        (typeof o.name !== "string" || typeof o.expression !== "string")
      ) throw Error("Invalid expression");
      if (["text", "comment"].includes(o.type) && typeof o.text !== "string") {
        throw Error("Invalid text");
      }
      if (
        o.type === "polygon" &&
        (!Array.isArray(o.points) || o.points.length < 3)
      ) throw Error("Invalid polygon");
      const required = {
        line: ["a", "b"],
        ray: ["a", "b"],
        segment: ["a", "b"],
        vector: ["a", "b"],
        circle: ["a", "b"],
        arc: ["a", "b", "c"],
        ellipse: ["a", "b", "c"],
        ellipsearc: ["a", "b", "c", "d"],
        distance: ["a", "b"],
        angle: ["a", "b", "c"],
        area: ["polygon"],
        length: ["shape"],
      }[o.type] || [];
      if (
        required.some((key) =>
          typeof o[key] !== "number" || !Number.isFinite(o[key])
        )
      ) throw Error("Invalid object references");
      if (
        o.type === "inverseCurve" &&
        (!o.inverseDomain || typeof o.inverseDomain.source !== "number" ||
          typeof o.inverseDomain.circle !== "number")
      ) throw Error("Invalid inverted curve");
      if (
        o.type === "mappedCurve" &&
        (!o.mappedDomain || typeof o.mappedDomain.source !== "number" ||
          !o.mappedDomain.spec || typeof o.mappedDomain.spec.kind !== "string")
      ) throw Error("Invalid mapped curve");
      if (o.dependency) {
        const dep = o.dependency,
          type = dep.type || "intersection",
          fields = {
            intersection: ["objects"],
            radical: ["circles"],
            midpoint: ["points"],
            direction: ["point", "line"],
            fixedlength: ["points"],
            circumcenter: ["points"],
            bisector: ["points"],
            anglebisector: ["points"],
            regular: ["a", "b"],
            offset: ["center"],
            onshape: ["object"],
            foot: ["point", "line"],
            reflect: ["point", "line"],
            rotate: ["point", "center"],
            dilate: ["point", "center"],
            transform: ["source"],
            inversion: ["source", "circle"],
            inverseShape: ["source", "circle", "result"],
            quarter: ["a", "b"],
            circleline: ["point", "circle"],
            curveTangent: ["point", "curve"],
            polar: ["point", "circle"],
            pole: ["line", "circle"],
          }[type];
        if (!fields || fields.some((key) => dep[key] === undefined)) {
          throw Error("Invalid point dependency");
        }
        if (
          type === "radical" &&
          (!Array.isArray(dep.circles) || dep.circles.length !== 2)
        ) throw Error("Invalid circle references");
        if (
          (type === "intersection" ||
            [
              "midpoint",
              "fixedlength",
              "circumcenter",
              "bisector",
              "anglebisector",
            ].includes(type)) &&
          !Array.isArray(dep[type === "intersection" ? "objects" : "points"])
        ) throw Error("Invalid dependency references");
        if (
          type === "intersection" &&
          (!Number.isInteger(dep.branch) || dep.branch < 0)
        ) throw Error("Invalid intersection branch");
        if (type === "onshape" && !Number.isFinite(dep.t)) {
          throw Error("Invalid point parameter");
        }
        if (
          type === "fixedlength" &&
          (!Number.isFinite(dep.length) || dep.length <= 0)
        ) throw Error("Invalid segment length");
        if (
          type === "regular" &&
          (!Number.isInteger(dep.count) || dep.count < 3 ||
            !Number.isInteger(dep.index) || dep.index < 2 ||
            dep.index >= dep.count)
        ) throw Error("Invalid regular polygon");
        if (
          type === "offset" && (!Number.isFinite(dep.radius) || dep.radius <= 0)
        ) throw Error("Invalid radius");
      }
    }
    const byId = new Map(doc.objects.map((o) => [o.id, o]));
    for (const o of doc.objects) {
      if (parentIds(o).some((id) => !ids.has(id))) {
        throw Error("Drawing contains a missing parent object");
      }
      if (
        o.dependency?.type === "inverseShape" && !ids.has(o.dependency.result)
      ) throw Error("Drawing contains a missing inverted object");
    }
    const visited = new Set(), visiting = new Set();
    function visit(o) {
      if (visiting.has(o.id)) {
        throw Error("Drawing contains a circular dependency");
      }
      if (visited.has(o.id)) return;
      visiting.add(o.id);
      for (const id of parentIds(o)) visit(byId.get(id));
      visiting.delete(o.id);
      visited.add(o.id);
    }
    for (const o of doc.objects) visit(o);
  }
  function saveContents(format) {
    const data = {
      format: "DynaGeoWeb",
      version: 1,
      name,
      objects,
      lastTransform,
    };
    const output = format === "json"
      ? JSON.stringify(data, null, 2)
      : DynaGeoNative.writeXML(data, colorFor);
    return new Blob([output], {
      type: format === "json" ? "application/json" : "application/xml",
    });
  }
  function saveBaseName() {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "drawing";
  }
  async function exportDoc() {
    if (typeof globalThis.showSaveFilePicker !== "function") {
      $("#saveError").textContent = "";
      $("#saveDialog").showModal();
      return;
    }
    try {
      const handle = await globalThis.showSaveFilePicker({
        suggestedName: saveBaseName(),
        excludeAcceptAllOption: true,
        types: [
          { description: "JSON", accept: { "application/json": [".json"] } },
          {
            description: "DynaGeo .geo",
            accept: { "application/xml": [".geo"] },
          },
          {
            description: "DynaGeo .geox",
            accept: { "application/xml": [".geox"] },
          },
        ],
      });
      const format = /\.(json|geo|geox)$/i.exec(handle.name)?.[1].toLowerCase();
      if (!format) throw Error(t("Choose a .json, .geo, or .geox file name"));
      const blob = saveContents(format);
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      setStatus("Drawing saved");
    } catch (error) {
      if (error.name !== "AbortError") setStatus(error.message);
    }
  }
  $("#aboutOpen").onclick = () => $("#aboutDialog").showModal();
  $("#aboutClose").onclick = () => $("#aboutDialog").close();
  $("#save").onclick = exportDoc;
  $("#saveCancel").onclick = () => $("#saveDialog").close();
  $("#saveConfirm").onclick = () => {
    try {
      const format = $("#saveFormat").value || "json";
      const blob = saveContents(format);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = saveBaseName() + "." + format;
      a.click();
      URL.revokeObjectURL(a.href);
      $("#saveDialog").close();
      setStatus("Drawing saved");
    } catch (error) {
      $("#saveError").textContent = t(error.message);
      setStatus(error.message);
    }
  };
  $("#open").onclick = () => $("#file").click();
  $("#file").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const doc = /\.(geo|geox)$/i.test(f.name || "")
        ? await DynaGeoNative.readFile(f)
        : JSON.parse(await f.text());
      validateDocument(doc);
      const previous = {
        objects,
        name,
        lastTransform,
        nextId,
        pending,
        intersectionsPreview,
        selected,
        geometryDirty,
        history: history.slice(),
        future: future.slice(),
      };
      try {
        saveHistory();
        objects = doc.objects;
        nextId = objects.reduce(
          (n, o) =>
            Number.isSafeInteger(o.id) &&
              o.id < Number.MAX_SAFE_INTEGER - 100000
              ? Math.max(n, o.id)
              : n,
          nextId,
        );
        lastTransform = doc.lastTransform || null;
        pending = [];
        intersectionsPreview = [];
        name = doc.name || "Imported construction";
        selected = null;
        draw();
      } catch (err) {
        ({
          objects,
          name,
          lastTransform,
          nextId,
          pending,
          intersectionsPreview,
          selected,
          geometryDirty,
          history,
          future,
        } = previous);
        buttons();
        draw();
        throw err;
      }
      setStatus("Drawing opened");
    } catch (err) {
      setStatus("Could not open this file: " + err.message);
    }
    e.target.value = "";
  };
  $("#imageFile").onchange = (e) => {
    const file = e.target.files[0], p = imagePosition;
    e.target.value = "";
    imagePosition = null;
    if (!file || !p) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (
        typeof reader.result !== "string" ||
        !reader.result.startsWith("data:image/")
      ) {
        setStatus("Could not load image");
        return;
      }
      saveHistory();
      const image = {
        id: newId(),
        type: "image",
        label: "Image",
        data: reader.result,
        x: p.x,
        y: p.y,
        width: 160,
        height: 120,
      };
      objects.push(image);
      selected = image.id;
      hover = null;
      draw();
      setStatus("Image added");
    };
    reader.onerror = () => setStatus("Could not load image");
    reader.readAsDataURL(file);
  };
  $("#lineStyle").onchange = (event) => {
    const o = objects.find((item) => item.id === selected && !item.hidden);
    const style = event.target.value;
    if (
      !o || !Object.hasOwn(lineStyles, style) ||
      (o.lineStyle || "solid") === style
    ) return;
    saveHistory();
    if (style === "solid") delete o.lineStyle;
    else o.lineStyle = style;
    draw();
    setStatus("Line style updated");
  };
  $("#lineWidth").onchange = (event) => {
    const o = objects.find((item) => item.id === selected && !item.hidden);
    if (!o) return;
    const width = Number(event.target.value);
    if (
      !event.target.value.trim() || !Number.isFinite(width) || width < .5 ||
      width > 10
    ) {
      event.target.value = String(o.lineWidth ?? 1.7);
      setStatus("Line width must be between 0.5 and 10");
      return;
    }
    if ((o.lineWidth ?? 1.7) === width) return;
    saveHistory();
    o.lineWidth = width;
    draw();
    setStatus("Line style updated");
  };
  $("#objectColor").onchange = (event) => {
    const o = objects.find((v) => v.id === selected && !v.hidden);
    const color = event.target.value.toLowerCase();
    if (
      !o || o.type === "image" || !/^#[0-9a-f]{6}$/.test(color) ||
      o.color === color
    ) return;
    saveHistory();
    o.color = color;
    hover = null;
    draw();
    setStatus("Color updated");
  };
  $("#resetColor").onclick = () => {
    const o = objects.find((v) => v.id === selected && !v.hidden);
    if (!o || o.type === "image" || !o.color) return;
    saveHistory();
    delete o.color;
    hover = null;
    draw();
    setStatus("Default color restored");
  };
  function editObject(o) {
    if (o.type === "number") {
      const value = prompt("Numeric value", formatNumber(o.value));
      if (value === null) return;
      if (!value.trim() || !Number.isFinite(parseNumber(value))) {
        setStatus("Enter a valid number");
        return;
      }
      saveHistory();
      o.value = parseNumber(value);
    } else if (o.type === "expression") {
      const value = prompt("Expression", displayExpression(o.expression));
      if (value === null) return;
      const vars = expressionValues(o.id);
      try {
        DynaExpressions.evaluate(parseExpression(value), vars);
      } catch (e) {
        setStatus(e.message);
        return;
      }
      saveHistory();
      o.expression = parseExpression(value);
    } else if (o.type === "text" || o.type === "comment") {
      const value = prompt(
        o.type === "comment" ? "Comment text" : "Annotation text",
        o.text,
      );
      if (value === null) return;
      saveHistory();
      o.text = value;
    } else if (o.type === "image") {
      const width = prompt("Image width", formatNumber(o.width));
      if (width === null) return;
      const height = prompt("Image height", formatNumber(o.height));
      if (height === null) return;
      if (
        !Number.isFinite(parseNumber(width)) ||
        !Number.isFinite(parseNumber(height)) ||
        parseNumber(width) <= 0 || parseNumber(height) <= 0
      ) {
        setStatus("Enter positive dimensions");
        return;
      }
      saveHistory();
      o.width = parseNumber(width);
      o.height = parseNumber(height);
    } else {
      setStatus("Select a text, image, number or expression");
      return;
    }
    draw();
    setStatus("Object updated");
  }
  function loadLabelSize() {
    try {
      const stored = localStorage.getItem(labelSizeKey);
      const value = stored === null ? NaN : Number(stored);
      labelSize = Number.isInteger(value) && value >= 8 && value <= 48
        ? value
        : 11;
    } catch {
      labelSize = 11;
    }
    $("#labelSize").value = String(labelSize);
  }
  $("#labelSize").oninput = (event) => {
    const raw = event.target.value;
    const value = raw === "" ? NaN : Number(raw);
    if (!Number.isInteger(value) || value < 8 || value > 48) return;
    labelSize = value;
    try {
      localStorage.setItem(labelSizeKey, String(value));
    } catch {
      setStatus(
        "Label size changed for this session; browser storage is unavailable",
      );
    }
    draw();
  };
  $("#labelSize").onchange = (event) => {
    const value = event.target.value === "" ? NaN : Number(event.target.value);
    if (!Number.isInteger(value) || value < 8 || value > 48) {
      event.target.value = String(labelSize);
      setStatus("Label size must be a whole number from 8 to 48");
    }
  };
  $("#axisLabels").onclick = () => {
    showAxisLabels = !showAxisLabels;
    $("#axisLabels").textContent = t(
      "Axis numbers: " + (showAxisLabels ? "on" : "off"),
    );
    $("#axisLabels").setAttribute("aria-pressed", String(showAxisLabels));
    draw();
  };
  $("#gridSnap").onclick = () => {
    snap = !snap;
    $("#gridSnap").textContent = t("Snap: " + (snap ? "on" : "off"));
    $("#gridSnap").setAttribute("aria-pressed", String(snap));
    setStatus("Grid snapping " + (snap ? "on" : "off"));
    draw();
  };
  let nameFormId = null, nameFormDirty = false;
  function updateNameForm(o) {
    const editable = o &&
      ["point", "line", "ray", "segment", "vector"].includes(o.type);
    $("#nameForm").hidden = !editable;
    if (!editable) {
      nameFormId = null;
      nameFormDirty = false;
      return;
    }
    if (nameFormId !== o.id) {
      nameFormId = o.id;
      nameFormDirty = false;
    }
    if (!nameFormDirty) {
      $("#nameInput").value = o.type === "point" ? o.label : o.lineName || "";
    }
    $("#nameInput").required = o.type === "point";
  }
  $("#nameInput").onfocus = $("#nameInput").onclick = () =>
    $("#nameInput").select();
  $("#nameInput").oninput = () => {
    nameFormDirty = true;
  };
  function renamePointExpressions(point, nextName) {
    const replacements = new Map([
      [(point.label + "_x").toLowerCase(), nextName + "_x"],
      [(point.label + "_y").toLowerCase(), nextName + "_y"],
    ]);
    for (let index = 0; index < objects.length; index++) {
      const expression = objects[index];
      if (expression.type !== "expression") continue;
      const previous = objects.slice(0, index);
      expression.expression = expression.expression.replace(
        /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|[^\s]/gi,
        (token) => {
          const key = token.toLowerCase(), replacement = replacements.get(key);
          if (!replacement) return token;
          const binding = previous.findLast((item) =>
            expressionVariableNames(item).some((name) =>
              name.toLowerCase() === key
            )
          );
          return binding?.id === point.id ? replacement : token;
        },
      );
    }
  }
  $("#nameForm").onsubmit = (event) => {
    event.preventDefault();
    const o = objects.find((item) =>
      item.id === selected && item.id === nameFormId && !item.hidden
    );
    if (!o || !["point", "line", "ray", "segment", "vector"].includes(o.type)) {
      return;
    }
    const name = $("#nameInput").value.trim();
    if (o.type === "point") {
      if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(name)) {
        setStatus(
          "Point names must start with a letter or underscore and contain only letters, numbers, or underscores.",
        );
        return;
      }
      const variables = new Set([
        name.toLowerCase() + "_x",
        name.toLowerCase() + "_y",
      ]);
      if (
        objects.some((item) =>
          item.id !== o.id &&
          ((item.type === "point" &&
            (!item.hidden || item.retainedForDependencies) &&
            item.label.toLowerCase() === name.toLowerCase()) ||
            expressionVariableNames(item).some((v) =>
              variables.has(v.toLowerCase())
            ))
        )
      ) {
        setStatus("Point name conflicts with an existing name or value");
        return;
      }
      if (name !== o.label) {
        saveHistory();
        renamePointExpressions(o, name);
        o.label = name;
      }
    } else if (name !== (o.lineName || "")) {
      saveHistory();
      if (name) o.lineName = name;
      else delete o.lineName;
    }
    nameFormDirty = false;
    draw();
    setStatus("Name updated");
  };
  let valueFormId = null, valueFormKind = null, valueFormDirty = false;
  function editableValue(o) {
    if (!o) return null;
    if (o.type === "number") {
      return { kind: "number", label: "Value", value: o.value };
    }
    if (o.type === "expression") {
      return { kind: "expression", label: "Expression", value: o.expression };
    }
    if (o.type === "circle" && !o.inverseDomain && !o.mappedDomain) {
      const d = objects.find((p) => p.id === o.b)?.dependency;
      if (d?.type === "offset" && d.center === o.a) {
        return {
          kind: "radius",
          label: "Radius",
          value: d.radius / unitsPerGrid,
          targets: [d],
        };
      }
    }
    if (o.type === "segment" || o.type === "point") {
      const d = o.type === "point"
        ? o.dependency
        : objects.find((p) => p.id === o.b)?.dependency;
      if (
        d?.type === "fixedlength" &&
        (o.type === "point" || d.points?.[0] === o.a)
      ) {
        return {
          kind: "length",
          label: "Length",
          value: d.length / unitsPerGrid,
          targets: [d],
        };
      }
    }
    if (o.type === "polygon" && o.points?.length >= 3) {
      const vertices = o.points.slice(2).map((id) =>
        objects.find((p) => p.id === id)
      );
      if (
        vertices.every((p, i) =>
          p?.dependency?.type === "regular" && p.dependency.a === o.points[0] &&
          p.dependency.b === o.points[1] && p.dependency.index === i + 2 &&
          p.dependency.count === o.points.length
        )
      ) {
        return {
          kind: "sides",
          label: "Number of sides",
          value: o.points.length,
        };
      }
    }
    let targets = [];
    if (o.mappedDomain) targets = [o.mappedDomain.spec];
    else if (o.type === "point" && o.dependency?.type === "transform") {
      targets = [o.dependency];
    } else if (o.sourceObject) {
      const ids = o.type === "polygon"
        ? o.points
        : [o.a, o.b, o.c, o.d].filter((id) => id != null);
      targets = ids.map((id) => objects.find((p) => p.id === id)?.dependency);
      if (!targets.length || targets.some((d) => d?.type !== "transform")) {
        targets = [];
      }
    }
    const spec = targets[0];
    if (
      !spec || !["rotate", "dilate", "affine"].includes(spec.kind) ||
      targets.some((d) => d.kind !== spec.kind)
    ) return null;
    if (spec.kind === "affine") {
      return {
        kind: "affine",
        label: "Affine matrix",
        value: spec.matrix,
        targets,
      };
    }
    return {
      kind: spec.kind,
      label: spec.kind === "rotate"
        ? "Rotation angle in degrees (clockwise)"
        : "Scale factor",
      value: spec.value,
      targets,
    };
  }
  function displayMatrix(matrix) {
    const values = [
      matrix[0],
      -matrix[1],
      -matrix[2],
      matrix[3],
      matrix[4] / unitsPerGrid,
      -matrix[5] / unitsPerGrid,
    ];
    return values.map((n) => formatNumber(n === 0 ? 0 : n)).join(
      decimalSeparator() === "," ? "; " : ", ",
    );
  }
  function parseMatrix(raw) {
    const parts = raw.split(
      decimalSeparator() === "," && raw.includes(";") ? ";" : ",",
    ).map((s) => s.trim());
    const values = parts.map(parseNumber);
    if (
      parts.length !== 6 || parts.some((s) => !s) ||
      values.some((n) => !Number.isFinite(n)) ||
      values[0] * values[3] - values[1] * values[2] === 0
    ) return null;
    return [
      values[0],
      -values[1],
      -values[2],
      values[3],
      values[4] * unitsPerGrid,
      -values[5] * unitsPerGrid,
    ];
  }
  function displayEditableValue(info) {
    if (info.kind === "expression") return displayExpression(info.value);
    if (info.kind === "affine") return displayMatrix(info.value);
    return formatNumber(info.value);
  }
  function updateValueForm(o) {
    const info = editableValue(o);
    $("#valueForm").hidden = !info;
    if (!info) {
      valueFormId = null;
      valueFormKind = null;
      valueFormDirty = false;
      return;
    }
    if (valueFormId !== o.id || valueFormKind !== info.kind) {
      valueFormId = o.id;
      valueFormKind = info.kind;
      valueFormDirty = false;
    }
    $("#valueLabel").textContent = t(info.label);
    $("#valueInput").inputMode = ["expression", "affine"].includes(info.kind)
      ? "text"
      : "decimal";
    $("#valueHelp").textContent = info.kind === "affine"
      ? t(
        decimalSeparator() === ","
          ? "Separate matrix entries with semicolons."
          : "Separate matrix entries with commas.",
      )
      : "";
    if (!valueFormDirty) $("#valueInput").value = displayEditableValue(info);
  }
  $("#valueInput").onfocus = $("#valueInput").onclick = () =>
    $("#valueInput").select();
  $("#valueInput").oninput = () => {
    valueFormDirty = true;
  };
  $("#valueForm").onsubmit = (event) => {
    event.preventDefault();
    const o = objects.find((item) =>
      item.id === selected && item.id === valueFormId && !item.hidden
    );
    const info = editableValue(o);
    if (!info || info.kind !== valueFormKind) return;
    const raw = $("#valueInput").value.trim();
    if (!raw) {
      setStatus("Enter a valid number");
      return;
    }
    let next;
    if (info.kind === "expression") {
      next = parseExpression(raw);
      try {
        DynaExpressions.evaluate(next, expressionValues(o.id));
      } catch (error) {
        setStatus(error.message);
        return;
      }
    } else if (info.kind === "affine") {
      next = parseMatrix(raw);
      if (!next) {
        setStatus("Enter six numbers and an invertible matrix");
        return;
      }
    } else {
      next = parseNumber(raw);
      if (!Number.isFinite(next)) {
        setStatus("Enter a valid number");
        return;
      }
      if (info.kind === "radius" && next <= 0) {
        setStatus("Radius must be positive");
        return;
      }
      if (info.kind === "length" && next <= 0) {
        setStatus("Length must be positive");
        return;
      }
      if (info.kind === "dilate" && next === 0) {
        setStatus("Enter a valid nonzero scale or angle");
        return;
      }
      if (
        info.kind === "sides" &&
        (!Number.isInteger(next) || next < 3 || next > 100)
      ) {
        setStatus("Enter an integer from 3 to 100");
        return;
      }
    }
    if (info.kind === "sides" && next < o.points.length) {
      const removed = new Set(o.points.slice(next));
      if (
        objects.some((item) =>
          item.id !== o.id && !removed.has(item.id) &&
          deletionParents(item).some((id) => removed.has(id))
        )
      ) {
        setStatus("Cannot remove vertices used by other objects");
        return;
      }
    }
    if (JSON.stringify(info.value) === JSON.stringify(next)) {
      valueFormDirty = false;
      draw();
      return;
    }
    saveHistory();
    if (info.kind === "number") o.value = next;
    else if (info.kind === "expression") o.expression = next;
    else if (info.kind === "sides") {
      const removed = new Set(o.points.slice(next));
      if (removed.size) {
        objects = objects.filter((item) => !removed.has(item.id));
        o.points = o.points.slice(0, next);
      }
      for (const id of o.points.slice(2)) {
        objects.find((item) => item.id === id).dependency.count = next;
      }
      while (o.points.length < next) {
        const point = {
          id: newId(),
          type: "point",
          hidden: false,
          label: nextPointLabel(),
          x: 0,
          y: 0,
          dependency: {
            type: "regular",
            a: o.points[0],
            b: o.points[1],
            count: next,
            index: o.points.length,
          },
        };
        objects.push(point);
        o.points.push(point.id);
      }
    } else if (info.kind === "radius" || info.kind === "length") {
      for (const target of info.targets) {
        target[info.kind] = next * unitsPerGrid;
      }
    } else {
      const targets = o.mappedDomain
        ? [o.mappedDomain.spec = { ...o.mappedDomain.spec }]
        : info.targets;
      for (const target of targets) {
        if (info.kind === "affine") target.matrix = next.slice();
        else target.value = next;
      }
    }
    valueFormDirty = false;
    draw();
    setStatus("Value updated");
  };
  let pointFormId = null, pointFormDirty = false;
  function updatePointForm(o) {
    const point = o?.type === "point" ? o : null;
    $("#pointForm").hidden = !point;
    if (!point) {
      pointFormId = null;
      pointFormDirty = false;
      return;
    }
    if (pointFormId !== point.id) {
      pointFormId = point.id;
      pointFormDirty = false;
    }
    if (!pointFormDirty) {
      $("#pointX").value = formatNumber(point.x / unitsPerGrid);
      $("#pointY").value = formatNumber(displayY(point.y) / unitsPerGrid);
      $("#pointFixed").checked = !!point.fixed;
    }
    const dependent = !!point.dependency;
    $("#pointX").disabled = dependent;
    $("#pointY").disabled = dependent;
    $("#pointFixed").disabled = dependent;
    $("#pointApply").disabled = dependent;
    $("#pointRelease").hidden = point.dependency?.type !== "onshape";
    $("#pointConstraint").textContent = t(
      point.dependency?.type === "onshape"
        ? "This point follows an object. Release it to edit its coordinates."
        : dependent
        ? "This point is determined by its construction and cannot be edited directly."
        : "A fixed point cannot be dragged.",
    );
  }
  for (const selector of ["#pointX", "#pointY"]) {
    const input = $(selector);
    input.onfocus = input.onclick = () => input.select();
  }
  for (const selector of ["#pointX", "#pointY", "#pointFixed"]) {
    $(selector).oninput = () => {
      pointFormDirty = true;
    };
  }
  $("#pointRelease").onclick = () => {
    const o = objects.find((x) =>
      x.id === selected && x.id === pointFormId && !x.hidden
    );
    if (o?.dependency?.type !== "onshape") return;
    saveHistory();
    delete o.dependency;
    pointFormDirty = false;
    draw();
    setStatus("Point released from object");
  };
  $("#pointForm").onsubmit = (event) => {
    event.preventDefault();
    const o = objects.find((x) =>
      x.id === selected && x.id === pointFormId && !x.hidden
    );
    if (!o || o.dependency) return;
    const xText = $("#pointX").value.trim(), yText = $("#pointY").value.trim();
    const x = parseNumber(xText) * unitsPerGrid,
      y = parseNumber(yText) * unitsPerGrid,
      fixed = $("#pointFixed").checked;
    if (!xText || !yText || !Number.isFinite(x) || !Number.isFinite(y)) {
      setStatus("Enter valid coordinates");
      return;
    }
    if (o.x !== x || o.y !== -y || !!o.fixed !== fixed) {
      saveHistory();
      o.x = x;
      o.y = y === 0 ? 0 : -y;
      o.fixed = fixed;
      setStatus("Point updated");
    }
    pointFormDirty = false;
    draw();
  };
  $("#rename").onclick = () => {
    const n = prompt("Drawing name", name);
    if (n?.trim()) {
      name = n.trim();
      setStatus("Drawing renamed");
    }
  };
  $("#zoomIn").onclick = () => scale(1.2);
  $("#zoomOut").onclick = () => scale(1 / 1.2);
  function scale(
    m,
    anchor = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 },
  ) {
    const before = world(anchor);
    zoom = Math.max(.05, Math.min(32, zoom * m));
    pan = {
      x: anchor.x - canvas.clientWidth / 2 - before.x * zoom,
      y: anchor.y - canvas.clientHeight / 2 - before.y * zoom,
    };
    $("#zoomText").textContent = Math.round(zoom * 100) + "%";
    draw();
  }
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    const delta = event.deltaY *
      (event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
        ? canvas.clientHeight
        : 1);
    scale(
      Math.exp(-Math.max(-500, Math.min(500, delta)) * .0015),
      pointer(event),
    );
  }, { passive: false });
  $("#fit").onclick = () => {
    zoom = 1;
    pan = { x: 0, y: 0 };
    $("#zoomText").textContent = "100%";
    draw();
  };
  addEventListener("keydown", (e) => {
    if (e.target.matches("input, select, textarea")) {
      if (e.key === "Escape") {
        for (const item of toolbarMenus) {
          if (item.menu.open && item.menu.contains(e.target)) {
            item.menu.open = false;
            item.summary.focus();
          }
        }
      }
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && selected != null) {
      e.preventDefault();
      deleteObject(objects.find((o) => o.id === selected));
      return;
    }
    const keys = {
      v: "select",
      p: "point",
      l: "line",
      s: "segment",
      c: "circle",
      i: "intersection",
      m: "midpoint",
    };
    if (!e.ctrlKey && !e.metaKey && !e.altKey && keys[e.key.toLowerCase()]) {
      setTool(keys[e.key.toLowerCase()]);
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      (e.shiftKey ? $("#redo") : $("#undo")).click();
    }
    if (e.key === "Escape") {
      if ($("#toolMenu").open) {
        $("#toolMenu").open = false;
        $("#toolMenuSummary").focus();
      }
      for (const item of toolbarMenus) {
        if (item.menu.open) {
          item.menu.open = false;
          item.summary.focus();
        }
      }
      pending = [];
      intersectionsPreview = [];
      draw();
    }
  });
  function translatePage() {
    if (document.documentElement) document.documentElement.lang = language;
    $("#language").value = language;
    all("[data-i18n]").forEach((element) => {
      element.textContent = t(element.dataset.i18n);
    });
    all("[title]").forEach((element) => {
      if (!element.dataset.i18nTitle) element.dataset.i18nTitle = element.title;
      element.title = t(element.dataset.i18nTitle);
    });
    all("[aria-label]").forEach((element) => {
      if (!element.dataset.i18nAria) {
        element.dataset.i18nAria = element.getAttribute("aria-label");
      }
      element.setAttribute("aria-label", t(element.dataset.i18nAria));
    });
    for (const option of toolOptions()) {
      const label = option.querySelector?.("span");
      if (label) label.textContent = t(option.dataset.label);
      if (language === "de" && option.title === option.dataset.i18nTitle) {
        option.title = t(option.dataset.label);
      }
    }
    $("#activeToolLabel").textContent = toolLabel(tool);
    $("#axisLabels").textContent = t(
      "Axis numbers: " + (showAxisLabels ? "on" : "off"),
    );
    $("#gridSnap").textContent = t("Snap: " + (snap ? "on" : "off"));
    $("#gridSnap").setAttribute("aria-pressed", String(snap));
    $("#axisLabels").setAttribute("aria-pressed", String(showAxisLabels));
    refreshToolHint();
    renderFavorites();
    setStatus(lastStatus);
    draw();
  }
  $("#language").onchange = (event) => {
    const pendingValue = valueFormDirty ? $("#valueInput").value : null;
    const pendingInfo = valueFormDirty
      ? editableValue(objects.find((o) => o.id === valueFormId))
      : null;
    const parsedValue = pendingInfo?.kind === "affine"
      ? parseMatrix(pendingValue)
      : pendingInfo?.kind === "expression"
      ? parseExpression(pendingValue)
      : pendingInfo
      ? parseNumber(pendingValue)
      : null;
    const pendingX = pointFormDirty ? parseNumber($("#pointX").value) : NaN;
    const pendingY = pointFormDirty ? parseNumber($("#pointY").value) : NaN;
    language = DynaTranslations[event.target.value] ? event.target.value : "en";
    if (
      pendingInfo &&
      (typeof parsedValue === "string" || Array.isArray(parsedValue) ||
        Number.isFinite(parsedValue))
    ) {
      $("#valueInput").value = displayEditableValue({
        ...pendingInfo,
        value: parsedValue,
      });
    }
    if (Number.isFinite(pendingX)) $("#pointX").value = formatNumber(pendingX);
    if (Number.isFinite(pendingY)) $("#pointY").value = formatNumber(pendingY);
    try {
      localStorage.setItem(languageKey, language);
    } catch {}
    translatePage();
  };
  addEventListener("resize", resize);
  loadFavorites();
  loadLabelSize();
  renderFavorites();
  buttons();
  resize();
  translatePage();
})();

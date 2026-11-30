// DynaGeo 3+/4 native XML interchange for constructions supported by both apps.
// Unsupported objects are rejected rather than silently flattened or discarded.
(function (root) {
  const namespace = "http://www.dynageo.com/xml/dg12";
  const scale = 40;
  const types = {
    Line: "line",
    Segment: "segment",
    Ray: "ray",
    Vector: "vector",
    Circle: "circle",
    Polygon: "polygon",
  };
  const tags = Object.fromEntries(
    Object.entries(types).map(([a, b]) => [b, a]),
  );
  const styles = ["solid", "dashed", "dotted", "dashdot"];
  const fail = (message) => {
    throw new Error(message);
  };
  const element = (node, name) =>
    Array.from(node.children || []).find((n) => n.localName === name);
  const attr = (node, name) => node?.getAttribute(name);
  const number = (value, description) => {
    if (
      value === null || value === undefined || !String(value).trim() ||
      !Number.isFinite(Number(value))
    ) fail("Invalid original drawing: " + description);
    return Number(value);
  };
  const parents = (node) => {
    const text = element(node, "parents")?.textContent.trim();
    return text ? text.split(";").map((s) => number(s, "parent ID")) : [];
  };
  const xmlEscape = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (
        c,
      ) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      }[c]),
    );
  const colorFromNative = (value) => {
    if (!value) return "#000000";
    if (!/^\$[0-9a-f]{1,8}$/i.test(value)) {
      fail("Unsupported original color: " + value);
    }
    const n = parseInt(value.slice(1), 16);
    return "#" +
      [n & 255, (n >> 8) & 255, (n >> 16) & 255].map((v) =>
        v.toString(16).padStart(2, "0")
      ).join("");
  };
  const colorToNative = (value) => {
    const hex = value.slice(1);
    return "$00" + hex.slice(4, 6) + hex.slice(2, 4) + hex.slice(0, 2);
  };
  function parseXML(text, filename = "Imported construction") {
    if (/<!DOCTYPE/i.test(text)) {
      fail("Unsupported original drawing: document type declaration");
    }
    const xml = new DOMParser().parseFromString(text, "application/xml");
    if (xml.getElementsByTagName("parsererror").length) {
      fail("Invalid original drawing: malformed XML");
    }
    const drawing = xml.documentElement;
    if (
      !drawing || drawing.localName !== "drawing" ||
      ![namespace, "http://www.dynageo.com"].includes(drawing.namespaceURI)
    ) fail("Unsupported original drawing format");
    const list = element(drawing, "objlist");
    if (!list) fail("Invalid original drawing: missing object list");
    if (attr(list, "ani_source")) {
      fail("Unsupported original drawing: animation");
    }
    for (const unsupported of ["macrolist", "grouplist"]) {
      if (element(drawing, unsupported)) {
        fail("Unsupported original drawing: " + unsupported);
      }
    }
    const nodes = Array.from(list.children), ids = new Set();
    for (const node of nodes) {
      const id = number(attr(node, "id"), "object ID");
      if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) {
        fail("Invalid original drawing: duplicate or invalid object ID");
      }
      ids.add(id);
    }
    let nextId = [...ids].reduce((max, id) => Math.max(max, id), 0) + 1;
    const objects = [], byId = new Map(), deferred = [], names = [];
    function put(o) {
      objects.push(o);
      byId.set(o.id, o);
    }
    function pointFrom(node, id, hidden = false) {
      const pos = element(node, "position");
      const o = {
        id,
        type: "point",
        label: "",
        x: number(attr(pos, "x"), "point x") * scale,
        y: -number(attr(pos, "y"), "point y") * scale,
      };
      if (hidden) o.hidden = true;
      return o;
    }
    function appearance(node, o, structural = false) {
      const app = element(node, "appearance");
      if (structural) {
        o.hidden = true;
        return;
      }
      if (attr(app, "visible") === "false") o.userHidden = true;
      o.color = colorFromNative(attr(app, "color"));
      if (o.type !== "point") {
        const style = attr(app, "pen_style");
        if (style !== null && style !== undefined) {
          const index = number(style, "pen style");
          if (!Number.isInteger(index) || !styles[index]) {
            fail("Unsupported original line style: " + style);
          }
          if (index) o.lineStyle = styles[index];
        }
        const width = attr(app, "line_width");
        if (width !== null && width !== undefined) {
          o.lineWidth = number(width, "line width");
          if (o.lineWidth < .5 || o.lineWidth > 10) {
            fail("Unsupported original line width: " + width);
          }
        }
      }
    }
    for (const node of nodes) {
      const tag = node.localName,
        id = Number(attr(node, "id")),
        ps = parents(node),
        originalName = attr(node, "name") || "";
      if (tag === "ObjectName") {
        names.push({ node, ps });
        continue;
      }
      if (tag === "Origin" || tag === "UnityPoint") {
        const o = pointFrom(node, id, true);
        o.nativeStructural = tag === "Origin"
          ? "origin"
          : originalName === "X_1"
          ? "unityX"
          : originalName === "Y_1"
          ? "unityY"
          : "other";
        put(o);
        continue;
      }
      if (tag === "Axis") {
        const pos = element(node, "position");
        const a = {
          id: nextId++,
          type: "point",
          label: "",
          hidden: true,
          nativeStructural: "helper",
          x: number(attr(pos, "x1"), "axis x1") * scale,
          y: -number(attr(pos, "y1"), "axis y1") * scale,
        };
        const b = {
          id: nextId++,
          type: "point",
          label: "",
          hidden: true,
          nativeStructural: "helper",
          x: number(attr(pos, "x2"), "axis x2") * scale,
          y: -number(attr(pos, "y2"), "axis y2") * scale,
        };
        put(a);
        put(b);
        put({
          id,
          type: "line",
          label: originalName,
          hidden: true,
          nativeStructural: originalName === "xa"
            ? "axisX"
            : originalName === "ya"
            ? "axisY"
            : "other",
          a: a.id,
          b: b.id,
        });
        continue;
      }
      if (tag === "Point" || tag === "MidPoint" || tag === "PointLXL") {
        if (
          ["quant", "ani_step"].some((key) => {
            const value = attr(node, key);
            return value !== null && value !== "" && Number(value) !== 0;
          }) || element(node, "friends")?.textContent.trim()
        ) {
          fail("Unsupported original point settings");
        }
        const o = pointFrom(node, id);
        o.nativeName = originalName;
        appearance(node, o);
        if (tag === "MidPoint") {
          if (ps.length !== 2) fail("Unsupported original midpoint");
          o.dependency = { type: "midpoint", points: ps };
        } else if (tag === "PointLXL") {
          if (ps.length !== 2) fail("Unsupported original intersection");
          o.dependency = { type: "intersection", objects: ps, branch: 0 };
        } else if (ps.length) {
          if (ps.length !== 1) fail("Unsupported original point constraint");
          deferred.push({ point: o, parent: ps[0] });
        }
        put(o);
        continue;
      }
      if (["ParallelLine", "Perpendicular", "PerpBisector"].includes(tag)) {
        if (ps.length !== 2) fail("Unsupported original line parents");
        const pos = element(node, "position");
        const helper = (x, y, dependency) => ({
          id: nextId++,
          type: "point",
          label: "",
          hidden: true,
          x: number(attr(pos, x), "line x") * scale,
          y: -number(attr(pos, y), "line y") * scale,
          dependency,
        });
        let a, b;
        if (tag === "PerpBisector") {
          a = helper("x1", "y1", {
            type: "bisector",
            points: ps,
            direction: false,
          });
          b = helper("x2", "y2", {
            type: "bisector",
            points: ps,
            direction: true,
          });
          put(a);
          put(b);
        } else {
          a = { id: ps[0] };
          b = helper("x2", "y2", {
            type: "direction",
            point: ps[0],
            line: ps[1],
            perpendicular: tag === "Perpendicular",
          });
          put(b);
        }
        const o = { id, type: "line", label: originalName, a: a.id, b: b.id };
        appearance(node, o);
        put(o);
        continue;
      }
      if (tag === "CircleWDR" || tag === "Circle3P") {
        if (ps.length !== (tag === "CircleWDR" ? 1 : 3)) {
          fail("Unsupported original circle parents");
        }
        const pos = element(node, "position");
        const radiusNode = element(node, "radius");
        const helper = {
          id: nextId++,
          type: "point",
          label: "",
          hidden: true,
          x: number(attr(pos, tag === "CircleWDR" ? "x2" : "x1"), "circle x") *
            scale,
          y: -number(attr(pos, tag === "CircleWDR" ? "y2" : "y1"), "circle y") *
            scale,
        };
        if (tag === "CircleWDR") {
          const radius = number(attr(radiusNode, "r_term"), "circle radius");
          if (radius <= 0) fail("Unsupported original circle radius");
          helper.dependency = {
            type: "offset",
            center: ps[0],
            radius: radius * scale,
          };
        } else helper.dependency = { type: "circumcenter", points: ps };
        put(helper);
        const o = {
          id,
          type: "circle",
          label: originalName,
          a: tag === "CircleWDR" ? ps[0] : helper.id,
          b: tag === "CircleWDR" ? helper.id : ps[0],
        };
        appearance(node, o);
        put(o);
        continue;
      }
      if (types[tag]) {
        if (tag === "Polygon" ? ps.length < 3 : ps.length !== 2) {
          fail("Unsupported original object parents: " + tag);
        }
        const o = { id, type: types[tag], label: originalName };
        if (tag === "Polygon") o.points = ps;
        else {
          o.a = ps[0];
          o.b = ps[1];
        }
        appearance(node, o);
        put(o);
        continue;
      }
      fail("Unsupported original object: " + tag);
    }
    for (const { point, parent } of deferred) {
      const shape = byId.get(parent),
        a = byId.get(shape?.a),
        b = byId.get(shape?.b);
      if (
        !shape || !a || !b ||
        !["line", "ray", "segment", "vector", "circle"].includes(shape.type)
      ) fail("Unsupported original point constraint");
      let parameter;
      if (shape.type === "circle") {
        parameter = Math.atan2(point.y - a.y, point.x - a.x);
      } else {
        const dx = b.x - a.x, dy = b.y - a.y, denominator = dx * dx + dy * dy;
        if (!denominator) {
          fail("Invalid original drawing: degenerate point constraint");
        }
        parameter = ((point.x - a.x) * dx + (point.y - a.y) * dy) / denominator;
      }
      point.dependency = { type: "onshape", object: parent, t: parameter };
    }
    for (const { node, ps } of names) {
      const o = byId.get(ps[0]),
        text = element(node, "text")?.textContent.trim() || "";
      if (
        ps.length !== 1 || !o || o.hidden || !text ||
        /<\/?[a-z][^>]*>/i.test(text)
      ) {
        fail("Unsupported original object name");
      }
      if (
        attr(element(node, "appearance"), "visible") === "false" &&
        !o.userHidden
      ) fail("Unsupported original hidden object name");
      if (o.type === "point") o.label = text;
      else if (["line", "ray", "segment", "vector"].includes(o.type)) {
        o.lineName = text;
      } else fail("Unsupported original object name");
    }
    return {
      format: "DynaGeoWeb",
      version: 1,
      name: filename.replace(/\.(geo|geox)$/i, "") || "Imported construction",
      objects,
    };
  }
  async function readFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const prefix = new TextDecoder("ascii").decode(bytes.slice(0, 22));
    if (prefix.includes("EUKLID ")) {
      const offset = prefix.indexOf("EUKLID "),
        version = parseFloat(prefix.slice(offset + 7, offset + 10));
      if (!(version > 2.6)) {
        fail("Unsupported original drawing: old binary format");
      }
      if (typeof DecompressionStream === "undefined") {
        fail("Compressed original drawings are not supported by this browser");
      }
      const start = offset + 10;
      if (bytes.length < start + 8) {
        fail("Invalid original drawing: truncated compressed data");
      }
      const size = new DataView(bytes.buffer, bytes.byteOffset + start, 8)
        .getBigUint64(0, true);
      if (size > 20_000_000n) fail("Original drawing is too large");
      const stream = new Blob([bytes.slice(start + 8)]).stream().pipeThrough(
        new DecompressionStream("deflate"),
      );
      const uncompressed = new Uint8Array(
        await new Response(stream).arrayBuffer(),
      );
      if (BigInt(uncompressed.length) !== size) {
        fail("Invalid original drawing: compressed size mismatch");
      }
      return parseXML(new TextDecoder().decode(uncompressed), file.name);
    }
    return parseXML(new TextDecoder().decode(bytes), file.name);
  }
  function writeXML(doc, defaultColor) {
    const allObjects = doc.objects;
    const byId = new Map(allObjects.map((o) => [o.id, o]));
    const references = (o, id) => {
      const d = o.dependency || {};
      return [
        o.a,
        o.b,
        o.c,
        o.d,
        o.shape,
        o.polygon,
        o.owner,
        o.sourceObject,
        ...(o.points || []),
        d.point,
        d.center,
        d.line,
        d.object,
        d.source,
        d.from,
        d.to,
        d.a,
        d.b,
        d.circle,
        d.curve,
        d.result,
        ...(d.points || []),
        ...(d.objects || []),
        ...(d.circles || []),
      ].includes(id) || o.inverseDomain?.source === id ||
        o.inverseDomain?.circle === id || o.mappedDomain?.source === id;
    };
    const specialCircles = new Map(),
      specialLines = new Map(),
      omittedHelpers = new Set();
    for (const o of allObjects) {
      if (
        o.type !== "circle" || o.inverseDomain || o.mappedDomain ||
        o.sourceObject
      ) continue;
      const edge = byId.get(o.b), center = byId.get(o.a);
      let helper = null, tag = null;
      if (
        edge?.hidden && edge.dependency?.type === "offset" &&
        edge.dependency.center === o.a
      ) {
        helper = edge;
        tag = "CircleWDR";
      } else if (
        center?.hidden && center.dependency?.type === "circumcenter" &&
        center.dependency.points?.[0] === o.b
      ) {
        helper = center;
        tag = "Circle3P";
      }
      if (
        helper &&
        !allObjects.some((other) =>
          other.id !== o.id && other.id !== helper.id &&
          references(other, helper.id)
        )
      ) {
        specialCircles.set(o.id, { tag, helper });
        omittedHelpers.add(helper.id);
      }
    }
    for (const o of allObjects) {
      if (
        o.type !== "line" || o.inverseDomain || o.mappedDomain || o.sourceObject
      ) continue;
      const a = byId.get(o.a), b = byId.get(o.b), d = b?.dependency;
      let helpers = [], tag = null, parents = [];
      if (b?.hidden && d?.type === "direction" && d.point === o.a) {
        helpers = [b];
        tag = d.perpendicular ? "Perpendicular" : "ParallelLine";
        parents = [d.point, d.line];
      } else if (
        a?.hidden && b?.hidden && a.dependency?.type === "bisector" &&
        d?.type === "bisector" && !a.dependency.direction && d.direction &&
        JSON.stringify(a.dependency.points) === JSON.stringify(d.points)
      ) {
        helpers = [a, b];
        tag = "PerpBisector";
        parents = d.points;
      }
      if (
        helpers.length &&
        helpers.every((helper) =>
          !allObjects.some((other) =>
            other.id !== o.id && !helpers.includes(other) &&
            references(other, helper.id)
          )
        )
      ) {
        specialLines.set(o.id, { tag, parents });
        for (const helper of helpers) omittedHelpers.add(helper.id);
      }
    }
    const objects = allObjects.filter((o) =>
      !o.nativeStructural && !omittedHelpers.has(o.id)
    );
    const map = new Map(objects.map((o, i) => [o.id, i + 6]));
    const canonicalIds = new Set();
    for (const o of allObjects.filter((item) => item.nativeStructural)) {
      if (!o.hidden) {
        fail("Cannot export original format: invalid coordinate system");
      }
      if (o.nativeStructural === "helper") continue;
      const a = byId.get(o.a), b = byId.get(o.b);
      if (o.nativeStructural === "origin" && o.x === 0 && o.y === 0) {
        map.set(o.id, 1);
      } else if (
        o.nativeStructural === "axisX" && a && b && a.y === 0 && b.y === 0 &&
        a.x !== b.x
      ) map.set(o.id, 2);
      else if (
        o.nativeStructural === "axisY" && a && b && a.x === 0 && b.x === 0 &&
        a.y !== b.y
      ) map.set(o.id, 3);
      else if (o.nativeStructural === "unityX" && o.x === scale && o.y === 0) {
        map.set(o.id, 4);
      } else if (
        o.nativeStructural === "unityY" && o.x === 0 && o.y === -scale
      ) map.set(o.id, 5);
      else fail("Cannot export original format: unsupported coordinate system");
      const canonicalId = map.get(o.id);
      if (canonicalIds.has(canonicalId)) {
        fail(
          "Cannot export original format: duplicate coordinate system object",
        );
      }
      canonicalIds.add(canonicalId);
    }
    const unsupported = new Set();
    if (doc.lastTransform) unsupported.add("last transformation");
    for (const o of objects) {
      if (
        o.hidden || o.retainedForDependencies || o.mappedDomain ||
        o.inverseDomain || o.sourceObject || o.invalid
      ) unsupported.add(o.type);
      if (o.type === "point") {
        if (
          o.dependency &&
          !["midpoint", "intersection", "onshape"].includes(o.dependency.type)
        ) unsupported.add("point (" + o.dependency.type + ")");
        if (o.fixed) unsupported.add("fixed point");
        if (
          o.dependency?.type === "intersection" &&
          (!o.dependency.objects.every((id) => byId.get(id)?.type === "line") ||
            o.dependency.branch !== 0)
        ) unsupported.add("intersection");
      } else if (!tags[o.type]) unsupported.add(o.type);
      if (
        (o.type === "point" ? o.label : o.lineName) &&
        /<\/?[a-z][^>]*>/i.test(o.type === "point" ? o.label : o.lineName)
      ) unsupported.add("formatted name");
      if (o.lineWidth !== undefined && !Number.isInteger(o.lineWidth)) {
        unsupported.add("fractional line width");
      }
    }
    if (unsupported.size) {
      fail(
        "Cannot export original format: unsupported " +
          [...unsupported].join(", "),
      );
    }
    function ref(id) {
      if (!map.has(id)) fail("Cannot export original format: missing parent");
      return map.get(id);
    }
    function point(id) {
      const p = byId.get(id);
      if (!p || p.type !== "point") {
        fail("Cannot export original format: invalid point");
      }
      return p;
    }
    function pos(p) {
      return `x="${p.x / scale}" y="${-p.y / scale}"`;
    }
    function appearance(o) {
      const color = colorToNative(o.color || defaultColor(o));
      const style = styles.indexOf(o.lineStyle || "solid");
      if (style < 0) {
        fail("Cannot export original format: unsupported line style");
      }
      return `<appearance color="${color}"${
        o.userHidden ? ' visible="false"' : ""
      }${style ? ' pen_style="' + style + '"' : ""}${
        o.lineWidth !== undefined ? ' line_width="' + o.lineWidth + '"' : ""
      }/>`;
    }
    const x = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<dg:drawing xmlns:dg="${namespace}">`,
      '<header><created prog_name="EUKLID DynaGeo" prog_version="4.0.0.257"/><edited prog_name="EUKLID DynaGeo" prog_version="4.0.0.257"/></header>',
      '<windowdata><log_window xmin="-10" xmax="10" ymin="-7.5" ymax="7.5"/><scr_window width="800" height="600"/><startfont fontname="Arial" fontsize="12"/></windowdata><objlist>',
      '<Origin id="1" name="O" cosys_type="1"><appearance visible="false"/><position x="0" y="0"/></Origin>',
      '<Axis id="2" name="xa" label="x"><appearance color="$00C0C0C0"/><parents>1</parents><position x1="0" y1="0" x2="1" y2="0"/></Axis>',
      '<Axis id="3" name="ya" label="y"><appearance color="$00C0C0C0"/><parents>1</parents><position x1="0" y1="0" x2="0" y2="1"/></Axis>',
      '<UnityPoint id="4" name="X_1"><appearance visible="false"/><parents>2</parents><position x="1" y="0"/></UnityPoint>',
      '<UnityPoint id="5" name="Y_1"><appearance visible="false"/><parents>3</parents><position x="0" y="1"/></UnityPoint>',
    ];
    const labels = [], usedNames = new Set(["o", "xa", "ya", "x_1", "y_1"]);
    function uniqueName(proposed, id) {
      let name = /^[A-Za-z_][A-Za-z_0-9]*$/.test(proposed || "")
        ? proposed
        : "DGW_" + id;
      let suffix = 0;
      while (usedNames.has(name.toLowerCase())) {
        name = "DGW_" + id + "_" + ++suffix;
      }
      usedNames.add(name.toLowerCase());
      return name;
    }
    for (const o of objects) {
      const id = ref(o.id),
        name = uniqueName(
          o.type === "point" ? (o.label || o.nativeName) : o.label,
          id,
        );
      let tag, ps = [], body = "";
      if (o.type === "point") {
        const dep = o.dependency;
        tag = !dep || dep.type === "onshape"
          ? "Point"
          : dep.type === "midpoint"
          ? "MidPoint"
          : "PointLXL";
        ps = !dep
          ? []
          : dep.type === "onshape"
          ? [dep.object]
          : dep.type === "midpoint"
          ? dep.points
          : dep.objects;
        body = `<position ${pos(o)}/>`;
      } else {
        const special = specialCircles.get(o.id);
        const specialLine = specialLines.get(o.id);
        tag = special?.tag || specialLine?.tag || tags[o.type];
        ps = specialLine
          ? specialLine.parents
          : o.type === "polygon"
          ? o.points
          : special?.tag === "CircleWDR"
          ? [o.a]
          : special?.tag === "Circle3P"
          ? special.helper.dependency.points
          : [o.a, o.b];
        if (o.type === "polygon") {
          body = '<position x1="0" y1="0" x2="0" y2="0"/>';
        } else {
          const a = point(o.a), b = point(o.b);
          body = `<position x1="${a.x / scale}" y1="${-a.y / scale}" x2="${
            b.x / scale
          }" y2="${-b.y / scale}"/>`;
          if (special?.tag === "CircleWDR") {
            body += `<radius r_term="${
              special.helper.dependency.radius / scale
            }"/>`;
          } else if (o.type === "circle") {
            body += `<radius>${
              Math.hypot(a.x - b.x, a.y - b.y) / scale
            }</radius>`;
          }
        }
      }
      x.push(
        `<${tag} id="${id}" name="${xmlEscape(name)}">${appearance(o)}${
          ps.length ? "<parents>" + ps.map(ref).join(";") + "</parents>" : ""
        }${body}</${tag}>`,
      );
      const visibleName = o.type === "point" ? o.label : o.lineName;
      if (visibleName) {
        labels.push({
          parent: id,
          name: visibleName,
          x: o.type === "point" ? o.x / scale : 0,
          y: o.type === "point" ? -o.y / scale : 0,
          hidden: !!o.userHidden,
        });
      }
    }
    let labelId = objects.length + 6;
    for (const item of labels) {
      x.push(
        `<ObjectName id="${labelId}" name="${
          uniqueName("DGWName" + labelId, labelId++)
        }">${
          item.hidden ? '<appearance visible="false"/>' : ""
        }<parents>${item.parent}</parents><position x="${item.x}" y="${item.y}" width="0" height="0"/><text>${
          xmlEscape(item.name)
        }</text></ObjectName>`,
      );
    }
    x.push("</objlist></dg:drawing>");
    return x.join("\n");
  }
  root.DynaGeoNative = { parseXML, readFile, writeXML };
  if (typeof module !== "undefined") module.exports = root.DynaGeoNative;
})(typeof globalThis === "object" ? globalThis : this);

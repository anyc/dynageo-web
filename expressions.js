// Evaluate arithmetic expressions without executing JavaScript from a drawing.
(function (root) {
  function evaluate(source, variables = {}) {
    const tokens = source.match(
      /(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|\*\*|[^\s]/gi,
    ) || [];
    let i = 0;
    function primary() {
      const token = tokens[i++];
      if (token === "+") return primary();
      if (token === "-") return -primary();
      if (token === "(") {
        const n = expression();
        if (tokens[i++] !== ")") throw Error("Missing closing parenthesis");
        return n;
      }
      if (token && /^(?:\d|\.)/.test(token)) return Number(token);
      if (token && /^[a-z_]/i.test(token)) {
        if (tokens[i] === "(") {
          i++;
          const n = expression();
          if (tokens[i++] !== ")") throw Error("Missing closing parenthesis");
          const fn = {
            sin: Math.sin,
            cos: Math.cos,
            tan: Math.tan,
            sqrt: Math.sqrt,
            abs: Math.abs,
            log: Math.log,
            exp: Math.exp,
          }[token.toLowerCase()];
          if (!fn) throw Error("Unknown function");
          return fn(n);
        }
        const key = Object.keys(variables).find((k) =>
          k.toLowerCase() === token.toLowerCase()
        );
        if (key !== undefined) return variables[key];
        if (token.toLowerCase() === "pi") return Math.PI;
        if (token.toLowerCase() === "e") return Math.E;
        throw Error("Unknown value: " + token);
      }
      throw Error("Expected a value");
    }
    function power() {
      let n = primary();
      if (tokens[i] === "^" || tokens[i] === "**") {
        i++;
        n = n ** power();
      }
      return n;
    }
    function product() {
      let n = power();
      while (tokens[i] === "*" || tokens[i] === "/") {
        const op = tokens[i++], v = power();
        n = op === "*" ? n * v : n / v;
      }
      return n;
    }
    function expression() {
      let n = product();
      while (tokens[i] === "+" || tokens[i] === "-") {
        const op = tokens[i++], v = product();
        n = op === "+" ? n + v : n - v;
      }
      return n;
    }
    const result = expression();
    if (i !== tokens.length || !Number.isFinite(result)) {
      throw Error("Invalid expression");
    }
    return result;
  }
  root.DynaExpressions = { evaluate };
})(typeof globalThis === "object" ? globalThis : this);

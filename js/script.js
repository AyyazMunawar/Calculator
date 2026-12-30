/* ==========================================================================
   Project 10 — Calculator
   Behaviour for the neumorphic calculator in index.html.

   Contents
   1. State & DOM references
   2. Expression parser (tokenizer + shunting-yard, no eval)
   3. Result formatting
   4. Input handling (digits, operators, percent, decimal)
   5. Actions (clear, delete, equals)
   6. History (panel + localStorage + export)
   7. Theme, scientific mode & angle unit (toggles + localStorage)
   8. Copy result & toast feedback
   9. Event wiring (mouse, touch, keyboard)
  10. Init
   ========================================================================== */

"use strict";

/* --------------------------------------------------------------------------
   1. State & DOM references
   -------------------------------------------------------------------------- */

// The whole calculator state lives in one object, so it is easy to
// inspect and reset.
const state = {
  expression: "",      // what the user has typed, e.g. "125.5*5"
  justEvaluated: false, // true right after "=", so typing starts fresh
  hasError: false,      // true while an error message is on screen
  angleMode: "deg",     // "deg" | "rad" for sin/cos/tan
  scientific: false,    // scientific keypad visible?
};

// Guarded so the parser can also be loaded by Node for unit tests,
// where there is no DOM.
const els = typeof document === "undefined" ? {} : {
  display: document.getElementById("display"),
  displayBox: document.getElementById("displayBox"),
  historyLine: document.getElementById("historyLine"),
  historyPanel: document.getElementById("historyPanel"),
  historyList: document.getElementById("historyList"),
  historyEmpty: document.getElementById("historyEmpty"),
  historyToggle: document.getElementById("historyToggle"),
  historyClear: document.getElementById("historyClear"),
  historyExport: document.getElementById("historyExport"),
  themeToggle: document.getElementById("themeToggle"),
  scientificToggle: document.getElementById("scientificToggle"),
  scientificKeypad: document.getElementById("scientificKeypad"),
  angleToggle: document.getElementById("angleToggle"),
  copyButton: document.getElementById("copyButton"),
  toast: document.getElementById("toast"),
  calculator: document.querySelector(".calculator"),
};

const OPERATORS = ["+", "-", "*", "/", "^"];
const HISTORY_STORAGE_KEY = "calculator-history";
const THEME_STORAGE_KEY = "calculator-theme";
const HISTORY_LIMIT = 30;
const SCIENTIFIC_STORAGE_KEY = "calculator-scientific";
const ANGLE_STORAGE_KEY = "calculator-angle-mode";
const FUNCTIONS = ["sin", "cos", "tan", "log", "ln", "sqrt"];

/** Paint the current state into the display. */
function render() {
  // Results get thousand separators (1,234,567); typed expressions stay raw
  // so editing them never has to fight the commas.
  const text =
    state.expression === ""
      ? "0"
      : state.justEvaluated && !state.hasError
        ? formatWithSeparators(state.expression)
        : state.expression;
  els.display.textContent = text;
  els.displayBox.classList.toggle("display--error", state.hasError);
  // Shrink long values instead of clipping them.
  els.display.classList.toggle("display__value--long", text.length > 12);
  els.display.classList.toggle("display__value--xlong", text.length > 18);
}

const lastChar = () => state.expression.slice(-1);
const isOperator = (char) => OPERATORS.includes(char);

/** The number currently being typed (text after the last operator). */
function currentNumber() {
  const match = state.expression.match(/(\d*\.?\d*)$/);
  return match ? match[0] : "";
}


/* --------------------------------------------------------------------------
   2. Expression parser
   A tiny hand-written evaluator: tokenize -> shunting-yard -> RPN.
   Using eval() would run arbitrary code, so we parse the maths ourselves.
   Supports + - * / ^, postfix %, unary minus, brackets, functions
   (sin/cos/tan/log/ln/√) and constants (π, e).
   -------------------------------------------------------------------------- */

/** Split "2*sin(30)+π" into number / operator / function / bracket tokens. */
function tokenize(expression) {
  const tokens = [];
  let i = 0;

  while (i < expression.length) {
    const char = expression[i];

    if (/[0-9.]/.test(char)) {
      let text = "";
      while (i < expression.length && /[0-9.]/.test(expression[i])) {
        text += expression[i++];
      }
      // Scientific notation from a previous result, e.g. 1.5e+21.
      if (
        (expression[i] === "e" || expression[i] === "E") &&
        /[0-9+-]/.test(expression[i + 1] || "")
      ) {
        text += expression[i++];
        if (expression[i] === "+" || expression[i] === "-") text += expression[i++];
        while (i < expression.length && /[0-9]/.test(expression[i])) {
          text += expression[i++];
        }
      }
      if ((text.match(/\./g) || []).length > 1) throw new Error("Invalid number");
      const value = parseFloat(text);
      if (Number.isNaN(value)) throw new Error("Invalid number");
      tokens.push({ type: "number", value });
    } else if (char === "π") {
      tokens.push({ type: "number", value: Math.PI });
      i++;
    } else if (char === "√") {
      tokens.push({ type: "function", value: "sqrt" });
      i++;
    } else if (/[a-z]/.test(char)) {
      let name = "";
      while (i < expression.length && /[a-z]/.test(expression[i])) {
        name += expression[i++];
      }
      if (name === "e") {
        tokens.push({ type: "number", value: Math.E });
      } else if (name === "pi") {
        tokens.push({ type: "number", value: Math.PI });
      } else if (FUNCTIONS.includes(name)) {
        tokens.push({ type: "function", value: name });
      } else {
        throw new Error("Invalid character");
      }
    } else if ("+-*/%^".includes(char)) {
      tokens.push({ type: "operator", value: char });
      i++;
    } else if (char === "(" || char === ")") {
      tokens.push({ type: "bracket", value: char });
      i++;
    } else if (char === " ") {
      i++;
    } else {
      throw new Error("Invalid character");
    }
  }

  return tokens;
}

/** Insert implicit multiplication: 2π, 2(3+4), (2)(3), 3sin(30), 50%2. */
function withImplicitMultiplication(tokens) {
  const result = [];
  const endsValue = (t) =>
    t && (t.type === "number" || t.value === ")" || t.value === "%");
  const startsValue = (t) =>
    t && (t.type === "number" || t.type === "function" || t.value === "(");

  for (const token of tokens) {
    if (endsValue(result[result.length - 1]) && startsValue(token)) {
      result.push({ type: "operator", value: "*" });
    }
    result.push(token);
  }
  return result;
}

/** Apply a scientific function, honouring the DEG/RAD angle mode. */
function applyFunction(name, value, angleMode) {
  const toRadians = angleMode === "deg" ? (value * Math.PI) / 180 : value;
  switch (name) {
    case "sin": return Math.sin(toRadians);
    case "cos": return Math.cos(toRadians);
    case "tan": return Math.tan(toRadians);
    case "log":
      if (value <= 0) throw new Error("Invalid input");
      return Math.log10(value);
    case "ln":
      if (value <= 0) throw new Error("Invalid input");
      return Math.log(value);
    case "sqrt":
      if (value < 0) throw new Error("Invalid input");
      return Math.sqrt(value);
    default:
      throw new Error("Invalid expression");
  }
}

/**
 * Evaluate an expression string and return a number. Throws on bad input.
 * Supports + - * / ^ (right-associative), postfix %, unary minus,
 * brackets, sin/cos/tan/log/ln/√, constants π and e, and implicit
 * multiplication (2π, 3(4+1)). angleMode is "deg" (default) or "rad".
 */
function evaluate(expression, angleMode = "deg") {
  const tokens = withImplicitMultiplication(tokenize(expression));
  if (tokens.length === 0) throw new Error("Empty expression");

  // --- Shunting-yard: infix tokens -> Reverse Polish Notation (RPN) ---
  const precedence = { "+": 1, "-": 1, "*": 2, "/": 2, "u-": 3, "^": 4 };
  const rightAssociative = new Set(["^"]);
  const output = [];
  const operatorStack = []; // operators, functions and "(" markers
  let previous = null;

  const top = () => operatorStack[operatorStack.length - 1];

  for (const token of tokens) {
    if (token.type === "number") {
      output.push(token);
    } else if (token.type === "function") {
      operatorStack.push(token);
    } else if (token.value === "%") {
      // Percent is postfix (200*10%): it applies to the value before it.
      output.push(token);
    } else if (token.value === "(") {
      operatorStack.push(token);
    } else if (token.value === ")") {
      let foundOpen = false;
      while (operatorStack.length > 0) {
        if (top().value === "(") { foundOpen = true; break; }
        output.push(operatorStack.pop());
      }
      if (!foundOpen) throw new Error("Invalid expression");
      operatorStack.pop(); // discard "("
      if (top() && top().type === "function") output.push(operatorStack.pop());
    } else {
      let operator = token.value;

      // A "-" at the start, or right after an operator/bracket, is a sign.
      const isUnary =
        operator === "-" &&
        (previous === null ||
          previous.value === "(" ||
          (previous.type === "operator" && previous.value !== "%"));
      if (isUnary) operator = "u-";

      // Prefix unary minus never pops: 2^-2 must keep ^ waiting for -2.
      if (operator !== "u-") {
        while (
          operatorStack.length > 0 &&
          top().type === "operator" &&
          (precedence[top().value] > precedence[operator] ||
            (precedence[top().value] === precedence[operator] &&
              !rightAssociative.has(operator)))
        ) {
          output.push(operatorStack.pop());
        }
      }
      operatorStack.push({ type: "operator", value: operator });
    }
    previous = token;
  }

  while (operatorStack.length > 0) {
    const item = operatorStack.pop();
    if (item.value === "(") throw new Error("Invalid expression");
    output.push(item);
  }

  // --- Walk the RPN with a value stack ---
  const values = [];

  for (const item of output) {
    if (item.type === "number") {
      values.push(item.value);
      continue;
    }
    if (item.type === "function") {
      if (values.length < 1) throw new Error("Invalid expression");
      values.push(applyFunction(item.value, values.pop(), angleMode));
      continue;
    }

    if (item.value === "%") {
      if (values.length < 1) throw new Error("Invalid expression");
      values.push(values.pop() / 100);
    } else if (item.value === "u-") {
      if (values.length < 1) throw new Error("Invalid expression");
      values.push(-values.pop());
    } else {
      if (values.length < 2) throw new Error("Invalid expression");
      const b = values.pop();
      const a = values.pop();

      switch (item.value) {
        case "+": values.push(a + b); break;
        case "-": values.push(a - b); break;
        case "*": values.push(a * b); break;
        case "/":
          if (b === 0) throw new Error("Cannot divide by 0");
          values.push(a / b);
          break;
        case "^": values.push(Math.pow(a, b)); break;
        default:
          throw new Error("Invalid expression");
      }
    }
  }

  if (values.length !== 1 || !Number.isFinite(values[0])) {
    throw new Error("Invalid expression");
  }
  return values[0];
}


/* --------------------------------------------------------------------------
   3. Result formatting
   Hide floating-point noise (0.1 + 0.2 = 0.30000000000000004) and keep
   very long results readable.
   -------------------------------------------------------------------------- */
function formatResult(number) {
  if (Object.is(number, -0)) number = 0;

  const rounded = Math.round(number * 1e10) / 1e10;
  let text = String(rounded);

  if (text.length > 14) {
    text = String(parseFloat(rounded.toPrecision(12)));
  }
  return text;
}

/** "1234567.89" -> "1,234,567.89" for display only (never stored). */
function formatWithSeparators(text) {
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text; // leave e-notation alone
  const [integer, fraction] = text.split(".");
  const sign = integer.startsWith("-") ? "-" : "";
  const digits = sign ? integer.slice(1) : integer;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return sign + grouped + (fraction ? `.${fraction}` : "");
}


/* --------------------------------------------------------------------------
   4. Input handling
   One entry point for every key press (button or keyboard), so the rules
   for building a valid expression live in exactly one place.
   -------------------------------------------------------------------------- */
const FUNCTION_INPUTS = ["sin(", "cos(", "tan(", "log(", "ln(", "√("];
const isFunctionInput = (value) => FUNCTION_INPUTS.includes(value);
const isConstantInput = (value) => value === "π" || value === "e";
/** True when the expression ends with a complete value (number, ), %, π, e). */
const endsWithValue = () =>
  /[0-9.)%πe]$/.test(state.expression) && !state.expression.endsWith("e+");

function input(value) {
  // Typing after an error starts from a clean slate.
  if (state.hasError) {
    state.expression = "";
    state.hasError = false;
  }

  // Right after "=": a digit/function/constant/bracket starts a new
  // calculation, an operator continues from the result.
  if (state.justEvaluated) {
    if (/[0-9.]/.test(value) || isFunctionInput(value) ||
        isConstantInput(value) || value === "(") {
      state.expression = "";
    }
    state.justEvaluated = false;
  }

  if (/[0-9]/.test(value)) {
    inputDigit(value);
  } else if (value === ".") {
    inputDecimalPoint();
  } else if (value === "%") {
    inputPercent();
  } else if (value === "^2") {
    if (endsWithValue()) state.expression += "^2";
  } else if (isFunctionInput(value) || isConstantInput(value) || value === "(") {
    // Implicit multiplication: 2π, 3sin(30), 2(3+4).
    if (endsWithValue()) state.expression += "*";
    state.expression += value;
  } else if (value === ")") {
    inputCloseBracket();
  } else if (isOperator(value)) {
    inputOperator(value);
  }

  render();
}

function inputCloseBracket() {
  const open = (state.expression.match(/\(/g) || []).length;
  const closed = (state.expression.match(/\)/g) || []).length;
  if (open > closed && endsWithValue()) state.expression += ")";
}

function inputDigit(digit) {
  // "50%2" / ")2" / "π2": implicit multiplication.
  if (lastChar() === "%" || lastChar() === ")" ||
      lastChar() === "π" || lastChar() === "e") {
    state.expression += "*";
  }
  state.expression += digit;
}

function inputDecimalPoint() {
  const number = currentNumber();
  if (number.includes(".")) return; // one decimal point per number
  if (number === "") state.expression += "0"; // ".5" becomes "0.5"
  state.expression += ".";
}

function inputPercent() {
  if (!endsWithValue() || lastChar() === "%") return;
  state.expression += "%";
}

function inputOperator(operator) {
  if (lastChar() === "(") {
    if (operator === "-") state.expression += "-";
    return;
  }
  if (state.expression === "") {
    if (operator === "-") state.expression = "-"; // start with a negative
    return;
  }

  if (!isOperator(lastChar())) {
    state.expression += operator;
    return;
  }

  // The expression already ends with an operator.
  // Allow a negative number after * / ^ (5*-3, 2^-2); otherwise the new
  // operator replaces the old one (5+ then * becomes 5*).
  if (operator === "-" && ["*", "/", "^"].includes(lastChar())) {
    state.expression += "-";
  } else {
    state.expression = state.expression.slice(0, -1) + operator;
    // Collapse "5*-" followed by "+" into "5+".
    if (isOperator(state.expression.slice(-2, -1))) {
      state.expression = state.expression.slice(0, -2) + operator;
    }
  }
}


/* --------------------------------------------------------------------------
   5. Actions: clear, delete, equals
   -------------------------------------------------------------------------- */
function clearAll() {
  state.expression = "";
  state.justEvaluated = false;
  state.hasError = false;
  els.historyLine.textContent = "";
  render();
}

function deleteLast() {
  if (state.hasError) {
    clearAll();
    return;
  }
  // Delete a whole function token ("sin(") in one press, else one char.
  const fn = FUNCTION_INPUTS.find((name) => state.expression.endsWith(name));
  state.expression = state.expression.slice(0, fn ? -fn.length : -1);
  state.justEvaluated = false;
  render();
}

function equals() {
  if (state.expression === "" || state.hasError) return;

  // Ignore trailing operators/open brackets: "5+" evaluates as "5".
  let expression = state.expression;
  while (
    expression &&
    (isOperator(expression.slice(-1)) || expression.endsWith("("))
  ) {
    expression = expression.slice(0, -1);
  }
  if (!expression) return;

  // Auto-close brackets the user left open: "sin(30" means "sin(30)".
  const unclosed =
    (expression.match(/\(/g) || []).length -
    (expression.match(/\)/g) || []).length;
  if (unclosed > 0) expression += ")".repeat(unclosed);

  els.historyLine.textContent = `${expression} =`;

  try {
    const result = formatResult(evaluate(expression, state.angleMode));
    addToHistory(expression, result);
    state.expression = result;
    state.justEvaluated = true;
    state.hasError = false;
  } catch (error) {
    state.expression =
      error.message === "Cannot divide by 0"
        ? "Cannot divide by 0"
        : error.message === "Invalid input"
          ? "Invalid input"
          : "Error";
    state.hasError = true;
    state.justEvaluated = false;
  }

  render();
}


/** +/− key: flip the sign of the current entry / whole expression. */
function negate() {
  if (state.hasError || state.expression === "") return;
  state.justEvaluated = false;
  if (state.expression.startsWith("-(") && state.expression.endsWith(")")) {
    state.expression = state.expression.slice(2, -1);
  } else if (/^-?[0-9.]+$/.test(state.expression)) {
    state.expression = state.expression.startsWith("-")
      ? state.expression.slice(1)
      : `-${state.expression}`;
  } else {
    state.expression = `-(${state.expression})`;
  }
  render();
}

/** 1/x key: wrap the current expression as its reciprocal. */
function reciprocal() {
  if (state.hasError || state.expression === "") return;
  state.justEvaluated = false;
  state.expression = `1/(${state.expression})`;
  render();
}


/* --------------------------------------------------------------------------
   6. History
   Past calculations are kept in memory + localStorage, newest first.
   Clicking an entry puts its result back into the display.
   -------------------------------------------------------------------------- */
let historyEntries = loadHistory();

function loadHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return []; // corrupted or unavailable storage: start empty
  }
}

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(historyEntries));
  } catch {
    // Storage full/blocked: history still works for this session.
  }
}

function addToHistory(expression, result) {
  historyEntries.unshift({ expression, result });
  historyEntries = historyEntries.slice(0, HISTORY_LIMIT);
  saveHistory();
  renderHistory();
}

function renderHistory() {
  els.historyList.replaceChildren();
  els.historyEmpty.hidden = historyEntries.length > 0;

  for (const entry of historyEntries) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.className = "history-panel__item";
    button.type = "button";
    button.title = "Use this result";

    const expression = document.createElement("span");
    expression.className = "history-panel__expression";
    expression.textContent = `${entry.expression} =`;

    const result = document.createElement("span");
    result.className = "history-panel__result";
    result.textContent = formatWithSeparators(entry.result);

    button.append(expression, result);
    button.addEventListener("click", () => {
      state.expression = entry.result;
      state.justEvaluated = true;
      state.hasError = false;
      els.historyLine.textContent = `${entry.expression} =`;
      render();
    });

    item.append(button);
    els.historyList.append(item);
  }
}

function toggleHistoryPanel() {
  const willOpen = els.historyPanel.hidden;
  els.historyPanel.hidden = !willOpen;
  els.historyToggle.setAttribute("aria-expanded", String(willOpen));
  els.historyToggle.setAttribute(
    "aria-label",
    willOpen ? "Hide calculation history" : "Show calculation history"
  );
}

function clearHistory() {
  historyEntries = [];
  saveHistory();
  renderHistory();
  showToast("History cleared");
}

/** Download the history as a plain-text file, oldest first. */
function exportHistory() {
  if (historyEntries.length === 0) {
    showToast("No history to export");
    return;
  }
  const lines = [...historyEntries]
    .reverse()
    .map((entry) => `${entry.expression} = ${entry.result}`);
  const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "calculator-history.txt";
  link.click();
  URL.revokeObjectURL(url);
  showToast("History exported");
}


/* --------------------------------------------------------------------------
   7. Theme
   The theme is a data attribute on <html>; CSS variables do the rest.
   The choice is remembered in localStorage.
   -------------------------------------------------------------------------- */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const isDark = theme === "dark";
  els.themeToggle.setAttribute("aria-pressed", String(isDark));
  els.themeToggle.setAttribute(
    "aria-label",
    isDark ? "Switch to light theme" : "Switch to dark theme"
  );
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore: theme just won't persist.
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    saved = null;
  }
  // First visit: follow the operating system preference.
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved === "dark" || saved === "light" ? saved : prefersDark ? "dark" : "light");
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
}

function applyScientific(on) {
  state.scientific = on;
  els.scientificKeypad.hidden = !on;
  els.calculator.classList.toggle("calculator--scientific", on);
  els.scientificToggle.setAttribute("aria-expanded", String(on));
  els.scientificToggle.setAttribute(
    "aria-label",
    on ? "Hide scientific keys" : "Show scientific keys"
  );
  try {
    localStorage.setItem(SCIENTIFIC_STORAGE_KEY, on ? "1" : "0");
  } catch { /* preference just won't persist */ }
}

function applyAngleMode(mode) {
  state.angleMode = mode;
  const isRad = mode === "rad";
  els.angleToggle.textContent = isRad ? "RAD" : "DEG";
  els.angleToggle.setAttribute("aria-pressed", String(isRad));
  els.angleToggle.setAttribute(
    "aria-label",
    isRad
      ? "Angle unit: radians. Switch to degrees"
      : "Angle unit: degrees. Switch to radians"
  );
  try {
    localStorage.setItem(ANGLE_STORAGE_KEY, mode);
  } catch { /* preference just won't persist */ }
}

function initPreferences() {
  let scientific = false;
  let angleMode = "deg";
  try {
    scientific = localStorage.getItem(SCIENTIFIC_STORAGE_KEY) === "1";
    if (localStorage.getItem(ANGLE_STORAGE_KEY) === "rad") angleMode = "rad";
  } catch { /* defaults stand */ }
  applyScientific(scientific);
  applyAngleMode(angleMode);
}


/* --------------------------------------------------------------------------
   8. Copy result & toast feedback
   -------------------------------------------------------------------------- */
let toastTimer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  els.toast.classList.add("toast--visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove("toast--visible");
    els.toast.hidden = true;
  }, 1600);
}

async function copyResult() {
  const value = state.hasError || state.expression === "" ? "0" : state.expression;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    // Clipboard API needs a secure context; fall back to a temp textarea.
    const area = document.createElement("textarea");
    area.value = value;
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  els.copyButton.classList.add("is-copied");
  setTimeout(() => els.copyButton.classList.remove("is-copied"), 1200);
  showToast(`Copied ${formatWithSeparators(value)}`);
}


/* --------------------------------------------------------------------------
   9. Event wiring
   Buttons carry data-value (typed characters) or data-action (commands),
   so one delegated listener handles the whole keypad.
   -------------------------------------------------------------------------- */
function handleAction(action) {
  if (action === "clear") clearAll();
  else if (action === "delete") deleteLast();
  else if (action === "equals") equals();
  else if (action === "negate") negate();
  else if (action === "reciprocal") reciprocal();
}

function initEvents() {
  for (const keypad of document.querySelectorAll(".keypad")) {
    keypad.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button || button.id === "angleToggle") return;

      const { action, value } = button.dataset;
      if (action) handleAction(action);
      else if (value) input(value);
    });
  }

  els.historyToggle.addEventListener("click", toggleHistoryPanel);
  els.historyClear.addEventListener("click", clearHistory);
  els.historyExport.addEventListener("click", exportHistory);
  els.themeToggle.addEventListener("click", toggleTheme);
  els.scientificToggle.addEventListener("click", () =>
    applyScientific(!state.scientific)
  );
  els.angleToggle.addEventListener("click", () => {
    applyAngleMode(state.angleMode === "deg" ? "rad" : "deg");
    showToast(state.angleMode === "deg" ? "Degrees" : "Radians");
  });
  els.copyButton.addEventListener("click", copyResult);
  els.displayBox.addEventListener("click", copyResult);
  els.displayBox.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      copyResult();
    }
  });

  document.addEventListener("keydown", handleKeyboard);
}

/** Map physical keyboard keys onto the same actions as the buttons. */
function handleKeyboard(event) {
  const key = event.key;
  let button = null;

  if (/^[0-9.]$/.test(key) || "+-*/%^()".includes(key)) {
    input(key);
    button = document.querySelector(`[data-value="${key}"]`);
  } else if (key === "Enter" || key === "=") {
    event.preventDefault();
    equals();
    button = document.querySelector('[data-action="equals"]');
  } else if (key === "Escape") {
    clearAll();
    button = document.querySelector('[data-action="clear"]');
  } else if (key === "Backspace") {
    event.preventDefault();
    deleteLast();
    button = document.querySelector('[data-action="delete"]');
  }

  // Flash the matching on-screen key so keyboard use feels connected.
  if (button) {
    button.classList.add("key--pressed");
    setTimeout(() => button.classList.remove("key--pressed"), 130);
  }
}


/* --------------------------------------------------------------------------
  10. Init
   -------------------------------------------------------------------------- */
if (typeof document !== "undefined") {
  initTheme();
  initPreferences();
  initEvents();
  renderHistory();
  render();
}

// Allow the parser to be unit-tested from Node (tests/calculator.test.js).
// In the browser `module` is undefined, so this block is skipped.
if (typeof module !== "undefined" && module.exports) {
  module.exports = { tokenize, evaluate, formatResult, formatWithSeparators };
}

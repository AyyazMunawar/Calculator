/* ==========================================================================
   Project 10 — Calculator
   Behaviour for the neumorphic calculator in index.html.

   Contents
   1. State & DOM references
   2. Expression parser (tokenizer + shunting-yard, no eval)
   3. Result formatting
   4. Input handling (digits, operators, percent, decimal)
   5. Actions (clear, delete, equals)
   6. History (panel + localStorage)
   7. Theme (light / dark toggle + localStorage)
   8. Event wiring (mouse, touch, keyboard)
   9. Init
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
  themeToggle: document.getElementById("themeToggle"),
};

const OPERATORS = ["+", "-", "*", "/"];
const HISTORY_STORAGE_KEY = "calculator-history";
const THEME_STORAGE_KEY = "calculator-theme";
const HISTORY_LIMIT = 30;

/** Paint the current state into the display. */
function render() {
  els.display.textContent = state.expression === "" ? "0" : state.expression;
  els.displayBox.classList.toggle("display--error", state.hasError);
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
   Supports + - * /, postfix % (percent) and unary minus (e.g. 5*-3).
   -------------------------------------------------------------------------- */

/** Split "125.5*5" into [{number 125.5}, {operator *}, {number 5}]. */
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
      if ((text.match(/\./g) || []).length > 1) throw new Error("Invalid number");
      const value = parseFloat(text);
      if (Number.isNaN(value)) throw new Error("Invalid number");
      tokens.push({ type: "number", value });
    } else if ("+-*/%".includes(char)) {
      tokens.push({ type: "operator", value: char });
      i++;
    } else {
      throw new Error("Invalid character");
    }
  }

  return tokens;
}

/** Evaluate an expression string and return a number. Throws on bad input. */
function evaluate(expression) {
  const tokens = tokenize(expression);
  if (tokens.length === 0) throw new Error("Empty expression");

  // --- Shunting-yard: infix tokens -> Reverse Polish Notation (RPN) ---
  const precedence = { "+": 1, "-": 1, "*": 2, "/": 2, "u-": 3 }; // u- = unary minus
  const output = [];
  const operatorStack = [];
  let previous = null;

  for (const token of tokens) {
    if (token.type === "number") {
      output.push(token);
    } else if (token.value === "%") {
      // Percent is postfix (200*10%): it applies to the number before it,
      // so it can go straight to the output.
      output.push(token);
    } else {
      let operator = token.value;

      // A "-" at the start, or right after another operator, is a sign.
      const isUnary =
        operator === "-" &&
        (previous === null ||
          (previous.type === "operator" && previous.value !== "%"));
      if (isUnary) operator = "u-";

      while (
        operatorStack.length > 0 &&
        precedence[operatorStack[operatorStack.length - 1]] >= precedence[operator]
      ) {
        output.push({ type: "operator", value: operatorStack.pop() });
      }
      operatorStack.push(operator);
    }
    previous = token;
  }

  while (operatorStack.length > 0) {
    output.push({ type: "operator", value: operatorStack.pop() });
  }

  // --- Walk the RPN with a value stack ---
  const values = [];

  for (const item of output) {
    if (item.type === "number") {
      values.push(item.value);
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


/* --------------------------------------------------------------------------
   4. Input handling
   One entry point for every key press (button or keyboard), so the rules
   for building a valid expression live in exactly one place.
   -------------------------------------------------------------------------- */
function input(value) {
  // Typing after an error starts from a clean slate.
  if (state.hasError) {
    state.expression = "";
    state.hasError = false;
  }

  // Right after "=": a digit starts a new calculation,
  // an operator continues from the result.
  if (state.justEvaluated) {
    if (/[0-9.]/.test(value)) state.expression = "";
    state.justEvaluated = false;
  }

  if (/[0-9]/.test(value)) {
    inputDigit(value);
  } else if (value === ".") {
    inputDecimalPoint();
  } else if (value === "%") {
    inputPercent();
  } else if (isOperator(value)) {
    inputOperator(value);
  }

  render();
}

function inputDigit(digit) {
  // "50%2" means 50% of... nothing sensible; treat it as 50% * 2.
  if (lastChar() === "%") state.expression += "*";
  state.expression += digit;
}

function inputDecimalPoint() {
  const number = currentNumber();
  if (number.includes(".")) return; // one decimal point per number
  if (number === "") state.expression += "0"; // ".5" becomes "0.5"
  state.expression += ".";
}

function inputPercent() {
  if (state.expression === "" || isOperator(lastChar()) || lastChar() === "%") return;
  state.expression += "%";
}

function inputOperator(operator) {
  if (state.expression === "") {
    if (operator === "-") state.expression = "-"; // start with a negative
    return;
  }

  if (!isOperator(lastChar())) {
    state.expression += operator;
    return;
  }

  // The expression already ends with an operator.
  // Allow a negative number after * or / (5*-3); otherwise the new
  // operator replaces the old one (5+ then * becomes 5*).
  if (operator === "-" && (lastChar() === "*" || lastChar() === "/")) {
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
  state.expression = state.expression.slice(0, -1);
  state.justEvaluated = false;
  render();
}

function equals() {
  if (state.expression === "" || state.hasError) return;

  // Ignore a trailing operator: "5+" evaluates as "5".
  let expression = state.expression;
  while (expression && isOperator(expression.slice(-1))) {
    expression = expression.slice(0, -1);
  }
  if (!expression) return;

  els.historyLine.textContent = `${expression} =`;

  try {
    const result = formatResult(evaluate(expression));
    addToHistory(expression, result);
    state.expression = result;
    state.justEvaluated = true;
    state.hasError = false;
  } catch (error) {
    state.expression =
      error.message === "Cannot divide by 0" ? "Cannot divide by 0" : "Error";
    state.hasError = true;
    state.justEvaluated = false;
  }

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
    result.textContent = entry.result;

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


/* --------------------------------------------------------------------------
   8. Event wiring
   Buttons carry data-value (typed characters) or data-action (commands),
   so one delegated listener handles the whole keypad.
   -------------------------------------------------------------------------- */
function handleAction(action) {
  if (action === "clear") clearAll();
  else if (action === "delete") deleteLast();
  else if (action === "equals") equals();
}

function initEvents() {
  document.querySelector(".keypad").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    const { action, value } = button.dataset;
    if (action) handleAction(action);
    else if (value) input(value);
  });

  els.historyToggle.addEventListener("click", toggleHistoryPanel);
  els.historyClear.addEventListener("click", clearHistory);
  els.themeToggle.addEventListener("click", toggleTheme);

  document.addEventListener("keydown", handleKeyboard);
}

/** Map physical keyboard keys onto the same actions as the buttons. */
function handleKeyboard(event) {
  const key = event.key;
  let button = null;

  if (/^[0-9.]$/.test(key) || "+-*/%".includes(key)) {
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
   9. Init
   -------------------------------------------------------------------------- */
if (typeof document !== "undefined") {
  initTheme();
  initEvents();
  renderHistory();
  render();
}

// Allow the parser to be unit-tested from Node (tests/calculator.test.js).
// In the browser `module` is undefined, so this block is skipped.
if (typeof module !== "undefined" && module.exports) {
  module.exports = { tokenize, evaluate, formatResult };
}

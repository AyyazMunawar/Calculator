/* Unit tests for the calculator's expression parser.
   Run with:  node --test tests/calculator.test.js                                  */

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate, formatResult } = require("../js/script.js");

test("basic arithmetic", () => {
  assert.equal(evaluate("2+3"), 5);
  assert.equal(evaluate("10-4"), 6);
  assert.equal(evaluate("125.5*5"), 627.5);
  assert.equal(evaluate("20/4"), 5);
});

test("operator precedence", () => {
  assert.equal(evaluate("2+3*4"), 14);
  assert.equal(evaluate("10-2*3"), 4);
  assert.equal(evaluate("2*3+4*5"), 26);
});

test("percent is postfix", () => {
  assert.equal(evaluate("50%"), 0.5);
  assert.equal(evaluate("200*10%"), 20);
  assert.equal(evaluate("100+10%"), 100.1);
});

test("unary minus", () => {
  assert.equal(evaluate("-5+3"), -2);
  assert.equal(evaluate("5*-3"), -15);
  assert.equal(evaluate("5--3"), 8);
});

test("decimals", () => {
  assert.equal(formatResult(evaluate("0.1+0.2")), "0.3");
  assert.equal(evaluate("1.5+1.5"), 3);
});

test("errors", () => {
  assert.throws(() => evaluate("5/0"), /Cannot divide by 0/);
  assert.throws(() => evaluate(""), /Empty/);
  assert.throws(() => evaluate("1.2.3"), /Invalid number/);
  assert.throws(() => evaluate("5+"), /Invalid/);
});

test("formatResult cleans up noise", () => {
  assert.equal(formatResult(0.30000000000000004), "0.3");
  assert.equal(formatResult(-0), "0");
  assert.equal(formatResult(627.5), "627.5");
});

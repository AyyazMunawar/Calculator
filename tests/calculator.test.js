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

const { formatWithSeparators } = require("../js/script.js");
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test("power is right-associative", () => {
  assert.equal(evaluate("2^10"), 1024);
  assert.equal(evaluate("2^3^2"), 512);
  assert.equal(evaluate("-2^2"), -4);
  assert.equal(evaluate("2^-2"), 0.25);
  assert.equal(evaluate("9^0.5"), 3);
});

test("brackets and implicit multiplication", () => {
  assert.equal(evaluate("(2+3)*4"), 20);
  assert.equal(evaluate("2(3+4)"), 14);
  assert.equal(evaluate("(2)(3)"), 6);
  near(evaluate("2π"), 2 * Math.PI);
  near(evaluate("3sin(30)"), 1.5);
});

test("scientific functions in degrees", () => {
  near(evaluate("sin(30)"), 0.5);
  near(evaluate("cos(60)"), 0.5);
  near(evaluate("tan(45)"), 1);
  assert.equal(evaluate("log(1000)"), 3);
  near(evaluate("ln(e)"), 1);
  assert.equal(evaluate("√(144)"), 12);
  assert.equal(evaluate("sqrt(9)+1"), 4);
});

test("scientific functions in radians", () => {
  near(evaluate("sin(π/2)", "rad"), 1);
  near(evaluate("cos(π)", "rad"), -1);
  near(evaluate("tan(π/4)", "rad"), 1);
});

test("constants", () => {
  near(evaluate("π"), Math.PI);
  near(evaluate("e"), Math.E);
  near(evaluate("pi*2"), 2 * Math.PI);
});

test("scientific errors", () => {
  assert.throws(() => evaluate("√(-1)"), /Invalid input/);
  assert.throws(() => evaluate("log(0)"), /Invalid input/);
  assert.throws(() => evaluate("ln(-5)"), /Invalid input/);
  assert.throws(() => evaluate("(2+3"), /Invalid/);
  assert.throws(() => evaluate("2+3)"), /Invalid/);
});

test("formatWithSeparators groups thousands", () => {
  assert.equal(formatWithSeparators("1234567.89"), "1,234,567.89");
  assert.equal(formatWithSeparators("-12345"), "-12,345");
  assert.equal(formatWithSeparators("627.5"), "627.5");
  assert.equal(formatWithSeparators("1.5e+21"), "1.5e+21");
});

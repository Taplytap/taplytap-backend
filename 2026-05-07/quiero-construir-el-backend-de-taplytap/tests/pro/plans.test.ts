import { test } from "node:test";
import assert from "node:assert/strict";
import { getPlans, recommendedPlan } from "@/lib/pro/plans";

test("precios por defecto", () => {
  assert.deepEqual(getPlans().map((p) => p.priceMxn), [199, 499, 999]);
  assert.deepEqual(getPlans().map((p) => p.monthlySendCap), [100, 400, 1000]);
});

test("override válido cambia precios", () => {
  assert.deepEqual(getPlans("149, 399,899").map((p) => p.priceMxn), [149, 399, 899]);
});

test("override mal formado cae al default", () => {
  for (const bad of ["", "abc", "199,499", "199,-1,999", "1,2,3,4", "199,499,NaN"]) {
    assert.deepEqual(getPlans(bad).map((p) => p.priceMxn), [199, 499, 999]);
  }
});

test("plan recomendado por objetivo", () => {
  assert.equal(recommendedPlan("cumpleanos"), "basico");
  assert.equal(recommendedPlan("regresen"), "intermedio");
  assert.equal(recommendedPlan("inactivos"), "intermedio");
  assert.equal(recommendedPlan("dias-muertos"), "pro");
});

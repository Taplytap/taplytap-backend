import { test } from "node:test";
import assert from "node:assert/strict";
import { estimate } from "@/lib/pro/calculator";

test("ejemplo de referencia", () => {
  assert.deepEqual(estimate({ customersPerWeek: 300, ticketMxn: 250 }),
    { contactsPerMonth: 387, extraVisitsPerMonth: 39, extraRevenueMxn: 9750 });
});

test("entradas inválidas dan cero", () => {
  for (const v of [NaN, -5, Infinity]) {
    assert.equal(estimate({ customersPerWeek: v, ticketMxn: 200 }).extraRevenueMxn, 0);
  }
});

test("tope superior", () => {
  assert.equal(estimate({ customersPerWeek: 9e9, ticketMxn: 1 }).contactsPerMonth, 129000);
});

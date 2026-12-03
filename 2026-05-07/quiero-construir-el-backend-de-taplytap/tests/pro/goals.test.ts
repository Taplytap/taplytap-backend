import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GOAL, GOALS, getGoal, parseGoal } from "@/lib/pro/goals";

test("hay cuatro objetivos en orden y el primero es el default", () => {
  assert.deepEqual(GOALS.map((g) => g.id), ["regresen", "inactivos", "dias-muertos", "cumpleanos"]);
  assert.equal(DEFAULT_GOAL, "regresen");
});

test("parseGoal acepta ids válidos", () => {
  assert.equal(parseGoal("inactivos"), "inactivos");
  assert.equal(parseGoal("DIAS-MUERTOS "), "dias-muertos");
});

test("parseGoal cae al default con basura", () => {
  const junk: (string | string[] | undefined)[] = [undefined, "", "lealtad", "<script>", ["x", "inactivos"]];
  for (const v of junk) {
    assert.equal(parseGoal(v), "regresen");
  }
});

test("ningún texto promete lealtad, reseñas filtradas ni fechas", () => {
  const all = GOALS.map((g) => Object.values(g).join(" ")).join(" ").toLowerCase();
  for (const banned of ["lealtad", "reseña", "puntos", "boost"]) assert.ok(!all.includes(banned));
});

test("getGoal devuelve el objetivo pedido", () => {
  assert.equal(getGoal("cumpleanos").chip, "Cumpleaños");
});

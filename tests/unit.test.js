import test from "node:test";
import assert from "node:assert/strict";
import { delivery, points, buckets } from "../server/cricket.js";
import {
  answer,
  refusal,
  commentary,
  fallback,
  moderate,
  summary,
} from "../server/ai.js";
test("Extras, end of over and strike", () => {
  let b = delivery(null, "Wd");
  b = delivery(b, "Nb");
  assert.equal(b.legalBalls, 0);
  assert.equal(b.runs, 2);
  for (let i = 0; i < 6; i++) b = delivery(b, 1);
  assert.equal(b.runRate, 8);
  assert.equal(b.overs, "1.0");
  assert.equal(b.complete, true);
  assert.equal(delivery(b, "Wd").overRuns, 1);
  assert.equal(b.stats.Aarav, 3);
  assert.equal(b.stats.Vihaan, 3);
});
test("Scoring cutoffs", () => {
  for (const [runs, expected] of [
    [0, [10, 3, 0]],
    [5, [10, 3, 0]],
    [6, [3, 10, 3]],
    [10, [3, 10, 3]],
    [11, [0, 3, 10]],
  ])
    assert.deepEqual(
      buckets.map((x) => points(x, runs)),
      expected,
    );
});
test("All out, chase, next loop and 20 overs", () => {
  let b;
  for (let i = 0; i < 10; i++) b = delivery(b, "W");
  assert(b.end);
  b = delivery(b, 1);
  assert.equal(b.target, 1);
  assert(b.end);
  for (let i = 0; i < 120; i++) b = delivery(b, 0);
  assert.equal(b.innings, 3);
  assert.equal(b.seq, 131);
  assert.equal(b.overs, "20.0");
  assert(b.end);
});
test("Model output guard, Q&A, highlight order and moderation", async () => {
  const b = delivery(null, 4);
  const bad = async () => "999 made up runs";
  assert.equal(await answer("Who leads?", b, bad), refusal);
  assert.match(
    await answer("Who leads?", b, async () => "top"),
    /Aarav .*4 runs/,
  );
  assert.equal(await answer("Who will win?", b, async () => "top"), refusal);
  assert.equal(await commentary(b, bad), fallback(b));
  assert.equal(
    await commentary(b, async () => "Four for Aarav!"),
    "Four for Aarav!",
  );
  assert.equal(await moderate("Hello", async () => "BLOCK"), "BLOCK");
  assert.equal(await moderate("Hello", async () => "ALLOW\n\nNice shot!"), "ALLOW");
  assert.equal(
    await answer("Who is the top scorer?", b, async () => {
      throw Error("Model should not be called for exact known pattern");
    }),
    "Top score this innings: Aarav (4 runs).",
  );
  assert.equal((await summary(b, async () => "0,2,1")).length, 3);
});

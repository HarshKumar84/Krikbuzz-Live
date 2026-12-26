import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import WebSocket from "ws";
import { connect, User, Ball } from "../server/db.js";
import { createApp } from "../server/app.js";
test(
  "MongoDB contract, auth, locks, chat, replay and restart",
  { timeout: 30000 },
  async (t) => {
    delete process.env.GEMINI_API_KEY;
    const name = "krikbuzz_test_" + randomUUID().replaceAll("-", "");
    await connect("mongodb://127.0.0.1:27017/" + name);
    let app = await createApp({ interval: 0 });
    t.after(async () => {
      await app.close();
      if (mongoose.connection.name === name)
        await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    });
    async function start() {
      app.server.listen(0, "127.0.0.1");
      await once(app.server, "listening");
      return "http://127.0.0.1:" + app.server.address().port;
    }
    let base = await start();
    const prefix = "/api/matches/demo/";
    let token = "";
    async function call(route, body, status = 200) {
      const res = await fetch(
        base + (route.startsWith("/") ? route : prefix + route),
        {
          method: body ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify(body),
        },
      );
      const data = await res.json();
      assert.equal(res.status, status, route + " " + JSON.stringify(data));
      return data;
    }
    assert.deepEqual(await call("/api/health"), { status: "ok" });
    await call("simulate", {}, 401);
    const creds = {
      email: "test@example.com",
      password: "example987",
      name: "Fan",
      role: "admin",
    };
    const signup = await call("/api/auth/signup", creds);
    assert.equal(signup.user.role, "fan");
    token = (await call("/api/auth/login", creds)).token;
    await call("simulate", {}, 403);
    const pick = { innings: 1, over: 2, bucket: "6-10" };
    await call("predictions", { ...pick, over: 1 }, 409);
    await call("predictions", pick);
    await call("predictions", pick, 409);
    const url = base.replace("http:", "ws:") + "/ws?matchId=demo&since=";
    const ws = new WebSocket(url + 1);
    const stream = [];
    ws.on("message", (raw) => stream.push(JSON.parse(raw)));
    await once(ws, "open");
    await call("chat", { text: "idiot" }, 422);
    for (let i = 0; i < 4; i++) await call("chat", { text: "Good game" });
    await call("chat", { text: "slow down" }, 429);
    assert.match(
      (await call("ask", { question: "Top scorer?" })).answer,
      /runs/,
    );
    let b = (await call("/api/matches")).matches[0].latest;
    while (!b.complete) b = await app.advance(0);
    await app.advance("Wd");
    await call("predictions", pick, 409);
    for (let i = 0; i < 6; i++) b = await app.advance(1);
    assert.equal((await call("leaderboard")).leaderboard[0].points, 10);
    assert.equal(stream.filter((x) => x.type === "chat").length, 4);
    assert.deepEqual(
      stream.filter((x) => x.type === "ball").map((x) => x.seq),
      Array.from({ length: b.seq - 1 }, (_, i) => i + 2),
    );
    ws.close();
    await User.updateOne({ email: creds.email }, { role: "admin" });
    const adminBall = await call("simulate", {});
    const missed = (await call("balls?since=3")).balls;
    assert.equal(missed.length, adminBall.seq - 3);
    const replay = new WebSocket(url + 3);
    const seen = [];
    const done = new Promise((resolve) =>
      replay.on("message", (raw) => {
        const m = JSON.parse(raw);
        if (m.type === "ball") seen.push(m.seq);
        if (seen.length === missed.length + 1) resolve();
      }),
    );
    await once(replay, "open");
    const extra = await app.advance(2);
    await done;
    assert.deepEqual(seen, [...missed.map((x) => x.seq), extra.seq]);
    replay.close();
    await app.close();
    app = await createApp({ interval: 0 });
    base = await start();
    assert.equal((await call("/api/matches")).matches[0].latest.seq, extra.seq);
    assert.equal(await Ball.countDocuments(), extra.seq);
  },
);

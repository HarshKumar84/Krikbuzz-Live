import express from "express";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { Ball, Pick, Chat, User, board } from "./db.js";
import { delivery, points, buckets, teams } from "./cricket.js";
import { hub } from "./hub.js";
import * as ai from "./ai.js";

const matchId = "demo";
const prefix = "/api/matches/:id";
const checkMatch = (req, res, next) => {
  if (req.params.id !== matchId)
    return res.status(404).json({ error: "Match not found" });
  next();
};
const ensure = (ok, status, message) => {
  if (!ok) throw Object.assign(Error(message), { status });
};
function field(body, key, max) {
  const value = body?.[key];
  ensure(
    typeof value === "string" && value.trim() && value.length <= max,
    400,
    "Invalid " + key,
  );
  return key === "password" ? value : value.trim();
}
function since(req) {
  const s = req.query.since ?? "0";
  ensure(
    typeof s === "string" && /^\d+$/.test(s) && Number.isSafeInteger(Number(s)),
    400,
    "Invalid cursor",
  );
  return Number(s);
}
export async function createApp({
  interval = Math.max(500, Number(process.env.BALL_INTERVAL_MS) || 2500),
} = {}) {
  const app = express(),
    server = createServer(app);
  if (process.env.TRUST_PROXY)
    app.set("trust proxy", Number(process.env.TRUST_PROXY) || true);
  const secret = process.env.JWT_SECRET || randomBytes(48).toString("hex");
  if (
    process.env.NODE_ENV === "production" &&
    (!process.env.JWT_SECRET || secret.length < 32)
  )
    throw Error("Set JWT_SECRET with 32+ random characters");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "connect-src": ["'self'", "ws:", "wss:"],
          "upgrade-insecure-requests": null,
        },
      },
    }),
    express.json({ limit: "8kb" }),
  );
  const recent = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  let latest = recent?.data;
  const sockets = hub(server, () => latest);
  const { publish } = sockets;
  // One writer for simulator ticks, admin advances and prediction inserts.
  let tail = Promise.resolve();
  function serialize(fn) {
    const task = tail.then(fn);
    tail = task.catch(() => {});
    return task;
  }
  async function settle(b) {
    if (!b.complete && !b.end) return;
    await Pick.bulkWrite(
      buckets.map((bucket) => ({
        updateMany: {
          filter: { matchId, innings: b.innings, over: b.over, bucket },
          update: { $set: { points: points(bucket, b.overRuns) } },
        },
      })),
    );
    if (b.end)
      await Pick.deleteMany({ matchId, innings: b.innings, points: null });
  }
  async function enrich(b) {
    const commentary = await ai.commentary(b).catch(() => b.commentary);
    if (commentary !== b.commentary) {
      await Ball.updateOne(
        { matchId, seq: b.seq },
        { $set: { "data.commentary": commentary } },
      );
      b.commentary = commentary;
      publish({ type: "commentary", seq: b.seq, commentary });
    }
  }
  async function finish(b) {
    const highlights = await ai.summary(b);
    await Ball.updateOne(
      { matchId, seq: b.seq },
      { $set: { "data.highlights": highlights } },
    );
    b.highlights = highlights;
    publish({ type: "summary", innings: b.innings, highlights });
  }
  const report = (e) =>
    console.error("Background task:", e.name, e.code ?? "");
  let unsettled = latest;
  async function tick(event, retries = 0) {
    if (unsettled) {
      await settle(unsettled);
      unsettled = null;
    }
    const b = delivery(latest, event);
    b.commentary = ai.fallback(b);
    try {
      await Ball.create({
        matchId,
        seq: b.seq,
        innings: b.innings,
        end: b.end,
        data: b,
      });
    } catch (e) {
      if (e.code === 11000) {
        const recent = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
        const prevSeq = latest?.seq || 0;
        if (recent?.data && recent.data.seq > prevSeq) {
          const gap = recent.data.seq - prevSeq;
          const missed =
            gap <= 50
              ? await Ball.find({
                  matchId,
                  seq: { $gt: prevSeq, $lte: recent.data.seq },
                })
                  .sort({ seq: 1 })
                  .lean()
              : [recent];
          latest = recent.data;
          for (const row of missed) publish(row.data);
          let settledAny = false;
          for (const row of missed) {
            if (row.data.complete || row.data.end) {
              await settle(row.data);
              settledAny = true;
            }
          }
          if (settledAny)
            publish({ type: "leaderboard", leaderboard: await board() });
          if (event !== undefined && retries < 2)
            return tick(event, retries + 1);
          return latest;
        }
      }
      throw e;
    }
    latest = b;
    publish(b);
    if (ai.configured()) enrich(b).catch(report);
    if (b.end) finish(b).catch(report);
    if (b.complete || b.end) {
      unsettled = b;
      await settle(b);
      unsettled = null;
      publish({ type: "leaderboard", leaderboard: await board() });
    }
    return b;
  }
  if (!latest) await tick();
  else {
    await settle(latest);
    unsettled = null;
  }
  const timer = interval
    ? setInterval(() => serialize(() => tick()).catch(report), interval)
    : null;
  app.get("/api/health", (_, res) => res.json({ status: "ok" }));
  app.get("/api/matches", async (_, res) => {
    const final = await Ball.findOne({ matchId, end: true })
      .sort({ seq: -1 })
      .lean();
    res.json({
      matches: [
        {
          id: matchId,
          teams,
          latest,
          aiConfigured: ai.configured(),
          summary: final?.data.highlights,
          summaryInnings: final?.innings,
        },
      ],
    });
  });
  app.get(prefix + "/balls", checkMatch, async (req, res) => {
    const from = Math.max(
      since(req),
      req.query.recent === "1" ? latest.seq - 60 : 0,
    );
    const rows = await Ball.find({
      matchId,
      seq: { $gt: from, $lte: latest.seq },
    })
      .sort({ seq: 1 })
      .lean();
    res.json({ balls: rows.map((row) => row.data) });
  });
  app.get(prefix + "/leaderboard", checkMatch, async (_, res) =>
    res.json({ leaderboard: await board() }),
  );
  app.get(prefix + "/chat", checkMatch, async (_, res) =>
    res.json({
      messages: await Chat.find({ matchId })
        .select("name text created")
        .sort({ _id: -1 })
        .limit(50)
        .lean(),
    }),
  );
  app.use(
    "/api/auth",
    rateLimit({
      limit: 40,
      windowMs: 60000,
      message: { error: "Too many login attempts" },
    }),
  );
  for (const action of ["signup", "login"])
    app.post("/api/auth/" + action, async (req, res) => {
      const email = field(req.body, "email", 254).toLowerCase(),
        password = field(req.body, "password", 72);
      ensure(
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
          password.length >= 8 &&
          Buffer.byteLength(password) <= 72,
        400,
        "Use a valid email and 8–72 password bytes.",
      );
      let u;
      if (action === "signup")
        u = await User.create({
          email,
          name: field(req.body, "name", 36),
          password: await bcrypt.hash(password, 11),
        });
      else {
        u = await User.findOne({ email });
        ensure(
          u && (await bcrypt.compare(password, u.password)),
          401,
          "Incorrect email or password.",
        );
      }
      res.json({
        token: jwt.sign({ sub: u.id }, secret, {
          expiresIn: "24h",
          algorithm: "HS256",
        }),
        user: { id: u.id, email, name: u.name, role: u.role },
      });
    });
  async function auth(req, res, next) {
    let payload;
    try {
      payload = jwt.verify(
        /^Bearer (.+)$/.exec(req.get("Authorization"))?.[1],
        secret,
        { algorithms: ["HS256"] },
      );
    } catch {
      ensure(false, 401, "Please sign in.");
    }
    req.user = await User.findById(payload.sub).select("-password");
    ensure(req.user, 401, "Please sign in again.");
    next();
  }
  app.post(prefix + "/simulate", checkMatch, auth, async (req, res) => {
    ensure(req.user.role === "admin", 403, "Admin only.");
    res.json(await serialize(() => tick(undefined, 0)));
  });
  app.get(prefix + "/predictions", checkMatch, auth, async (req, res) =>
    res.json({
      pick: await Pick.findOne({
        matchId,
        user: req.user._id,
        ...latest.next,
      }).lean(),
    }),
  );
  app.post(prefix + "/predictions", checkMatch, auth, async (req, res) => {
    const { innings, over, bucket } = req.body || {};
    ensure(
      Number.isInteger(innings) &&
        Number.isInteger(over) &&
        buckets.includes(bucket),
      400,
      "Invalid prediction",
    );
    const pick = await serialize(async () => {
      ensure(
        innings === latest.next.innings && over === latest.next.over,
        409,
        "This over is locked or not next.",
      );
      return Pick.create({
        matchId,
        user: req.user._id,
        name: req.user.name,
        innings,
        over,
        bucket,
      });
    });
    res.json(pick);
  });
  const windows = new Map();
  function limited(key, max, ms) {
    const now = Date.now(),
      times = (windows.get(key) || []).filter((t) => now - t < ms);
    ensure(times.length < max, 429, "Slow down and try again shortly.");
    windows.set(key, [...times, now]);
  }
  const cleanup = setInterval(() => {
    for (const [k, v] of windows)
      if (Date.now() - v.at(-1) > 60000) windows.delete(k);
  }, 60000);
  cleanup.unref();
  app.post(prefix + "/chat", checkMatch, auth, async (req, res) => {
    const text = field(req.body, "text", 280);
    limited("chat" + req.user.id, 5, 10000);
    const verdict = await ai.moderate(text).catch(() => "ERROR");
    ensure(verdict !== "BLOCK", 422, "Keep it respectful.");
    ensure(verdict === "ALLOW", 503, "Moderation unavailable. Try later.");
    const msg = await Chat.create({
      matchId,
      user: req.user._id,
      name: req.user.name,
      text,
      created: Date.now(),
    });
    const event = {
      type: "chat",
      _id: msg.id,
      name: msg.name,
      text,
      created: msg.created,
    };
    publish(event);
    res.json(event);
  });
  app.post(prefix + "/ask", checkMatch, auth, async (req, res) => {
    limited("ask" + req.user.id, 12, 30000);
    const question = field(req.body, "question", 300);
    const stored = await Ball.findOne({ matchId, seq: latest.seq }).lean();
    res.json({ answer: await ai.answer(question, stored?.data) });
  });
  app.use(
    express.static(fileURLToPath(new URL("../client/dist/", import.meta.url))),
  );
  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  app.use((err, req, res, next) => {
    if (err.code === 11000)
      return res
        .status(409)
        .json({ error: "Already registered or prediction already placed." });
    if (!err.status) report(err);
    res
      .status(err.status || 500)
      .json({ error: err.status ? err.message : "Server error" });
  });
  return {
    server,
    advance: (event) => serialize(() => tick(event)),
    close: async () => {
      clearInterval(timer);
      clearInterval(cleanup);
      sockets.close();
      await new Promise((resolve) => server.close(resolve));
      await tail;
    },
  };
}

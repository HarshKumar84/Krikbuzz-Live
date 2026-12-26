import WebSocket from "ws";
import assert from "node:assert/strict";
const origin = process.argv[2] || "http://127.0.0.1:3000";
const { matches } = await (await fetch(origin + "/api/matches")).json();
const start = matches[0].latest.seq;
const clients = [],
  delays = [];
try {
  await Promise.all(
    Array.from(
      { length: 50 },
      () =>
        new Promise((resolve, reject) => {
          const ws = new WebSocket(
            origin.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + start,
          );
          clients.push(ws);
          let last = start;
          const timeout = setTimeout(() => reject(Error("Timed out")), 14000);
          ws.on("error", reject);
          ws.on("message", (raw) => {
            const msg = JSON.parse(raw);
            if (msg.type !== "ball" || last >= start + 3) return;
            if (msg.seq !== last + 1) return reject(Error("Gap or duplicate"));
            last = msg.seq;
            delays.push(Date.now() - msg.timestamp);
            if (last === start + 3) {
              clearTimeout(timeout);
              resolve();
            }
          });
        }),
    ),
  );
  console.log(
    "50 sockets, " +
      delays.length +
      " ordered deliveries. Maximum timestamp delay: " +
      Math.max(...delays) +
      " ms",
  );
  assert.equal(delays.length, 150);
  assert(
    Math.max(...delays) < 1000 && Math.min(...delays) >= 0,
    "Check latency and synchronize clocks",
  );
} finally {
  for (const ws of clients) ws.terminate();
}

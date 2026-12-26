import { WebSocketServer, WebSocket } from "ws";
import { Ball } from "./db.js";
export function hub(server, getLatest) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 4096 });
  function send(ws, data) {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 4_000_000)
      return ws.close(1013, "Reconnect with last seq");
    ws.send(data);
  }
  wss.on("connection", async (ws, req) => {
    ws.on("error", () => ws.terminate());
    ws.alive = true;
    ws.on("pong", () => (ws.alive = true));
    const q = new URL(req.url, "http://local").searchParams;
    const raw = q.get("since") ?? "0";
    const since = Number(raw);
    const boundary = getLatest().seq;
    if (q.get("matchId") !== "demo" || !/^\d+$/.test(raw) || since > boundary)
      return ws.close(1008, "Invalid cursor or match");
    // Join the pending queue synchronously before the first database await.
    ws.pending = [];
    try {
      const cursor = Ball.find({
        matchId: "demo",
        seq: { $gt: since, $lte: boundary },
      })
        .sort({ seq: 1 })
        .lean()
        .cursor();
      for await (const row of cursor) {
        if (ws.readyState !== WebSocket.OPEN) break;
        while (ws.bufferedAmount > 512000 && ws.readyState === WebSocket.OPEN)
          await new Promise((r) => setTimeout(r, 15));
        send(ws, JSON.stringify(row.data));
      }
      for (const message of ws.pending) send(ws, message);
      ws.pending = null;
    } catch {
      ws.close(1011, "Replay failed");
    }
  });
  const timer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 20000);
  timer.unref();
  return {
    publish(event) {
      const json = JSON.stringify(event);
      for (const ws of wss.clients) {
        if (ws.pending) {
          if (ws.pending.length >= 512) ws.close(1013);
          else ws.pending.push(json);
        } else send(ws, json);
      }
    },
    close() {
      clearInterval(timer);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}

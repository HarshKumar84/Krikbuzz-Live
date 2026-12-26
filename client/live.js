import { useEffect, useState } from "react";
export const path = "/api/matches/demo/";
export async function api(url, data) {
  const token = JSON.parse(sessionStorage.getItem("session") || "null")?.token;
  const r = await fetch(url, {
    method: data ? "POST" : "GET",
    headers: {
      ...(data ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  const result = await r.json();
  if (r.status === 401 && !url.startsWith("/api/auth/"))
    window.dispatchEvent(new Event("krikbuzz:unauthorized"));
  if (!r.ok) throw Error(result.error || "Request failed");
  return result;
}
const cacheKey = "krikbuzz-score";
export function useLive() {
  const [balls, setBalls] = useState(() =>
    JSON.parse(localStorage.getItem(cacheKey) || "[]"),
  );
  const [status, setStatus] = useState("Connecting");
  const [messages, setMessages] = useState([]),
    [leaders, setLeaders] = useState([]);
  const [info, setInfo] = useState({}),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true,
      ws,
      timer,
      last = 0,
      delay = 700;
    function retry() {
      if (!alive) return;
      setStatus("Offline");
      clearTimeout(timer);
      timer = setTimeout(start, delay);
      delay = Math.min(6000, delay * 1.6);
    }
    function merge(list) {
      setMessages((old) =>
        Array.from(new Map([...old, ...list].map((m) => [m._id, m])).values())
          .sort((a, b) => b.created - a.created)
          .slice(0, 50),
      );
    }
    async function start() {
      try {
        if (!last) {
          const data = await api(path + "balls?recent=1");
          if (!alive) return;
          setBalls(data.balls);
          last = data.balls.at(-1)?.seq || 0;
        }
        const url =
          (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/ws?matchId=demo&since=" +
          last;
        ws = new WebSocket(url);
        ws.onopen = async () => {
          setStatus("Live");
          setError("");
          delay = 700;
          try {
            const [m, c, l] = await Promise.all([
              api("/api/matches"),
              api(path + "chat"),
              api(path + "leaderboard"),
            ]);
            setInfo(m.matches[0]);
            merge(c.messages);
            setLeaders(l.leaderboard);
          } catch {
            setError("Some match details are unavailable. Refresh to retry.");
          }
        };
        ws.onmessage = ({ data }) => {
          const e = JSON.parse(data);
          if (e.type === "ball") {
            if (e.seq <= last) return;
            if (e.seq !== last + 1) {
              ws.close();
              return;
            }
            last = e.seq;
            setBalls((old) => [...old.slice(-59), e]);
            if (
              e.wicket &&
              localStorage.alerts === "yes" &&
              Date.now() - e.timestamp < 4500 &&
              navigator.serviceWorker
            ) {
              navigator.serviceWorker.ready
                .then((r) =>
                  r.showNotification("Wicket! " + e.batter + " is out", {
                    body: e.team + " " + e.runs + "/" + e.wickets,
                    tag: "ball-" + e.seq,
                  }),
                )
                .catch(() => {});
            }
          }
          if (e.type === "commentary")
            setBalls((old) =>
              old.map((b) =>
                b.seq === e.seq ? { ...b, commentary: e.commentary } : b,
              ),
            );
          if (e.type === "summary")
            setInfo((old) => ({
              ...old,
              summary: e.highlights,
              summaryInnings: e.innings,
            }));
          if (e.type === "chat") merge([e]);
          if (e.type === "leaderboard") setLeaders(e.leaderboard);
        };
        ws.onclose = (e) => {
          if (e.code === 1008) last = 0;
          retry();
        };
      } catch {
        retry();
      }
    }
    start();
    return () => {
      alive = false;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);
  useEffect(() => {
    if (balls.length)
      try {
        localStorage.setItem(cacheKey, JSON.stringify(balls));
      } catch {}
  }, [balls]);
  return { balls, status, messages, leaders, info, error };
}

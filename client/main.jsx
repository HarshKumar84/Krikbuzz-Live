import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { api, path, useLive } from "./live";
import "./style.css";
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
function Account({ dialog, update }) {
  const [signup, toggle] = useState(false),
    [error, fail] = useState(""),
    [busy, pending] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    pending(true);
    fail("");
    try {
      const auth = await api(
        "/api/auth/" + (signup ? "signup" : "login"),
        Object.fromEntries(new FormData(form)),
      );
      update(auth);
      form.reset();
      dialog.current.close();
    } catch (e) {
      fail(e.message);
    } finally {
      pending(false);
    }
  }
  return (
    <dialog ref={dialog} aria-labelledby="welcome">
      <form onSubmit={submit}>
        <div className="between">
          <h2 id="welcome">
            {signup ? "Create your account" : "Welcome back"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => dialog.current.close()}
          >
            ×
          </button>
        </div>
        {signup && (
          <label>
            Name
            <input name="name" maxLength="36" required />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            required
            minLength="8"
            maxLength="72"
            autoComplete={signup ? "new-password" : "current-password"}
          />
        </label>
        <small>Use at least 8 characters.</small>
        <p role="alert">{error}</p>
        <button className="primary" disabled={busy}>
          {signup ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          onClick={() => {
            toggle(!signup);
            fail("");
          }}
        >
          {signup ? "Back to sign in" : "Create account"}
        </button>
      </form>
    </dialog>
  );
}
function Dot({ b }) {
  return <span className={"dot d" + b.event}>{b.event}</span>;
}
function Pitch() {
  return (
    <svg className="pitch" aria-hidden="true" viewBox="0 0 400 290">
      <g
        transform="rotate(28 200 145)"
        fill="none"
        stroke="#bcf7d7"
        strokeOpacity=".4"
      >
        {[150, 129, 110, 90].map((r) => (
          <ellipse
            key={r}
            cx="200"
            cy="145"
            rx={r * 0.88}
            ry={r}
            strokeDasharray={r === 129 ? "4 3" : ""}
          />
        ))}
        <rect
          x="140"
          y="49"
          rx="59"
          width="120"
          height="192"
          strokeDasharray="5 4"
        />
        <path d="M180 83h40v124h-40z" fill="#cfe28a" fillOpacity=".23" />
        <path d="M172 96h56m-56 98h56M193 86h14m-14 118h14" strokeWidth="2" />
        {[
          [199, 77],
          [196, 41],
          [129, 68],
          [253, 121],
          [130, 152],
          [183, 175],
          [247, 214],
          [94, 119],
          [291, 166],
          [227, 68],
          [137, 237],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="4" fill="#e3ffd5" />
        ))}
        <path
          d="M200 193 Q190 63 98 42"
          stroke="#dcff88"
          strokeOpacity="1"
          strokeWidth="2"
          strokeDasharray="6 5"
        />
        <circle cx="98" cy="42" r="7" fill="#ddff77" />
      </g>
    </svg>
  );
}
function Score({ balls }) {
  const b = balls.at(-1);
  return (
    <section className="hero">
      <Pitch />
      <div className="foreground">
        <div className="kicker">
          {b.team} batting &nbsp; · &nbsp; Innings {b.innings}
        </div>
        <div className="total" aria-live="polite">
          {b.runs}/{b.wickets}{" "}
          <span>
            {b.overs} <small>overs</small>
          </span>
        </div>
        <div className="details">
          CRR <b>{b.runRate.toFixed(2)}</b> <span>•</span>{" "}
          {b.end
            ? b.result
            : b.target
              ? "Need " +
                (b.target - b.runs) +
                " from " +
                (120 - b.legalBalls) +
                " balls"
              : "First innings · 20 overs"}
        </div>
        <div className="over">
          <small>This over</small>
          {balls
            .filter((x) => x.innings === b.innings && x.over === b.over)
            .map((x) => (
              <Dot key={x.seq} b={x} />
            ))}
          <b>{b.overRuns} runs</b>
        </div>
      </div>
    </section>
  );
}
function Predict({ next, session, login, live }) {
  const [pick, setPick] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    if (session)
      api(path + "predictions")
        .then(({ pick }) => {
          if (
            active &&
            pick &&
            pick.innings === next.innings &&
            pick.over === next.over
          )
            setPick(pick.bucket);
        })
        .catch((e) => fail(e.message));
    return () => {
      active = false;
    };
  }, []);
  async function submit(bucket) {
    if (!login()) return;
    wait(true);
    fail("");
    try {
      await api(path + "predictions", { ...next, bucket });
      setPick(bucket);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="card predict">
      <div className="between">
        <h2>Predict the over</h2>
        <small>+10 pts</small>
      </div>
      <p>
        How many runs in over {next.over} of innings {next.innings}?
      </p>
      <div className="options">
        {["0-5", "6-10", "11+"].map((x) => (
          <button
            key={x}
            aria-pressed={pick === x}
            disabled={busy || !!pick || !live}
            onClick={() => submit(x)}
          >
            {x}
          </button>
        ))}
      </div>
      <small role="status">
        {pick
          ? "Locked in · " + pick + " runs"
          : "Exact bucket +10  ·  Neighbouring bucket +3"}
      </small>
      <p role="alert">{error}</p>
    </section>
  );
}
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
function Write({ kind, login, live }) {
  const [value, set] = useState(""),
    [result, show] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const ask = kind === "ask";
  async function submit(text) {
    if (!login()) return;
    wait(true);
    fail("");
    try {
      const res = await api(path + kind, ask ? { question: text } : { text });
      show(res.answer || "");
      set("");
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function voice() {
    if (!login()) return;
    const mic = new Speech();
    mic.lang = "en-IN";
    mic.onresult = (e) => {
      const q = e.results[0][0].transcript;
      set(q);
      submit(q);
    };
    mic.onerror = () => fail("Voice unavailable. Type your question.");
    mic.onend = () => wait(false);
    mic.start();
    wait(true);
  }
  return (
    <>
      <form
        className="write"
        onSubmit={(e) => {
          e.preventDefault();
          submit(value);
        }}
      >
        <input
          required
          aria-label={ask ? "Question" : "Message"}
          maxLength={ask ? 300 : 280}
          placeholder={ask ? "Who is the top scorer?" : "Cheer for your team…"}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        {ask && Speech && (
          <button
            type="button"
            title="Speak"
            aria-label="Speak"
            disabled={!live || busy}
            onClick={voice}
          >
            <svg
              width="18"
              height="20"
              viewBox="0 0 18 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <rect x="6" y="1" width="6" height="11" rx="3" />
              <path d="M2 9a7 7 0 0 0 14 0M9 16v4" />
            </svg>
          </button>
        )}
        <button className="primary" disabled={busy || !live}>
          {busy ? "…" : ask ? "Ask" : "Send"}
        </button>
      </form>
      <p role="status">{result}</p>
      <p role="alert">{error}</p>
    </>
  );
}
function App() {
  const { balls, status, messages, leaders, info, error } = useLive();
  const [session, setSession] = useState(() =>
    JSON.parse(sessionStorage.getItem("session") || "null"),
  );
  const [tab, view] = useState("Ball by ball"),
    [alerts, notify] = useState(localStorage.alerts === "yes"),
    [notice, inform] = useState("");
  const dialog = useRef(null),
    b = balls.at(-1),
    live = status === "Live";
  function update(s) {
    setSession(s);
    sessionStorage.setItem("session", JSON.stringify(s));
  }
  useEffect(() => {
    const onUnauth = () => {
      update(null);
      inform("Your session expired. Please sign in again.");
      dialog.current?.showModal();
    };
    window.addEventListener("krikbuzz:unauthorized", onUnauth);
    return () => window.removeEventListener("krikbuzz:unauthorized", onUnauth);
  }, []);
  function login() {
    if (session) return true;
    dialog.current.showModal();
    return false;
  }
  async function toggleAlerts() {
    try {
      if (!alerts && (await Notification.requestPermission()) !== "granted")
        return inform(
          "Allow notifications in browser settings to enable alerts.",
        );
      localStorage.alerts = alerts ? "no" : "yes";
      notify(!alerts);
      inform("");
    } catch {
      inform("Notifications unavailable on this device.");
    }
  }
  const common = { login, session, live };
  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <img alt="" width="34" src="/icon.svg" />
            Krikbuzz <em>Live</em>
          </div>
          <div className="actions">
            {"Notification" in window && "serviceWorker" in navigator && (
              <button
                onClick={toggleAlerts}
                title="Wicket alerts while open"
                aria-pressed={alerts}
              >
                Alerts {alerts ? "on" : "off"}
              </button>
            )}
            <button
              className="primary"
              title={session?.user.name}
              onClick={() => (session ? update(null) : login())}
            >
              {session ? "Sign out" : "Sign in"}
            </button>
          </div>
        </nav>
      </header>
      <main>
        <div className="between heading">
          <h1>
            Mumbai <i>v</i> Delhi <small> / T20 demo</small>
          </h1>
          <strong className={live ? "live" : ""} role="status">
            ● {status}
          </strong>
        </div>
        <p role="alert">{notice || error}</p>
        {!live && (
          <p>
            {status === "Offline"
              ? "Reconnecting… " +
                (b
                  ? "Last saved score from " +
                    new Date(b.timestamp).toLocaleString()
                  : "Waiting for match data.")
              : "Connecting to the match…"}
          </p>
        )}
        {b && (
          <>
            <Score balls={balls} />
            <div className="layout">
              <Predict
                key={[b.next.innings, b.next.over, session?.user.id].join("-")}
                next={b.next}
                {...common}
              />
              <section className="card stream">
                <div className="tabs" role="tablist" aria-label="Match feed">
                  {["Ball by ball", "Scorecard", "Fan chat"].map((x) => (
                    <button
                      key={x}
                      role="tab"
                      aria-selected={tab === x}
                      aria-controls={"panel-" + x.replaceAll(" ", "-")}
                      onClick={() => view(x)}
                    >
                      {x}
                    </button>
                  ))}
                </div>
                <div
                  className="scroll"
                  role="tabpanel"
                  id={"panel-" + tab.replaceAll(" ", "-")}
                >
                  {tab === "Ball by ball" &&
                    [...balls].reverse().map((x) => (
                      <div className="row" key={x.seq}>
                        <small>
                          {x.over - 1}.{x.ball}
                        </small>
                        <Dot b={x} />
                        <span>{x.commentary}</span>
                        <b>
                          {x.runs}/{x.wickets}
                        </b>
                      </div>
                    ))}
                  {tab === "Scorecard" && (
                    <>
                      <div className="row">
                        <span>Batting · {b.team}</span>
                        <b>Runs</b>
                      </div>
                      {Object.entries(b.stats)
                        .sort((a, b) => b[1] - a[1])
                        .map(([name, r]) => (
                          <div className="row" key={name}>
                            <span>{name}</span>
                            <b>{r}</b>
                          </div>
                        ))}
                      <p>
                        Extras ·{" "}
                        {b.runs -
                          Object.values(b.stats).reduce((n, v) => n + v, 0)}
                      </p>
                      <p>
                        Fours · {b.fours} &nbsp; Sixes · {b.sixes}
                      </p>
                    </>
                  )}
                  {tab === "Fan chat" && (
                    <>
                      <Write kind="chat" {...common} />
                      <div role="log">
                        {messages.length ? (
                          messages.map((m) => (
                            <div key={m._id} className="message">
                              <b>{m.name}</b>
                              <small>
                                {new Date(m.created).toLocaleTimeString()}
                              </small>
                              <div>{m.text}</div>
                            </div>
                          ))
                        ) : (
                          <p>Start the conversation.</p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </section>
              <section className="card ask">
                <h2>Ask the match</h2>
                <p>Try the score, run rate or last delivery.</p>
                <Write kind="ask" {...common} />
              </section>
              <section className="card board">
                <h2>Leaderboard</h2>
                {leaders.length ? (
                  leaders.map((l, i) => (
                    <div key={l._id} className="row">
                      <small>#{i + 1}</small>
                      <span>{l.name}</span>
                      <b>{l.points} pts</b>
                    </div>
                  ))
                ) : (
                  <p>Points appear after the over ends.</p>
                )}
              </section>
              {info.summary && (
                <section className="card">
                  <h2>Innings {info.summaryInnings} highlights</h2>
                  {info.summary.map((x) => (
                    <p key={x}>{x}</p>
                  ))}
                </section>
              )}
            </div>
          </>
        )}
        <footer>
          Simulated cricket ·{" "}
          {info.aiConfigured
            ? "Gemini configured"
            : "Local commentary, questions and chat filter"}{" "}
          · {session ? "Signed in as " + session.user.name : "Guest"}
        </footer>
      </main>
      <Account dialog={dialog} update={update} />
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);

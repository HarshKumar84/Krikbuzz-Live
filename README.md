# Krikbuzz Live • MERN

Mumbai v Delhi, a simulated T20 match on a continuous loop. One Node process serves the built React client, Express API and native WebSocket protocol. Mongoose stores the match history in MongoDB. No Python is required.

## 1. Windows quick start

ZIP extract karo. VS Code mein woh folder open karo jisme package.json hai. Choose ONE setup.

### Option A • Node.js 24 and MongoDB

Install Node.js 24 and MongoDB Community Server with the Windows service running, or use a MongoDB Atlas database. Compass alone is a client. Open a VS Code PowerShell terminal.

```powershell
Copy-Item .env.example .env
npm.cmd ci
npm.cmd run dev
```

For Atlas, edit MONGODB_URI in .env **before** starting. Include a database name such as /krikbuzz, use a database user with read/write access, encode special characters in the password, and allow the machine's IP. No changes are needed for local MongoDB on port 27017.

Wait for the terminal to show the URL. Open http://localhost:3000 in Chrome or Edge. Check http://localhost:3000/api/health for {"status":"ok"}. Press Ctrl+C to stop. Next time run npm.cmd run dev or double-click START-WINDOWS.cmd. The launcher installs dependencies on first use. The dev script rebuilds React on startup. Restart after editing code. On Mac or Linux use cp instead of Copy-Item and npm instead of npm.cmd.

### Option B • Docker Desktop

Docker runs the app and MongoDB together. You don't need an existing MongoDB installation. In a fresh extraction run

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Open http://localhost:3000. Docker Compose uses its own private MongoDB and a named volume. Stop with docker compose down. Keep the volume to preserve the match. This configuration binds to localhost for local demos.

## 2. Try the product

- Guest mode shows the score, live feed, scorecard, fan messages and leaderboard. Sign in > Create account with name, valid email and an 8+ character password. Signup always creates a fan. Open an incognito window to try another account.
- Pick the next over's bucket. Try another pick from the same account in a second tab. The database rejects duplicates. Leave the page open for the result. Exact and adjacent buckets earn 10 and 3. Wrong distant guesses earn 0.
- Select Fan chat and send a message. The rolling 10-second window allows five attempts per user including blocked content. Insults return 422 and an extra attempt returns 429.
- Try “Who is the top scorer?”, “What is the current score?”, “How many sixes?”, “Last ball?” and “Who will win?”. The prediction question is unsupported.
- On supported browsers, use the microphone for English voice questions. Browser speech recognition may send audio to its own provider. Alerts are opt-in wicket notifications while the app is running. They do not use a background push server.
- After one successful online load, wait for the service worker to activate. Turn off network and reload. The app shell and last 60 public deliveries remain locally available. Private APIs are never cached. Live actions resume on reconnect. Use localhost or HTTPS for service workers, voice and notifications.
- In the last over of an innings, pick over 1 of the next innings. Three highlights appear when an innings ends.

## 3. Gemini configuration

The local demo starts without a key, using factual templates, intent patterns and a basic word filter. To test the assignment's AI requirements, set GEMINI_API_KEY and GEMINI_MODEL in .env, then restart the app. Choose a generateContent-capable model enabled in your Google account. The example model ID is configurable. Never put the key in React code, screenshots, Git or your submission ZIP.

With a key, a background request generates one line per ball. The code validates the name, event and allowed vocabulary before replacing the immediate fallback. Q&A requests use an allowlisted intent. The server formats numbers from the persisted snapshot. Common exact questions use the deterministic answer even if the model times out. Unknown labels return a refusal. Model classification can still misunderstand ambiguous language. Moderation rejects common insults locally, then sends remaining messages to the model. If configured moderation fails, posting returns 503.

Gemini configured indicates a key is present. Check actual responses and quotas through your provider before submitting. At 2.5 seconds per ball, an always-on server can make about 34,560 commentary requests per day plus fan requests. Model input may include fictional ball data, questions and chat text. Get appropriate consent, apply provider quotas and monitor costs before public use.

## 4. Tests and admin

With local MongoDB running at 127.0.0.1:27017, open a second terminal.

```powershell
npm.cmd test
npm.cmd run load
```

The contract test uses a unique temporary database on local MongoDB and removes only that database. It ignores the Atlas URI and disables external AI. For pure unit tests use node --test tests/unit.test.js. The load test needs the running app, opens 50 connections and checks three consecutive balls per connection. You can pass an origin with npm.cmd run load -- https://your-host.example. Synchronize clocks for timestamp comparisons. Remote network performance must be measured separately.

To grant admin to your own registered test account, substitute its email here.

```powershell
npm.cmd run admin -- fan@example.com
```

For Docker use docker compose exec web node server/admin.js fan@example.com. The endpoint checks the current database role even with an existing JWT. There is no public role-change endpoint.

## 5. API reference

Match routes use /api/matches/demo. The demo ID is the only seeded match.

| Method and path | Input or result |
|---|---|
| GET /api/health | status ok |
| POST /api/auth/signup | email, password, name. Returns token and user |
| POST /api/auth/login | email, password. Returns token and user |
| GET /api/matches | matches array with latest snapshot, next prediction, AI configuration and last highlights |
| GET /api/matches/demo/balls?since=5 | balls with seq greater than 5, in ascending order. Optional recent=1 restricts to latest 60 |
| GET /api/matches/demo/predictions | authenticated fan's next pick |
| POST /api/matches/demo/predictions | integer innings, integer over, bucket string 0-5, 6-10 or 11+ |
| GET /api/matches/demo/leaderboard | leaderboard sorted by points, top 50 |
| GET /api/matches/demo/chat | last 50 messages |
| POST /api/matches/demo/chat | text, up to 280 characters |
| POST /api/matches/demo/ask | question, up to 300 characters. Returns answer |
| POST /api/matches/demo/simulate | admin advances one random delivery |
| WS /ws?matchId=demo&since=5 | replay and live events |

Use Authorization: Bearer TOKEN on match POSTs and private GETs. JWT expires in 24 hours. Sign out clears the current tab. A blank local JWT_SECRET generates a temporary secret at startup. If an earlier session expires, sign out and sign back in. Use a persistent secret in production.

PowerShell API example after registering a test account

```powershell
$api = "http://localhost:3000/api"
$data = @{email="fan@example.com";password="your-test-password"} | ConvertTo-Json
$login = Invoke-RestMethod "$api/auth/login" -Method Post -ContentType "application/json" -Body $data
$headers = @{Authorization="Bearer $($login.token)"}
Invoke-RestMethod "$api/matches/demo/ask" -Method Post -Headers $headers -ContentType "application/json" -Body '{"question":"Who is the top scorer?"}'
```

## 6. Walkthrough • code kis order mein padhein

1. server/cricket.js — A pure function takes the previous snapshot and a random outcome. Wides and no-balls add an extra and consume no legal ball. At 5 legal balls a wide keeps the score at 0.5 overs. The next legal ball makes it 1.0. CRR = runs × 6 / legal balls. Odd runs and completed overs rotate strike. The simplified simulation omits free hits, byes, detailed dismissal types and other full match laws.
2. server/db.js — Users, balls, predictions and chat are separate collections. The latest ball is also the match snapshot. Sequence and innings IDs never reset. Mumbai bats first, then Delhi chases. The next match starts automatically. Every over has a one-based prediction number. An incomplete final over scores its actual total. Picks on unstarted abandoned overs are void. Points accumulate across loops.
3. server/app.js — A single promise queue serializes ticks, admin advances and picks. The first delivery locks its over even if illegal. A unique compound index prevents duplicate user picks. The score is stored before publishing. Absolute point updates make settlement repeatable on restart. JWT subject identifies the user and MongoDB determines role.
4. server/hub.js — If a fan has 42 and the newest sequence is 47, synchronously join the queue, capture 47 and fetch 43–47. Ball 48 queues during the query. Drain the queue, then send live events. Only type ball advances the cursor. The client deduplicates and reconnects on gaps. Slow consumers are disconnected and can resume.
5. server/ai.js — Audit the model boundary, fallback, refusal rules and three-highlight selection. User text never becomes a database query. Batting totals exclude extras.
6. client/live.js — Socket lifecycle, retry backoff, scoreboard cache and notifications. client/main.jsx contains React components. client/style.css controls mobile and desktop layouts. client/public/sw.js handles offline loading.

## 7. Deploy and scale

Use a long-running Node 24 web service with WebSocket upgrade support. Build with npm ci && npm run build, then start with npm start. Keep dev dependencies available for the build. Set HOST=0.0.0.0, NODE_ENV=production, MONGODB_URI, JWT_SECRET, GEMINI_API_KEY and GEMINI_MODEL. The host can assign PORT. Generate a secret with node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))". Use TLS and wss, disable sleeping and set proxy timeouts above the 20-second heartbeat. Configure trusted proxy handling for the actual hosting topology before relying on IP limits. Use one instance and one process. Dockerfile also supports deploying this single service with external MongoDB.

At 100,000 fans, socket count, memory, network egress and event-loop latency need load testing. Separate a single elected simulator writer from WebSocket workers. Add Redis pub/sub with durable MongoDB gap replay, shared rate limits, a persistent AI job queue and an incremental leaderboard. Full-history requests and long-term storage need capacity planning. Redis multi-instance support is not included. Add session revocation, moderation monitoring, backups and retention controls before a public production rollout.

## Troubleshooting

- Startup fails → check MongoDB service, Atlas IP rules, credentials and .env path. Confirm port 3000 is free.
- npm is blocked in PowerShell → use npm.cmd as shown above.
- Old UI after rebuild → close old tabs and reload, or clear this site's service worker and cache.
- Chat returns 503 → check Gemini model access, key and quota. Clear GEMINI_API_KEY and restart only for local fallback demos.
- Docker Compose tests → run the load script from a Node installation against localhost:3000. Contract tests require a separate local MongoDB on 27017.

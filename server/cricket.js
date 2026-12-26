export const teams = ["Mumbai", "Delhi"];
const squads = [
  "Aarav Vihaan Kabir Dhruv Yash Raj Om Dev Sid Jai Ash",
  "Aditya Aryan Ishaan Ayaan Rohan Vir Sam Neel Ravi Aman Abhi",
].map((x) => x.split(" "));
export const buckets = ["0-5", "6-10", "11+"];
const events = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6, "W", "Wd", "Nb"];
export const points = (bucket, runs) =>
  [10, 3, 0][
    Math.abs(buckets.indexOf(bucket) - (runs < 6 ? 0 : runs <= 10 ? 1 : 2))
  ];
export function nextOver(b) {
  return b.end || b.over === 20
    ? { innings: b.innings + 1, over: 1 }
    : { innings: b.innings, over: b.over + 1 };
}
export function delivery(
  last,
  event = events[Math.floor(Math.random() * events.length)],
) {
  const fresh = !last || last.end;
  const prev = fresh ? {} : last;
  const innings = (last?.innings || 0) + Number(fresh),
    side = (innings - 1) % 2;
  const target = fresh ? (side ? last.runs + 1 : null) : prev.target;
  let [a, b] = prev.pair || [0, 1];
  const batter = squads[side][a];
  const before = prev.legalBalls || 0,
    over = Math.floor(before / 6) + 1;
  const legal = !["Wd", "Nb"].includes(event),
    legalBalls = before + Number(legal);
  const wicket = event === "W",
    bat = typeof event === "number" ? event : 0;
  const ballRuns = bat + Number(!legal),
    runs = (prev.runs || 0) + ballRuns;
  const wickets = (prev.wickets || 0) + Number(wicket);
  const stats = { ...prev.stats, [batter]: (prev.stats?.[batter] || 0) + bat };
  if (wicket) a = wickets + 1;
  if (bat % 2) [a, b] = [b, a];
  const complete = legal && legalBalls % 6 === 0;
  if (complete) [a, b] = [b, a];
  const end =
    wickets === 10 || legalBalls === 120 || Boolean(target && runs >= target);
  const overRuns = (prev.over === over ? prev.overRuns : 0) + ballRuns;
  const best =
    overRuns > (prev.best?.runs ?? -1) ? { over, runs: overRuns } : prev.best;
  const result = !end
    ? ""
    : !target
      ? "Delhi need " + (runs + 1) + " to win"
      : runs >= target
        ? "Delhi win by " + (10 - wickets) + " wickets"
        : target === runs + 1
          ? "Match tied"
          : "Mumbai win by " + (target - 1 - runs) + " runs";
  const ball = {
    type: "ball",
    matchId: "demo",
    seq: (last?.seq || 0) + 1,
    innings,
    team: teams[side],
    target,
    over,
    ball: (before % 6) + 1,
    legal,
    legalBalls,
    overs: Math.floor(legalBalls / 6) + "." + (legalBalls % 6),
    runRate: legalBalls ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0,
    batter,
    pair: [a, b],
    stats,
    runs,
    wickets,
    ballRuns,
    event: String(event),
    wicket,
    complete,
    end,
    overRuns,
    best,
    result,
    fours: (prev.fours || 0) + Number(bat === 4),
    sixes: (prev.sixes || 0) + Number(bat === 6),
    timestamp: Date.now(),
  };
  ball.next = nextOver(ball);
  return ball;
}
export function top(b) {
  const score = Math.max(...Object.values(b.stats));
  return (
    Object.keys(b.stats)
      .filter((k) => b.stats[k] === score)
      .join(", ") +
    " (" +
    score +
    " runs)"
  );
}

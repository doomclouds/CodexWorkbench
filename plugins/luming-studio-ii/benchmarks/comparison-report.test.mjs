import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBenchmarkComparison } from "./comparison-report.mjs";
import { metrics } from "./results.mjs";

const fixture = {
  profile: "near",
  objects: 2_000,
  archiveSha256: "a".repeat(64),
  geometrySha256: "b".repeat(64),
  imageSha256: "c".repeat(64),
};
const environment = {
  os: "win32 x64",
  cpu: "test CPU",
  logicalCpus: 16,
  ramGiB: 32,
  node: "v24.14.1",
  chromium: "158.0.8127.37",
  channel: "chrome",
  headless: true,
  viewport: { width: 1440, height: 960 },
  dpr: 1,
  timeoutMs: 12_000,
  workers: 1,
  roundsPerCase: 30,
  warmupsPerCase: 2,
};
const scopes = { profile: "near", view: "overview" };
const notes = [
  "浏览器使用同一无头 Chrome 与本机回环服务。冷开和热开分别计时。",
  "交互前通过缩放菜单切到适应白板。",
  "帧间隔是 requestAnimationFrame 回调的采样，慢帧定义为超过 50 ms。",
  "种板、持久位置回读和截图在计时窗之外。",
];

function summary(p95, frames) {
  return {
    attempts: 30,
    validAttempts: 30,
    failures: 0,
    timeouts: 0,
    samples: frames ? 600 : 30,
    p50: p95 * 0.9,
    p95,
    p99: p95 * 1.1,
    worst: p95 * 1.2,
    over50: frames ? 7 : null,
  };
}

function run({ values = {}, version = "1.0.17", fingerprint = "e" } = {}) {
  const editions = [{ id: "ii", version, packageSha256: fingerprint.repeat(64) }];

  return {
    schema: 1,
    mode: "baseline",
    startedAt: "2026-11-28T04:00:00.000Z",
    finishedAt: "2026-11-28T05:00:00.000Z",
    runtimeVerified: true,
    environment: structuredClone(environment),
    editions,
    fixtures: [{ ...fixture }],
    notes: [...notes],
    cases: editions.map(({ id }) => ({
      ...scopes,
      edition: id,
      expectedRounds: 30,
      warmups: Array.from({ length: 2 }, () => ({})),
      rounds: Array.from({ length: 30 }, () => ({})),
      seed: {
        objects: fixture.objects,
        geometrySha256: fixture.geometrySha256,
        image: { sha256: fixture.imageSha256 },
      },
    })),
    rows: metrics.map((metric) => ({
      ...scopes,
      metric,
      ii: summary(values[metric] ?? 100, metric.endsWith("-frames")),
    })),
    screenshots: [],
  };
}

test("compares Studio II releases and checks the current frame budget separately", () => {
  const before = run({ values: { "drag-latency": 90 } });
  const after = run({
    version: "1.0.18",
    fingerprint: "f",
    values: { "drag-latency": 70, "pan-frames": 50, "zoom-frames": 51 },
  });
  const report = buildBenchmarkComparison(before, after);
  const row = (metric) => report.rows.find((item) => item.metric === metric);

  assert.equal(report.comparable, true);
  assert.equal(report.rows.length, 12);
  assert.equal(row("drag-latency").deltaMs, -20);
  assert.equal(row("drag-latency").pass50, null);
  assert.equal(row("pan-frames").pass50, true);
  assert.equal(row("zoom-frames").pass50, false);
});

test("holds deltas when the archive, environment or measurement method differs", () => {
  const before = run();
  before.fixtures[0].archiveSha256 = "f".repeat(64);
  before.environment.dpr = 2;
  before.notes[2] = "其他画面探针";
  const report = buildBenchmarkComparison(before, run({ values: { "save-ui": 20 } }));
  const save = report.rows.find(({ metric }) => metric === "save-ui");

  assert.equal(report.comparable, false);
  assert.equal(save.deltaMs, null);
  assert.ok(report.checks.filter(({ passed }) => passed === false).length >= 3);
});

test("retains failed measurements and rejects incomplete comparison rounds", () => {
  const before = run();
  const after = run();
  const drag = after.rows.find(({ metric }) => metric === "drag-latency");
  Object.assign(drag.ii, { validAttempts: 29, timeouts: 1, samples: 29, p99: "Infinity" });
  const failure = buildBenchmarkComparison(before, after).rows.find(
    ({ metric }) => metric === "drag-latency",
  );

  assert.equal(failure.current.p99, "Infinity");
  assert.equal(failure.current.timeouts, 1);
  assert.equal(failure.deltaMs, null);

  after.cases[0].seed.geometrySha256 = "f".repeat(64);
  after.cases[0].rounds.pop();
  const report = buildBenchmarkComparison(before, after);

  assert.equal(report.comparable, false);
  assert.equal(report.rows.find(({ metric }) => metric === "pan-latency").deltaMs, null);
  assert.equal(report.rows.find(({ metric }) => metric === "pan-frames").pass50, null);
});

test("keeps comparable Studio II measurements from repeated runs", () => {
  const before = run();
  before.notes[1] += " 旧报告额外说明。";
  const report = buildBenchmarkComparison(before, run());

  assert.equal(report.comparable, true);
  assert.equal(report.rows.find(({ metric }) => metric === "drag-latency").deltaMs, 0);
});

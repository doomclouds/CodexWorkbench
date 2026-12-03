import { copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  escapeHtml,
  readBenchmarkScreenshot,
  reportNumber,
  writeBenchmarkPage,
} from "./report.mjs";
import { metrics } from "./results.mjs";

const rounds = 30;
const objectCount = 2_000;
const frameBudgetMs = 50;
const profile = "near";
const view = "overview";
const transportFields = ["node", "chromium", "channel", "headless", "timeoutMs", "workers"];
const machineFields = ["os", "cpu", "logicalCpus", "ramGiB", "dpr"];
const measurementNotes = [
  /浏览器使用/u,
  /交互前通过缩放菜单/u,
  /帧间隔是 requestAnimationFrame/u,
  /种板、持久位置回读/u,
];
const primaryMetrics = new Set([
  "drag-latency",
  "drag-frames",
  "pan-latency",
  "pan-frames",
  "zoom-latency",
  "zoom-frames",
  "save-ui",
]);
const labels = {
  "cold-paint": "冷开首绘",
  "cold-ready": "冷开可操作",
  "warm-paint": "重开首绘",
  "warm-ready": "重开可操作",
  "drag-latency": "拖动首次可见位移",
  "drag-frames": "拖动帧间隔",
  "pan-latency": "平移首次可见位移",
  "pan-frames": "平移帧间隔",
  "zoom-latency": "缩放首次可见变化",
  "zoom-frames": "缩放帧间隔",
  "save-ui": "松手到界面显示「已保存」",
  "save-http": "松手到 HTTP 响应结束",
};
const columns = ["基准运行", "对照运行"];
const sources = [
  { filename: "before-results.json", label: "基准运行原始 JSON" },
  { filename: "after-results.json", label: "对照运行原始 JSON" },
];
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  dateStyle: "medium",
  timeStyle: "medium",
});

function scope(record) {
  return record.profile === profile && record.view === view;
}

function studioPackage(run) {
  return run.editions.find(({ id }) => id === "ii");
}

function workCase(run) {
  return run.cases.find((entry) => entry.edition === "ii" && scope(entry));
}

function fixture(run) {
  return run.fixtures.find((item) => item.profile === profile);
}

function knownDigest(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/iu.test(value);
}

function sameDigest(first, second) {
  return knownDigest(first) && first === second;
}

function matchesSeed(input, scenario) {
  const seed = scenario?.seed;
  const matchesGeometry = sameDigest(input.geometrySha256, seed?.geometrySha256);
  const matchesImage = sameDigest(input.imageSha256, seed?.image?.sha256);

  return seed?.objects === objectCount && matchesGeometry && matchesImage;
}

function hasMatchingSeeds(run) {
  const input = fixture(run);
  if (input?.objects !== objectCount || !knownDigest(input.archiveSha256)) {
    return false;
  }

  return matchesSeed(input, workCase(run));
}

function hasPlannedRounds(run) {
  const { roundsPerCase, warmupsPerCase } = run.environment;
  const matchingMode = run.schema === 1 && run.mode === "baseline";
  if (!matchingMode || roundsPerCase !== rounds || !Number.isInteger(warmupsPerCase)) {
    return false;
  }

  const scenario = workCase(run);
  const expectedRounds = scenario?.expectedRounds === rounds;
  const actualRounds = scenario?.rounds?.length === rounds;
  const warmups = scenario?.warmups?.length === warmupsPerCase;

  return expectedRounds && actualRounds && warmups;
}

function hasVerifiedPackages(run) {
  return run.runtimeVerified === true && knownDigest(studioPackage(run)?.packageSha256);
}

function hasComparableEnvironment(run) {
  const { headless, workers, viewport } = run.environment;
  const knownViewport = Number.isFinite(viewport?.width) && Number.isFinite(viewport?.height);

  return headless === true && workers === 1 && knownViewport;
}

function sameFields(first, second, fields) {
  return fields.every((key) => first[key] !== undefined && first[key] === second[key]);
}

function methodSentences({ notes }) {
  return notes.flatMap((note) => note.split("。"));
}

function sameMethods(before, after) {
  const previous = methodSentences(before);
  const current = methodSentences(after);

  return measurementNotes.every((pattern) => {
    const sentence = current.find((note) => pattern.test(note));

    return sentence !== undefined && sentence === previous.find((note) => pattern.test(note));
  });
}

function compareSetup(before, after) {
  const oldEnv = before.environment;
  const newEnv = after.environment;
  const oldDigest = fixture(before)?.archiveSha256;
  const newDigest = fixture(after)?.archiveSha256;

  return [
    {
      label: "两次运行的工作量与种板校验通过",
      passed: hasMatchingSeeds(before) && hasMatchingSeeds(after),
    },
    {
      label: "两次运行的白板归档 SHA-256 一致",
      passed: sameDigest(oldDigest, newDigest),
    },
    {
      label: "两次运行的样本轮数与预热一致",
      passed:
        hasPlannedRounds(before) &&
        hasPlannedRounds(after) &&
        oldEnv.warmupsPerCase === newEnv.warmupsPerCase,
    },
    {
      label: "各次运行前后包指纹一致",
      passed: hasVerifiedPackages(before) && hasVerifiedPackages(after),
    },
    {
      label: "浏览器、Node.js 和串行配置一致",
      passed:
        hasComparableEnvironment(before) &&
        hasComparableEnvironment(after) &&
        sameFields(oldEnv, newEnv, transportFields),
    },
    {
      label: "主机、设备像素比和视口一致",
      passed:
        sameFields(oldEnv, newEnv, machineFields) &&
        sameFields(oldEnv.viewport ?? {}, newEnv.viewport ?? {}, ["width", "height"]),
    },
    { label: "观测和计时口径一致", passed: sameMethods(before, after) },
  ];
}

function complete(summary) {
  const hasRounds = summary?.attempts === rounds && summary.validAttempts === rounds;
  if (!hasRounds) {
    return false;
  }

  return summary.failures === 0 && summary.timeouts === 0 && Number.isFinite(summary.p95);
}

function difference(before, after, comparable) {
  if (comparable && complete(before) && complete(after)) {
    return after.p95 - before.p95;
  }

  return null;
}

function metricRow(metric, before, after, { comparable, currentVerified }) {
  const prior = before?.ii ?? null;
  const current = after?.ii ?? null;
  const primary = primaryMetrics.has(metric);
  const frame = metric.endsWith("-frames");

  return {
    metric,
    prior,
    current,
    primary,
    frame,
    pass50: frame && currentVerified && complete(current) ? current.p95 <= frameBudgetMs : null,
    deltaMs: difference(prior, current, comparable),
  };
}

export function buildBenchmarkComparison(before, after) {
  const checks = compareSetup(before, after);
  const comparable = checks.every(({ passed }) => passed);
  const currentVerified =
    hasMatchingSeeds(after) && hasPlannedRounds(after) && hasVerifiedPackages(after);
  const oldRows = new Map(before.rows.filter(scope).map((row) => [row.metric, row]));
  const newRows = new Map(after.rows.filter(scope).map((row) => [row.metric, row]));
  const rows = metrics.map((metric) =>
    metricRow(metric, oldRows.get(metric), newRows.get(metric), { comparable, currentVerified }),
  );

  return { rows, checks, comparable };
}

function stats(summary, label, frame) {
  const title = `<td class="percentiles" data-edition="${label}">`;
  if (!summary) {
    return `${title}—</td>`;
  }

  const { p50, p95, p99, attempts, validAttempts, failures, timeouts, samples, over50 } = summary;
  const slowRate = samples > 0 ? (over50 / samples) * 100 : 0;
  const counts = frame
    ? `${reportNumber(over50)}/${reportNumber(samples)} 慢帧（${reportNumber(slowRate)}%）`
    : `${reportNumber(samples)} 个有效样本`;

  return `${title}${reportNumber(p50)} / <strong>${reportNumber(p95)}</strong> / ${reportNumber(p99)}
    <small>${reportNumber(validAttempts)}/${reportNumber(attempts)} 轮 · ${reportNumber(failures)} 失败 · ${reportNumber(timeouts)} 超时</small>
    <small>${counts}</small></td>`;
}

function renderDelta(delta, summary, label) {
  const title = `<td class="delta" data-detail="${label}">`;
  if (delta === null) {
    return `${title}—</td>`;
  }

  const sign = delta > 0 ? "+" : "";
  const color = { "-1": "comparison-lower", 1: "comparison-higher" }[Math.sign(delta)] ?? "";
  const percent = summary.p95 > 0 ? `${sign}${reportNumber((delta / summary.p95) * 100)}%` : "—";

  return `${title}<span class="${color}">${sign}${reportNumber(delta)} ms<small>${percent}</small></span></td>`;
}

function targetStatus(pass, label) {
  const messages = { true: "达标", false: "未达标", null: "待验证" };
  const className = { true: "pass", false: "miss", null: "pending" };

  return `<span class="target-status ${className[pass]}">${label} · ${messages[pass]}</span>`;
}

function tableRow(record) {
  const { metric, prior, current, frame, primary, pass50, deltaMs } = record;
  const budget = frame ? targetStatus(pass50, "20 Hz（≤ 50 ms）") : "";

  return `<tr><th scope="row">${labels[metric]}</th>
    ${stats(prior, columns[0], frame)}${stats(current, columns[1], frame)}
    ${renderDelta(deltaMs, prior, "p95 变化")}
    ${primary ? `<td class="targets">${budget}</td>` : ""}</tr>`;
}

function table(rows, primary) {
  const headings = columns.map(
    (label) => `<th scope="col">${label}<small>p50 / p95 / p99</small></th>`,
  );

  return `<table class="measurement comparison-metrics"><thead><tr><th scope="col">观测项</th>
    ${headings.join("")}<th scope="col">p95 变化</th>
    ${primary ? '<th scope="col">帧预算</th>' : ""}</tr></thead>
    <tbody>${rows.map(tableRow).join("\n")}</tbody></table>`;
}

function summaryText({ rows, comparable }) {
  const scopeLabel = "2,000 对象整板视角。";
  if (!comparable) {
    return `${scopeLabel}两次运行的可比条件有待确认，详见下方核对记录。`;
  }

  const measured = rows.filter(({ deltaMs }) => deltaMs !== null);
  const lower = measured.filter(({ deltaMs }) => deltaMs < 0).length;
  const frames = rows.filter(({ frame }) => frame);
  const within = frames.filter(({ pass50 }) => pass50).length;

  return `${scopeLabel}${lower}/${measured.length} 项可比指标的 p95 下降，${within}/${frames.length} 项帧间隔 p95 达到 50 ms 预算。`;
}

function section(title, explanation, rows, primary) {
  const passed = rows.every(({ deltaMs }) => deltaMs !== null);
  const index = primary ? 0 : 1;

  return {
    title,
    summary: [explanation, `BENCHMARK_MEASUREMENTS_${index}`],
    status: passed ? "done" : "partial",
    statusText: passed ? "已核对" : "见逐项状态",
    data: table(rows, primary),
  };
}

function runLine(run, label) {
  const build = studioPackage(run);
  const { viewport, dpr, node, chromium } = run.environment;
  const when = dateFormat.format(new Date(run.finishedAt));
  const info = `${viewport?.width} × ${viewport?.height} · DPR ${dpr} · Chrome ${chromium} · Node.js ${node}`;

  return {
    label,
    value: `${when} · ${build?.version} · ${info} · 运行包 SHA-256 ${build?.packageSha256}`,
  };
}

function archiveLine(run, label) {
  const input = fixture(run);

  return {
    label,
    value: `${reportNumber(input?.archiveBytes)} 字节 · SHA-256 ${input?.archiveSha256}`,
  };
}

function verification(comparison, before, after, qa) {
  const config = comparison.checks.map(({ label, passed }) => ({
    label,
    value: passed ? "已核对" : "需复核",
  }));
  const runEnv = after.environment;
  const rounds = `每版 ${runEnv.roundsPerCase} 轮，预热 ${runEnv.warmupsPerCase} 轮`;

  return {
    summary: [
      "p95 变化为对照运行减基准运行。按 20 Hz 的 50 ms 帧间隔预算单独检查对照运行。",
      "开板沿用各版本的默认相机。拖动、平移和缩放从适应整板开始。帧间隔采样采用 requestAnimationFrame，慢帧为超过 50 ms 的有效间隔。",
      "HTTP 项为松手到 MoveObjects 网络响应结束。界面保存、网络回执和持久位置回读是三个不同检查点。",
      "同机浏览器在无头模式下访问本机回环服务。实际显示器刷新、Codex 宿主和跨设备网络的性能需要另外采集。",
      ...(qa.notes ?? []),
    ],
    rows: [
      {
        label: "本轮机器",
        value: `${runEnv.os} · ${runEnv.cpu} · ${runEnv.ramGiB} GiB · ${rounds}`,
      },
      runLine(before, columns[0]),
      runLine(after, columns[1]),
      archiveLine(before, "基准运行白板归档"),
      archiveLine(after, "对照运行白板归档"),
      ...config,
      ...(qa.checks ?? []),
    ],
  };
}

function shotFor(run, directory, label) {
  const shot = run.screenshots.find((entry) => entry.edition === "ii" && scope(entry));
  if (!shot) {
    return undefined;
  }

  return readBenchmarkScreenshot(directory, shot, run.fixtures, label);
}

async function inputs(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

async function copySource(source, destination) {
  if (resolve(source) !== resolve(destination)) {
    await copyFile(source, destination);
  }
}

export async function writeBenchmarkComparisonReport(previous, current, directory, qa = {}) {
  const [before, after] = await Promise.all([inputs(previous), inputs(current)]);
  const comparison = buildBenchmarkComparison(before, after);
  const pictures = await Promise.all([
    shotFor(before, dirname(previous), columns[0]),
    shotFor(after, dirname(current), columns[1]),
  ]);
  const actualPictures = pictures.filter(Boolean);
  const mainRows = comparison.rows.filter(({ primary }) => primary);
  const supporting = comparison.rows.filter(({ primary }) => !primary);
  const sections = [
    section(
      "主要指标",
      "单位为毫秒，负差值代表耗时下降。失败和超时会保留在计数，缺少完整样本的比较以短横线表示。",
      mainRows,
      true,
    ),
    section(
      "开板与网络回执",
      "辅助观测用于理解开板、保存网络和界面确认的变化。",
      supporting,
      false,
    ),
  ];
  const allPictures = actualPictures.length === columns.length;
  sections.push({
    title: "同场景实测截图",
    summary: "使用各次运行计时结束后采集的整板截图。",
    status: allPictures ? "done" : "partial",
    statusText: `${actualPictures.length}/${columns.length} 张`,
    images: actualPictures,
  });
  const report = {
    project: "Luming Studio II",
    title: "整板交互性能对照",
    summary: summaryText(comparison),
    delivery: comparison.comparable
      ? "两份 Studio II 结果的测试数据、运行环境和观测口径已核对。"
      : "可比条件差异已标注，两次测量值可分别查看。",
    sections,
    verification: verification(comparison, before, after, qa),
    date: dateFormat.format(new Date(after.finishedAt)),
  };
  await mkdir(directory, { recursive: true });
  await Promise.all([
    copySource(previous, join(directory, sources[0].filename)),
    copySource(current, join(directory, sources[1].filename)),
  ]);
  const css = await readFile(new URL("./comparison-report.css", import.meta.url), "utf8");

  return writeBenchmarkPage(report, directory, sources, css);
}

async function main(args) {
  const [before, after, directory, qaFile] = args;
  if (args.length < 3 || args.length > 4) {
    throw new Error(
      "Usage: node benchmarks/comparison-report.mjs <before-results.json> <after-results.json> <report-directory> [qa.json]",
    );
  }

  const qa = qaFile ? await inputs(qaFile) : {};
  const output = await writeBenchmarkComparisonReport(before, after, directory, qa);
  process.stdout.write(`${output}\n`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await main(process.argv.slice(2));
}

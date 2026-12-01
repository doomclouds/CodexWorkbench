import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const columnsPerGroup = 2;
const rowsPerGroup = 3;
const groupsPerRow = 3;
const padding = 24;
const titleRoom = 28;
const itemGap = 24;
const groupGap = 48;
const defaultRowGap = 96;
const identifier = /^[A-Za-z0-9_-]{1,128}$/u;

function validId(value) {
  return typeof value === 'string' && identifier.test(value);
}

function claimId(ids, id) {
  if (!validId(id) || ids.has(id)) {
    throw new Error(`对象 ID 无效或重复（${id}）。`);
  }
  ids.add(id);
}

function groupLayout(group, ids) {
  claimId(ids, group.id);
  if (typeof group.title !== 'string' || !group.title.trim()) {
    throw new Error(`分区 ${group.id} 需要可辨认的标题。`);
  }
  const { items } = group;
  if (!Array.isArray(items) || !items.length || items.length > columnsPerGroup * rowsPerGroup) {
    throw new Error(`分区 ${group.id} 默认两列、最多三行。请按阅读主题拆组。`);
  }

  const widths = [0, 0];
  const heights = [];
  for (const [index, item] of items.entries()) {
    claimId(ids, item.id);
    if (![item.width, item.height].every((value) => Number.isFinite(value) && value > 0)) {
      throw new Error(`对象 ${item.id} 需要有效的世界坐标宽高。`);
    }
    const column = index % columnsPerGroup;
    const row = Math.floor(index / columnsPerGroup);
    widths[column] = Math.max(widths[column], item.width);
    heights[row] = Math.max(heights[row] ?? 0, item.height + titleRoom);
  }

  const width = padding * 2 + widths[0] + (widths[1] ? itemGap + widths[1] : 0);
  const height =
    padding * 2 +
    titleRoom +
    heights.reduce((sum, value) => sum + value, 0) +
    itemGap * (heights.length - 1);
  return { ...group, widths, heights, width, height };
}

function placeGroup(group, x, y) {
  const section = {
    id: group.id,
    type: 'section',
    label: group.title,
    bounds: { x, y, w: group.width, h: group.height },
  };
  const items = group.items.map(({ id, width, height, type = 'html' }, index) => {
    const column = index % columnsPerGroup;
    const row = Math.floor(index / columnsPerGroup);
    const left = x + padding + (column ? itemGap + group.widths[0] : 0);
    const previousHeight = group.heights.slice(0, row).reduce((sum, value) => sum + value, 0);
    const top = y + padding + titleRoom * 2 + previousHeight + row * itemGap;
    return { id, type, parentId: group.id, bounds: { x: left, y: top, w: width, h: height } };
  });
  return [section, ...items];
}

export function planLayout({ boardId, anchor, groups, rowGap = defaultRowGap }) {
  if (!validId(boardId) || !anchor || ![anchor.x, anchor.y].every(Number.isFinite)) {
    throw new Error('提供实际白板 ID 和可用的章节左上世界坐标。');
  }
  if (!Array.isArray(groups) || groups.length === 0) {
    throw new Error('为章节列出至少一个可独立阅读的图组。');
  }
  if (!Number.isFinite(rowGap) || rowGap < groupGap) {
    throw new Error('章节内换行间距至少为 48 个画布单位。');
  }

  const ids = new Set();
  const layouts = groups.map((group) => groupLayout(group, ids));
  const objects = [];
  let y = anchor.y;
  for (let start = 0; start < layouts.length; start += groupsPerRow) {
    const row = layouts.slice(start, start + groupsPerRow);
    let x = anchor.x;
    for (const group of row) {
      objects.push(...placeGroup(group, x, y));
      x += group.width + groupGap;
    }
    y += Math.max(...row.map(({ height }) => height)) + rowGap;
  }
  return { boardId, objects };
}

export function verifyLayout(plan, pages, revision) {
  if (
    typeof revision !== 'string' ||
    !/^\d+$/u.test(revision) ||
    !Array.isArray(pages) ||
    !pages.length ||
    pages.some(
      ({ artifact, items }) =>
        artifact?.id !== plan.boardId || artifact.revision !== revision || !Array.isArray(items),
    ) ||
    pages.at(-1).nextCursor
  ) {
    throw new Error('提供 artifact_read 同板同版的完整 summary 页和写入回执的保存版次。');
  }

  const observed = pages.flatMap(({ items }) => items);
  const actual = new Map(observed.map((item) => [item.id, item]));
  const expected = new Map(plan.objects.map((item) => [item.id, item]));
  const issues = [];
  if (actual.size !== observed.length) {
    issues.push('回读包含重复对象，检查分页。');
  }
  for (const object of expected.values()) {
    const item = actual.get(object.id);
    if (!item) {
      issues.push(`缺少 ${object.id}。`);
    } else if (item.type !== object.type || (item.parentId || undefined) !== object.parentId) {
      issues.push(`${object.id} 的类型或所归分区与计划不同。`);
    } else if (
      !item.bounds ||
      (item.bounds.rotation ?? 0) !== 0 ||
      Object.keys(object.bounds).some((key) => item.bounds[key] !== object.bounds[key])
    ) {
      issues.push(`${object.id} 的保存坐标或尺寸与计划不同。`);
    }
  }
  for (const item of observed) {
    if (expected.get(item.parentId)?.type === 'section' && !expected.has(item.id)) {
      issues.push(`${item.id} 被保存到计划分区，但未登记在图组内。`);
    }
  }
  if (issues.length) {
    throw new Error(issues.join('\n'));
  }
  return { boardId: plan.boardId, revision, matchedObjects: expected.size };
}

function read(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, readback, revision] = process.argv;
  try {
    const plan = planLayout(read(input));
    const result = readback ? verifyLayout(plan, read(readback), revision) : plan;
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}

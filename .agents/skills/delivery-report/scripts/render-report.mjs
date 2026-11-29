import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const [inputName, outputName] = process.argv.slice(2);
if (!inputName || !outputName) throw new Error('Usage: node render-report.mjs <input.json> <output.html>');
const inputPath = resolve(inputName), outputPath = resolve(outputName);
if (inputPath === outputPath) throw new Error('Input and output must be different files.');
const data = JSON.parse(await readFile(inputPath, 'utf8'));
const template = await readFile(new URL('../assets/report-template.html', import.meta.url), 'utf8');
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
function text(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} must be nonempty text.`);
  return esc(value);
}
function paragraphs(value, className = '') {
  if (value === undefined) return '';
  return (Array.isArray(value) ? value : [value]).map(item => `<p${className ? ` class="${className}"` : ''}>${text(item, 'paragraph')}</p>`).join('');
}
function links(items) {
  return (items ?? []).map(item => {
    const url = new URL(item.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Report links must use HTTP(S) without embedded credentials.');
    return `<a href="${esc(url.href)}">${text(item.label, 'link label')}</a>`;
  }).join(' · ');
}
let imageCount = 0;
async function shot(item) {
  const label = text(item.label, 'image label');
  const bytes = await readFile(resolve(dirname(inputPath), item.path));
  let mime;
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime = 'image/jpeg';
  else if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') mime = 'image/webp';
  else throw new Error(`Not a supported image: ${item.path}`);
  imageCount++;
  return `<figure><button class="picture" type="button" aria-label="放大查看：${label}"><img src="data:${mime};base64,${bytes.toString('base64')}" alt="${label}" loading="lazy"></button><figcaption><b>${label}</b>${item.caption === undefined ? '' : esc(item.caption)}</figcaption></figure>`;
}
async function gallery(items, single = false) {
  if (!items?.length) return '';
  return `<div class="${single && items.length === 1 ? 'single' : 'shots'}">${(await Promise.all(items.map(shot))).join('')}</div>`;
}
text(data.project, 'project'); text(data.summary, 'summary');
if (!Array.isArray(data.sections) || !data.sections.length) throw new Error('sections must be a nonempty array.');
const labels = { done: '已验证', partial: '部分完成', pending: '待确认' };
const sections = [];
for (const [index, section] of data.sections.entries()) {
  if (!Object.hasOwn(labels, section.status)) throw new Error('Section status must be done, partial or pending.');
  const title = text(section.title, 'section title');
  if (section.summary === undefined) throw new Error('Every section needs a summary.');
  let body = paragraphs(section.summary);
  if (!body) throw new Error('Every section needs a nonempty summary.');
  for (const pair of section.comparisons ?? []) {
    body += paragraphs(pair.explanation);
    if (!pair.before || !pair.after) throw new Error('A comparison needs both before and after images.');
    body += `<div class="shots">${await shot(pair.before)}${await shot(pair.after)}</div>`;
  }
  body += await gallery(section.images, true);
  if (section.details) body += `<details><summary>${text(section.details.summary || '查看补充验证', 'details summary')}</summary>${paragraphs(section.details.paragraphs)}${await gallery(section.details.images)}</details>`;
  body += paragraphs(section.note, 'note');
  if (section.links?.length) body += `<p>${links(section.links)}</p>`;
  sections.push(`<section id="item-${index + 1}"><header><h2>${String(index + 1).padStart(2, '0')} · ${title}</h2><span class="badge${section.status === 'done' ? '' : ' pending'}">${text(section.statusText || labels[section.status], 'status text')}</span></header>${body}</section>`);
}
const title = text(data.title || '修复报告', 'title');
const verification = data.verification;
const checks = verification ? `<div class="checks"><h2>验证与范围</h2>${paragraphs(verification.summary)}${verification.rows?.length ? `<details><summary>查看必要验证记录</summary><dl>${verification.rows.map(row => `<dt>${text(row.label, 'verification label')}</dt><dd>${text(row.value, 'verification value')}</dd>`).join('')}</dl></details>` : ''}</div>` : '';
const slots = {
  pageTitle: `${esc(data.project)} · ${title}`,
  eyebrow: `${esc(data.project)}${data.version ? ` · ${esc(data.version)}` : ''}`,
  title,
  summary: esc(data.summary),
  delivery: `${paragraphs(data.delivery, 'release')}${data.links?.length ? `<p class="release">${links(data.links)}</p>` : ''}`,
  navigation: data.sections.map((section, index) => `<a href="#item-${index + 1}">${text(section.navTitle || section.title, 'navigation title')}</a>`).join(''),
  sections: sections.join('\n'),
  checks,
  footer: `${data.date ? `${esc(data.date)} · ` : ''}本地离线报告，图片已内嵌。点击图片放大，按 Esc 关闭。`,
  scriptHash: createHash('sha256').update(template.match(/<script>([\s\S]*?)<\/script>/)[1]).digest('base64'),
};
const html = template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
  if (!Object.hasOwn(slots, name)) throw new Error(`Unknown template slot: ${name}`);
  return slots[name];
});
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, html, 'utf8');
console.log(JSON.stringify({ output: outputPath, sections: data.sections.length, images: imageCount, bytes: Buffer.byteLength(html), sha256: createHash('sha256').update(html).digest('hex') }));

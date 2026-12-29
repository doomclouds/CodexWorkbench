import { readReport, run } from './report.mjs';

run(() => {
  const [input, ...extra] = process.argv.slice(2);
  if (!input || extra.length) {
    throw new Error('用法 node check-report.mjs <report.html 或 report.json>');
  }
  return readReport(input).summary;
});

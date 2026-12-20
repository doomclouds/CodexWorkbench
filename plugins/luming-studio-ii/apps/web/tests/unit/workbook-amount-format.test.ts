import { update } from '@fortune-sheet/core';
import { expect, test } from 'vitest';

test.each([
  [22500.55, '2万2500.55', '2万2500.55'],
  [-22500.55, '-2万2500.55', '-2万2500.55'],
  [10000, '1万', '1.00万'],
  [10000.55, '1万0000.55', '1万0000.55'],
  [100000000, '1亿', '1.00亿'],
  [100010000, '1亿0001万', '1亿0001.00万'],
  [100010000.55, '1亿0001万0000.55', '1亿0001万0000.55'],
  [8000, '8000', '8000.00'],
  [0, '0', '0.00'],
  [120002500.23, '1亿2000万2500.23', '1亿2000万2500.23'],
  [100010001, '1亿0001万0001', '1亿0001万0001.00'],
  [9999.999, '9999.999', '1.00万'],
  [99999999.999, '9999万9999.999', '1.00亿'],
  [1e-7, '1e-7', '0.00'],
  [1e21, '10000000000000亿', '10000000000000.00亿'],
])('formats %s using the existing 万元 and 万元2位小数 formats', (value, raw, rounded) => {
  expect(String(update('w', value))).toBe(raw);
  expect(String(update('w0.00', value))).toBe(rounded);
});

test.each([
  ['w0', 9999.5, '1万'],
  ['w0.0', 9999.95, '1.0万'],
  ['W0.00', -9999.995, '-1.00万'],
  ['w0.0', 100010000, '1亿0001.0万'],
  ['w0.0', 100000000.55, '1亿0000.6'],
  ['w0.000000000', 10000.005, '1万0000.005000000'],
  ['w0.000000000', 1e-7, '0.000000100'],
  ['w0.000000000', 100010000, '1亿0001.000000000万'],
] as const)('formats %s at its selected precision for %s', (format, value, expected) => {
  expect(update(format, value)).toBe(expected);
});

test('retains the raw value type below the first unit and preserves nonnumeric text', () => {
  expect(update('w', 8000)).toBe(8000);
  expect(update('w', -8000)).toBe('-8000');
  expect(update('W', '001')).toBe('001');
  expect(update('w0.00', '普通文本')).toBe('普通文本');
});

test('preserves the supported precision of a saved custom number format', () => {
  const decimals = '0'.repeat(100);
  expect(update(`w0.${decimals}`, 10000)).toBe(`1.${decimals}万`);
});

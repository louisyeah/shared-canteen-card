const test = require('node:test');
const assert = require('node:assert/strict');
const {
  formatYuan,
  formatMoney,
  formatShortTime,
  formatFullTime
} = require('../miniprogram/utils/format');

test('formatYuan 只保留整数元', () => {
  assert.equal(formatYuan(10), '10');
  assert.equal(formatYuan(10.9), '10');
  assert.equal(formatYuan(-10), '-10');
  assert.equal(formatYuan(undefined), '0');
});

test('formatMoney 负数把负号放在 ¥ 之前', () => {
  assert.equal(formatMoney(-10), '-¥10');
  assert.equal(formatMoney(0), '¥0');
  assert.equal(formatMoney(12.8), '¥12');
  assert.equal(formatMoney(undefined), '¥0');
});

test('时间格式化补零并兼容 Date 与 ISO 字符串', () => {
  const date = new Date(2026, 0, 5, 8, 7);
  assert.equal(formatFullTime(date), '2026-01-05 08:07');
  assert.equal(formatShortTime(date), '01-05 08:07');
  assert.equal(formatFullTime(date.toISOString()), '2026-01-05 08:07');
});

test('无法解析的时间返回空字符串', () => {
  assert.equal(formatFullTime(''), '');
  assert.equal(formatShortTime('not-a-date'), '');
});

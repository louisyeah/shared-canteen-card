/** 金额单位：元（整数），仅做整数展示，不出现小数 */
function formatYuan(amount) {
  return String(Math.trunc(Number(amount || 0)));
}

/** 负余额显示为 -¥10，而不是 ¥-10 */
function formatMoney(amount) {
  const num = Math.trunc(Number(amount || 0));
  return num < 0 ? '-¥' + Math.abs(num) : '¥' + num;
}

/** 兼容 Date、ISO 字符串、云开发 $date 对象与毫秒时间戳 */
function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  if (typeof value === 'object' && value.$date) return new Date(value.$date);
  return new Date(value);
}

function formatShortTime(value) {
  const d = toDate(value);
  if (!d || isNaN(d.getTime())) return '';
  const pad = n => (n < 10 ? '0' + n : String(n));
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatFullTime(value) {
  const d = toDate(value);
  if (!d || isNaN(d.getTime())) return '';
  const pad = n => (n < 10 ? '0' + n : String(n));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 根据当前时间推荐餐别 */
function suggestMealType() {
  const hour = new Date().getHours();
  if (hour < 10) return 'breakfast';
  if (hour < 15) return 'lunch';
  return 'dinner';
}

module.exports = {
  formatYuan,
  formatMoney,
  formatShortTime,
  formatFullTime,
  suggestMealType
};

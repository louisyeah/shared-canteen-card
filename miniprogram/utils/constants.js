// 餐别与定价（金额单位：元，整数）
const MEAL_OPTIONS = [
  { key: 'breakfast', label: '早餐', price: 5, priceText: '¥5', countField: 'breakfastCount', icon: '🌅' },
  { key: 'lunch', label: '午餐', price: 10, priceText: '¥10', countField: 'lunchCount', icon: '☀️' },
  { key: 'dinner', label: '晚餐', price: 10, priceText: '¥10', countField: 'dinnerCount', icon: '🌙' }
];

const MEAL_MAP = {
  breakfast: MEAL_OPTIONS[0],
  lunch: MEAL_OPTIONS[1],
  dinner: MEAL_OPTIONS[2]
};

// 低于一顿午餐（¥10）即提示余额不足，允许继续记账为负
const LOW_BALANCE_THRESHOLD = 10;

const RECHARGE_PRESETS = [100, 200, 300, 500]; // 单位：元

const RECORD_TYPE_LABELS = {
  recharge: '充值',
  consume: '用餐核销',
  revoke_recharge: '撤销充值',
  revoke_consume: '撤销核销'
};

module.exports = {
  MEAL_OPTIONS,
  MEAL_MAP,
  LOW_BALANCE_THRESHOLD,
  RECHARGE_PRESETS,
  RECORD_TYPE_LABELS
};

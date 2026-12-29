/**
 * 共享饭卡账本 - 统一云函数入口
 * - 金额单位：元（整数），不做小数分账
 * - 所有读写走云函数，客户端无数据库直接权限
 * - 每个操作通过云函数上下文获取真实 openid，按绑定身份鉴权，全部留痕
 */
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const COLLECTION_MEMBERS = 'card_members';
const COLLECTION_RECORDS = 'ledger_records';

// 4 位共用成员，_id 固定；member_1 默认为管理员
const INITIAL_MEMBERS = [
  { _id: 'member_1', name: '本人', order: 1, isAdmin: true },
  { _id: 'member_2', name: '同事A', order: 2, isAdmin: false },
  { _id: 'member_3', name: '同事B', order: 3, isAdmin: false },
  { _id: 'member_4', name: '同事C', order: 4, isAdmin: false }
];

// 餐别定价（元，整数）
const MEALS = {
  breakfast: { label: '早餐', price: 5, countField: 'breakfastCount' },
  lunch: { label: '午餐', price: 10, countField: 'lunchCount' },
  dinner: { label: '晚餐', price: 10, countField: 'dinnerCount' }
};

const MAX_RECHARGE_YUAN = 10000; // 单次充值上限，防止误输入
const MAX_RECORDS = 100; // 云数据库单次查询上限
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function toTimestamp(value) {
  if (value == null) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object' && value.$date != null) return toTimestamp(value.$date);
  return 0;
}

/** 北京时间自然日序号，跨天边界以 UTC+8 为准 */
function beijingDayKey(ts) {
  return Math.floor((ts + BEIJING_OFFSET_MS) / DAY_MS);
}

function isTodayRecord(createdAt, nowTs) {
  const ts = toTimestamp(createdAt);
  return !!ts && beijingDayKey(ts) === beijingDayKey(nowTs);
}

/**
 * 撤销权限：管理员可撤销任意有效记录；
 * 普通成员仅可撤销「本人操作、属于本人、当天（北京时间）」的充值/核销记录
 */
function canRevokeRecord(viewer, record, nowTs) {
  if (!record || record.status !== 'active') return false;
  if (record.type !== 'recharge' && record.type !== 'consume') return false;
  if (!viewer.isBound) return false;
  if (viewer.isAdmin) return true;
  return record.memberId === viewer.memberId
    && record.operatorOpenid === viewer.openid
    && isTodayRecord(record.createdAt, nowTs);
}

function money(value) {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  return num < 0 ? '-¥' + abs : '¥' + abs;
}

function isMemberId(id) {
  return INITIAL_MEMBERS.some(item => item._id === id);
}

function fail(code, message) {
  return { ok: false, code, message };
}

function getViewer(openid, members) {
  const bound = members.find(m => m.openid && m.openid === openid) || null;
  return {
    openid,
    memberId: bound ? bound._id : '',
    name: bound ? bound.name : '',
    isAdmin: bound ? !!bound.isAdmin : false,
    isBound: !!bound
  };
}

/** 返回给客户端时不暴露 openid 明文 */
function sanitizeViewer(viewer) {
  return {
    memberId: viewer.memberId,
    name: viewer.name,
    isAdmin: viewer.isAdmin,
    isBound: viewer.isBound
  };
}

function sanitizeRecord(record) {
  if (!record) return record;
  const { operatorOpenid, revokedBy, ...safe } = record;
  return safe;
}

function sanitizeMembers(members, openid) {
  return members.map(m => ({
    _id: m._id,
    name: m.name,
    order: m.order,
    isAdmin: !!m.isAdmin,
    bound: !!m.openid,
    isSelf: !!openid && m.openid === openid,
    totalRecharge: m.totalRecharge || 0,
    totalConsumed: m.totalConsumed || 0,
    balance: m.balance || 0,
    breakfastCount: m.breakfastCount || 0,
    lunchCount: m.lunchCount || 0,
    dinnerCount: m.dinnerCount || 0,
    updatedAt: m.updatedAt
  }));
}

async function getMembers() {
  const res = await db.collection(COLLECTION_MEMBERS)
    .orderBy('order', 'asc')
    .limit(20)
    .get();
  return res.data;
}

/**
 * 幂等初始化成员账本：4 条成员文档不存在时补建，已存在保留余额、绑定与历史
 */
async function ensureMembers() {
  let existing = [];
  try {
    const res = await db.collection(COLLECTION_MEMBERS).field({ _id: true }).limit(20).get();
    existing = res.data || [];
  } catch (err) {
    if (err && err.errCode && err.errCode !== -502005) throw err;
  }
  const exists = new Set(existing.map(m => m._id));
  for (const item of INITIAL_MEMBERS) {
    if (exists.has(item._id)) continue;
    try {
      await db.collection(COLLECTION_MEMBERS).add({
        data: {
          _id: item._id,
          name: item.name,
          order: item.order,
          isAdmin: item.isAdmin,
          openid: '',
          totalRecharge: 0,
          totalConsumed: 0,
          balance: 0,
          breakfastCount: 0,
          lunchCount: 0,
          dinnerCount: 0,
          createdAt: db.serverDate(),
          updatedAt: db.serverDate()
        }
      });
    } catch (addErr) {
      // 并发补建时可能已存在，忽略 -502005
      if (!addErr || !addErr.errCode || addErr.errCode !== -502005) {
        console.warn('[ensureMembers] skip:', item._id, addErr && (addErr.errCode || addErr.message));
      }
    }
  }
}

async function getRecords(query = {}, limit = 30, skip = 0) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), MAX_RECORDS);
  const safeSkip = Math.min(Math.max(Number(skip) || 0, 0), 1000);
  try {
    const res = await db.collection(COLLECTION_RECORDS)
      .where(query)
      .orderBy('createdAt', 'desc')
      .orderBy('_id', 'desc')
      .skip(safeSkip)
      .limit(safeLimit)
      .get();
    return res.data;
  } catch (err) {
    console.warn('[getRecords]', err.errCode || err.message);
    return [];
  }
}

function buildSummary(members) {
  return members.reduce((acc, m) => {
    acc.totalRecharge += m.totalRecharge || 0;
    acc.totalConsumed += m.totalConsumed || 0;
    acc.totalBalance += m.balance || 0;
    acc.totalMeals += (m.breakfastCount || 0) + (m.lunchCount || 0) + (m.dinnerCount || 0);
    return acc;
  }, { totalRecharge: 0, totalConsumed: 0, totalBalance: 0, totalMeals: 0 });
}

/** 充值/核销/改名均仅限本人操作，管理员也不例外 */
function checkOperateTarget(viewer, memberId) {
  if (!viewer.isBound) {
    return fail('NOT_BOUND', '请先绑定你的成员身份后再操作');
  }
  if (memberId !== viewer.memberId) {
    return fail('FORBIDDEN_TARGET', '只能为自己的成员登记充值或核销');
  }
  return null;
}

exports.main = async (event = {}) => {
  const action = event.action;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID || '';

  try {
    await ensureMembers();
    const members = await getMembers();
    const viewer = getViewer(openid, members);

    // ---------- 查询总览 ----------
    if (action === 'getLedger') {
      const nowTs = Date.now();
      const records = (await getRecords({}, event.recordLimit || 30, 0))
        .map(r => sanitizeRecord({ ...r, canRevoke: canRevokeRecord(viewer, r, nowTs) }));
      return {
        ok: true,
        viewer: sanitizeViewer(viewer),
        members: sanitizeMembers(members, openid),
        records,
        summary: buildSummary(members),
        serverTime: nowTs
      };
    }

    // ---------- 查询流水（含已撤销记录，支持筛选与分页） ----------
    if (action === 'getRecords') {
      const query = {};
      if (event.memberId && isMemberId(event.memberId)) query.memberId = event.memberId;
      if (event.type === 'revoke') {
        query.type = _.in(['revoke_recharge', 'revoke_consume']);
      } else if (event.type && ['recharge', 'consume', 'revoke_recharge', 'revoke_consume'].includes(event.type)) {
        query.type = event.type;
      }
      const limit = Math.min(Math.max(Number(event.limit) || 20, 1), 50);
      const skip = Math.min(Math.max(Number(event.skip) || 0, 0), 1000);
      // 多取一条判断是否还有下一页
      const nowTs = Date.now();
      const rows = await getRecords(query, limit + 1, skip);
      const hasMore = rows.length > limit;
      const page = (hasMore ? rows.slice(0, limit) : rows)
        .map(r => sanitizeRecord({ ...r, canRevoke: canRevokeRecord(viewer, r, nowTs) }));
      return { ok: true, records: page, hasMore };
    }

    // ---------- 绑定成员身份 ----------
    if (action === 'bindMember') {
      const { memberId } = event;
      if (!isMemberId(memberId)) return fail('INVALID_MEMBER', '请选择有效的成员');
      const result = await db.runTransaction(async transaction => {
        const res = await transaction.collection(COLLECTION_MEMBERS).doc(memberId).get();
        const member = res.data;
        if (!member) return fail('MEMBER_NOT_FOUND', '成员账本不存在');
        if (member.openid === openid) {
          return { ok: true, memberId, name: member.name, isAdmin: !!member.isAdmin, alreadyBound: true };
        }
        if (member.openid) {
          return fail('ALREADY_BOUND', `${member.name}已绑定其他微信账号，请联系管理员解绑后再绑定`);
        }
        await transaction.collection(COLLECTION_MEMBERS).doc(memberId).update({
          data: { openid, updatedAt: db.serverDate() }
        });
        return { ok: true, memberId, name: member.name, isAdmin: !!member.isAdmin };
      });
      return result;
    }

    // ---------- 管理员解绑成员身份 ----------
    if (action === 'unbindMember') {
      if (!viewer.isAdmin) return fail('FORBIDDEN', '仅管理员可解绑成员账号');
      const { memberId } = event;
      if (!isMemberId(memberId)) return fail('INVALID_MEMBER', '请选择有效的成员');
      if (memberId === viewer.memberId) return fail('CANNOT_UNBIND_SELF', '不能解绑当前管理员账号');
      await db.collection(COLLECTION_MEMBERS).doc(memberId).update({
        data: { openid: '', updatedAt: db.serverDate() }
      });
      return { ok: true, memberId };
    }

    // ---------- 用餐核销（事务保证原子性，允许透支记账） ----------
    if (action === 'consume') {
      const { memberId, mealType } = event;
      if (!isMemberId(memberId)) return fail('INVALID_MEMBER', '请选择有效的用餐人员');
      const meal = MEALS[mealType];
      if (!meal) return fail('INVALID_MEAL', '请选择有效的餐别');
      const permission = checkOperateTarget(viewer, memberId);
      if (permission) return permission;

      const result = await db.runTransaction(async transaction => {
        const memberRes = await transaction.collection(COLLECTION_MEMBERS).doc(memberId).get();
        const member = memberRes.data;
        if (!member) return fail('MEMBER_NOT_FOUND', '成员账本不存在');

        const cost = meal.price;
        const newBalance = (member.balance || 0) - cost;
        await transaction.collection(COLLECTION_MEMBERS).doc(memberId).update({
          data: {
            balance: newBalance,
            totalConsumed: (member.totalConsumed || 0) + cost,
            [meal.countField]: (member[meal.countField] || 0) + 1,
            updatedAt: db.serverDate()
          }
        });

        const addRes = await transaction.collection(COLLECTION_RECORDS).add({
          data: {
            type: 'consume',
            status: 'active',
            memberId,
            memberName: member.name,
            mealType,
            mealLabel: meal.label,
            amount: cost,
            direction: -1,
            remark: '',
            relatedRecordId: '',
            operatorOpenid: openid,
            operatorName: viewer.name,
            createdAt: db.serverDate(),
            revokedAt: null,
            revokedBy: '',
            revokedByName: ''
          }
        });

        return {
          ok: true,
          recordId: addRes._id,
          memberName: member.name,
          mealLabel: meal.label,
          amount: cost,
          balance: newBalance,
          isNegative: newBalance < 0,
          needRecharge: newBalance < MEALS.lunch.price
        };
      });
      return result;
    }

    // ---------- 充值登记 ----------
    if (action === 'recharge') {
      const { memberId, amount, remark = '' } = event;
      if (!isMemberId(memberId)) return fail('INVALID_MEMBER', '请选择有效的充值人员');
      const yuan = Number(amount);
      if (!Number.isInteger(yuan) || yuan <= 0) {
        return fail('INVALID_AMOUNT', '充值金额需为大于 0 的整数（单位：元）');
      }
      if (yuan > MAX_RECHARGE_YUAN) {
        return fail('AMOUNT_TOO_LARGE', `单次充值不可超过 ${money(MAX_RECHARGE_YUAN)}，请核对后重试`);
      }
      if (String(remark).length > 50) return fail('INVALID_REMARK', '备注不能超过 50 个字');
      const permission = checkOperateTarget(viewer, memberId);
      if (permission) return permission;

      const result = await db.runTransaction(async transaction => {
        const memberRes = await transaction.collection(COLLECTION_MEMBERS).doc(memberId).get();
        const member = memberRes.data;
        if (!member) return fail('MEMBER_NOT_FOUND', '成员账本不存在');

        const newBalance = (member.balance || 0) + yuan;
        await transaction.collection(COLLECTION_MEMBERS).doc(memberId).update({
          data: {
            balance: newBalance,
            totalRecharge: (member.totalRecharge || 0) + yuan,
            updatedAt: db.serverDate()
          }
        });

        const addRes = await transaction.collection(COLLECTION_RECORDS).add({
          data: {
            type: 'recharge',
            status: 'active',
            memberId,
            memberName: member.name,
            mealType: '',
            mealLabel: '充值',
            amount: yuan,
            direction: 1,
            remark: String(remark).trim(),
            relatedRecordId: '',
            operatorOpenid: openid,
            operatorName: viewer.name,
            createdAt: db.serverDate(),
            revokedAt: null,
            revokedBy: '',
            revokedByName: ''
          }
        });

        return {
          ok: true,
          recordId: addRes._id,
          memberName: member.name,
          amount: yuan,
          balance: newBalance
        };
      });
      return result;
    }

    // ---------- 撤销充值或核销（管理员不限期；普通成员仅当天本人记录；原记录留痕 + 冲正流水） ----------
    if (action === 'revokeRecord') {
      if (!viewer.isBound) return fail('NOT_BOUND', '请先绑定你的成员身份后再操作');
      const { recordId, reason = '' } = event;
      if (!recordId) return fail('INVALID_RECORD', '缺少记录编号');
      if (String(reason).length > 50) return fail('INVALID_REMARK', '撤销原因不能超过 50 个字');

      const result = await db.runTransaction(async transaction => {
        let record;
        try {
          const recRes = await transaction.collection(COLLECTION_RECORDS).doc(recordId).get();
          record = recRes.data;
        } catch (err) {
          return fail('NOT_FOUND', '未找到该条流水记录');
        }
        if (!record) return fail('NOT_FOUND', '未找到该条流水记录');
        if (record.status === 'revoked') return fail('ALREADY_REVOKED', '该记录已被撤销');
        if (record.type !== 'recharge' && record.type !== 'consume') {
          return fail('NOT_REVOCABLE', '该类型记录不可撤销');
        }
        if (!canRevokeRecord(viewer, record, Date.now())) {
          if (record.memberId !== viewer.memberId) {
            return fail('FORBIDDEN', '只能撤销本人登记的流水，其他成员记录请联系管理员撤销');
          }
          if (record.operatorOpenid !== openid) {
            return fail('FORBIDDEN', '该记录由管理员代记，请联系管理员撤销');
          }
          return fail('REVOKE_EXPIRED', '普通成员仅可撤销当天（北京时间）的记录，更早的记录请联系管理员撤销');
        }

        const memberRes = await transaction.collection(COLLECTION_MEMBERS).doc(record.memberId).get();
        const member = memberRes.data;
        if (!member) return fail('MEMBER_NOT_FOUND', '成员账本不存在');

        const amount = Number(record.amount) || 0;
        const updateData = { updatedAt: db.serverDate() };
        if (record.type === 'recharge') {
          updateData.balance = (member.balance || 0) - amount;
          updateData.totalRecharge = (member.totalRecharge || 0) - amount;
        } else {
          updateData.balance = (member.balance || 0) + amount;
          updateData.totalConsumed = (member.totalConsumed || 0) - amount;
          const meal = MEALS[record.mealType];
          if (meal) {
            updateData[meal.countField] = Math.max(0, (member[meal.countField] || 0) - 1);
          }
        }
        await transaction.collection(COLLECTION_MEMBERS).doc(record.memberId).update({ data: updateData });

        await transaction.collection(COLLECTION_RECORDS).doc(recordId).update({
          data: {
            status: 'revoked',
            revokedAt: db.serverDate(),
            revokedBy: openid,
            revokedByName: viewer.name
          }
        });

        const addRes = await transaction.collection(COLLECTION_RECORDS).add({
          data: {
            type: 'revoke_' + record.type,
            status: 'active',
            memberId: record.memberId,
            memberName: member.name,
            mealType: record.mealType || '',
            mealLabel: record.type === 'recharge' ? '撤销充值' : '撤销核销',
            amount,
            direction: record.type === 'recharge' ? -1 : 1,
            remark: String(reason).trim(),
            relatedRecordId: recordId,
            operatorOpenid: openid,
            operatorName: viewer.name,
            createdAt: db.serverDate(),
            revokedAt: null,
            revokedBy: '',
            revokedByName: ''
          }
        });

        return {
          ok: true,
          recordId: addRes._id,
          memberName: member.name,
          balance: updateData.balance
        };
      });
      return result;
    }

    // ---------- 修改称呼（仅本人） ----------
    if (action === 'renameMember') {
      const { memberId, name } = event;
      if (!isMemberId(memberId)) return fail('INVALID_MEMBER', '请选择有效的成员');
      if (!viewer.isBound) return fail('NOT_BOUND', '请先绑定你的成员身份后再操作');
      if (memberId !== viewer.memberId) return fail('FORBIDDEN', '只能修改自己的称呼');
      const cleanName = String(name || '').trim();
      if (!cleanName || cleanName.length > 12) {
        return fail('INVALID_NAME', '姓名需为 1~12 个字');
      }
      await db.collection(COLLECTION_MEMBERS).doc(memberId).update({
        data: { name: cleanName, updatedAt: db.serverDate() }
      });
      return { ok: true, memberId, name: cleanName };
    }

    return fail('UNKNOWN_ACTION', '未知操作');
  } catch (err) {
    console.error('[cardApi]', action, err);
    return fail('SERVER_ERROR', '操作失败，请稍后重试');
  }
};

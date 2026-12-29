# 共享饭卡账本（shared-canteen-card）

一个供 **4 人共用同一张食堂饭卡** 的微信原生小程序：各自登录、自行充值与用餐核销、余额与餐次实时汇总、全量流水留痕、支持撤销冲正。

本项目是**记账 / 核销工具**，不对接真实支付与食堂刷卡系统；余额按「累计充值 − 累计消费」计算，**允许透支为负**。

## 功能

| 模块 | 说明 |
| --- | --- |
| 总览 | 4 位成员的余额、累计充值、累计消费、早/午/晚餐次数，以及全员合计；低于 ¥10 提示余额不足但不拦截 |
| 用餐核销 | 早餐 ¥5、午餐 ¥10、晚餐 ¥10；只能看到并操作**本人** |
| 充值登记 | 预设 100 / 200 / 300 / 500 元，可填备注；只能看到并操作**本人** |
| 流水 | 全员可见的分页流水，展示类型、成员、金额、时间、操作人与撤销状态 |
| 身份绑定 | 首次进入绑定成员（先到先得），`member_1` 为管理员；支持解绑、改称呼 |
| 撤销 | 撤销不删记录，改 `status: revoked` 并写入冲正流水；事务回滚余额、总额与餐次 |

### 权限规则

- 核销、充值、改称呼：仅限本人。
- 首页汇总、流水：全员可见。
- 管理员（`member_1`）：可撤销任意有效记录、解绑他人。
- 普通成员：可撤销「本人操作、属于本人、**北京时间当天**」的记录。

### 金额规则

最小单位为**元整数**，不记录到分。余额可为负，显示为 `-¥10` 形式。

## 技术栈

- 微信原生小程序（基础库 2.20.0，无第三方前端框架）
- 微信云开发：云数据库 + 云函数，`wx.cloud.DYNAMIC_CURRENT_ENV`
- 云函数 `cardApi` 统一收口所有读写，借助 `db.runTransaction` 保证原子性
- 前端 `miniprogram/services/ledger.js` 统一封装 `wx.cloud.callFunction`

## 目录结构

```
├── miniprogram/
│   ├── app.js / app.json / app.wxss
│   ├── pages/           # index 总览、consume 核销、recharge 充值、records 流水、bind 绑定
│   ├── services/        # ledger.js 云函数调用封装
│   └── utils/           # constants.js 常量、format.js 格式化
├── cloudfunctions/cardApi/
│   ├── index.js         # 全部 action、事务、权限与脱敏
│   └── package.json
├── .github/             # Issue / PR 模板、CI
├── preview.html         # 本地浏览器预览（localStorage 模拟 5 个微信身份）
├── project.config.json  # 微信开发者工具项目配置
└── LICENSE / README.md / CONTRIBUTING.md / CHANGELOG.md / SECURITY.md / CODE_OF_CONDUCT.md
```

## 快速开始

1. 用微信开发者工具导入本目录，把 `project.config.json` 的 `appid` 换成自己的小程序 AppID。
2. 在开发者工具中开通**云开发**，创建环境；云函数会自动使用当前环境（`DYNAMIC_CURRENT_ENV`），无需在源码里写死环境 ID。
3. 在云开发控制台创建两个集合，权限均设为**「仅管理端可读写」（ADMINONLY）**：
   - `card_members`：成员与绑定关系
   - `ledger_records`：流水记录
4. 建议创建以下索引：

   | 集合 | 索引名 | 字段 |
   | --- | --- | --- |
   | `card_members` | `idx_order` | `order` 升序 |
   | `card_members` | `idx_openid` | `openid` 升序 |
   | `ledger_records` | `idx_createdAt_desc` | `createdAt` 降序、`_id` 降序 |
   | `ledger_records` | `idx_memberId_createdAt` | `memberId` 升序、`createdAt` 降序 |
   | `ledger_records` | `idx_type_createdAt` | `type` 升序、`createdAt` 降序 |
   | `ledger_records` | `idx_memberId_type_createdAt` | `memberId` 升序、`type` 升序、`createdAt` 降序 |

5. 上传并部署 `cloudfunctions/cardApi`（勾选「云端安装依赖」），首次调用时 `ensureMembers()` 会自动写入 4 位初始成员。

也可直接用浏览器打开 `preview.html` 体验交互：它用 localStorage 模拟数据与 5 个微信身份，不依赖云环境，适合快速演示与回归对比。在线演示：<https://louisyeah.github.io/shared-canteen-card/preview.html>（GitHub Pages 由 `main` 分支根目录发布）。

## 云函数 API

`cardApi` 接收 `action` 参数，身份来自 `cloud.getWXContext().OPENID`，不信任客户端传入的身份。

| action | 说明 |
| --- | --- |
| `getLedger` | 4 位成员汇总与全员合计（脱敏返回） |
| `getRecords` | 分页流水，`createdAt desc, _id desc` 稳定排序 |
| `consume` | 用餐核销，事务写入流水并更新餐次 |
| `recharge` | 充值登记，限额 ¥10000 |
| `revokeRecord` | 撤销并写冲正流水，事务回滚汇总 |
| `bindMember` / `unbindMember` | 绑定 / 解绑微信身份 |
| `renameMember` | 修改本人称呼 |

返回体不含 `openid`、`operatorOpenid`、`revokedBy` 等身份字段。

## 开源与贡献

- 许可证：[MIT](LICENSE)
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)
- 行为准则：[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- 安全政策：[SECURITY.md](SECURITY.md)
- 变更记录：[CHANGELOG.md](CHANGELOG.md)

欢迎提交 Issue 与 Pull Request。

## 说明与免责

- 本仓库**不包含**任何 AppSecret、云环境 ID、体验成员名单或内部运维档案；这些属于部署方私有配置。
- 项目仅作内部记账用途，不构成支付、财务或审计系统；账目准确性由使用者自行核对。

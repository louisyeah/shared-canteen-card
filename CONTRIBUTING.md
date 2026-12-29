# 贡献指南

感谢你愿意改进「共享饭卡账本」。本项目采用 [MIT](LICENSE) 许可证，参与贡献即表示你同意遵守 [行为准则](CODE_OF_CONDUCT.md)。

## 参与方式

- **报告问题**：在 Issues 中提交，建议使用 [Bug 报告模板](.github/ISSUE_TEMPLATE/bug_report.md)，附上复现步骤、开发者工具版本、基础库版本与截图。
- **提出建议**：使用 [功能建议模板](.github/ISSUE_TEMPLATE/feature_request.md)，说明使用场景与预期行为。
- **提交代码**：Fork 仓库 → 新建分支 → 提交 → 发起 Pull Request，并填写 [PR 模板](.github/PULL_REQUEST_TEMPLATE.md)。

提交 Issue / PR 前请先搜索已有条目，避免重复。

## 开发环境

- 微信开发者工具（建议 2.02 及以上），基础库 2.20.0
- Node.js（仅用于云函数语法检查与本地脚本，云端依赖由「云端安装依赖」处理）
- 一个属于自己的小程序 AppID 与云开发环境

按 [README 快速开始](README.md#快速开始) 配置好两个集合与索引后，即可在模拟器中运行。若只想验证交互，可直接打开 `preview.html`。

## 代码约定

- 前端为微信原生小程序，**不引入第三方框架与 npm 包**；WXSS 避免使用 `gap`、`inset` 等基础库兼容性不确定的属性。
- 所有数据库读写必须经 `cloudfunctions/cardApi/index.js`，前端只通过 `miniprogram/services/ledger.js` 调用；不要在小程序端直接操作集合。
- 身份一律取自 `cloud.getWXContext().OPENID`，禁止信任客户端传入的 openid；返回值需脱敏。
- 涉及余额、总额、餐次的写入必须使用 `db.runTransaction`，撤销必须生成冲正流水而非删除记录。
- 金额最小单位为**元整数**，不引入小数与分；余额允许为负。
- 常量集中放在 `miniprogram/utils/constants.js`，格式化放在 `miniprogram/utils/format.js`。
- 提交信息使用约定式前缀：`feat:` / `fix:` / `docs:` / `refactor:` / `test:` / `chore:`，例如 `fix: 修复流水分页排序不稳定`。

## 提交前自检

1. `node --check` 检查所有改动的 `.js` 文件，`node --test tests/format.test.js` 运行工具函数单元测试，再运行 `python3 scripts/check_repo.py` 做结构、样式与敏感信息自检；
2. 开发者工具中确认无编译错误、五个页面可正常渲染；
3. 回归核心链路：绑定 → 充值 → 核销 → 流水 → 撤销 → 余额回滚；
4. 确认未提交 AppSecret、云环境 ID、体验成员名单、`project.private.config.json` 或任何内部档案；
5. `git status` 确认工作区干净且只含预期改动。

CI 会在 PR 上自动执行语法检查、单元测试与结构校验，详见 `.github/workflows/ci.yml`。

## 许可证

贡献的代码同样以 MIT 许可证发布。

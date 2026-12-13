# PoE Temple Copilot

Local-first desktop companion for Path of Exile 2 temple construction. Evidence-based playbooks for 0.5+ only; no game automation or speculative collapse predictor.

本地神庙搭建助手。公开攻略与代码，私人实战记录及优化不公开。

当前有 Windows x64 试用构建，可录入棋盘、回放历史并试用女王短线。Hydra 和高增益蛇链提供部分摆放候选，PoE2 1.0 实机验收待完成。完成项及剩余工作见 [P0 进度与验收](TASKS.md)。项目范围与证据要求见 [DESIGN.md](DESIGN.md) 和 [RESEARCH.md](RESEARCH.md)。

## 本地开发

需要 Node.js 22.13+ 或 Node.js 24+。运行 `npm ci` 安装依赖，`npm run dev` 启动桌面应用。提交前运行 `npm run format:check`、`npm run lint`、`npm run typecheck`、`npm test` 和 `npm run build`。

开始新一轮后，依次记录摆放完成和不穩定后。实机验证按 [VALIDATION.md](VALIDATION.md) 记录，每步改动会自动写进本轮步骤。通过「回放轮次」查看当时的地图，或用历史导入和导出在本地迁移记录。

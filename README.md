# PoE Temple Copilot

Local-first desktop companion for Path of Exile 2 temple construction. Evidence-based playbooks for 0.5+ only; no game automation or speculative collapse predictor.

本地神庙搭建助手。公开攻略与代码，私人实战记录及优化不公开。

Status: initial development; not yet validated in-game. See DESIGN.md and RESEARCH.md for scope and evidence gates.

## 本地开发

需要 Node.js 22.13+ 或 Node.js 24+。运行 `npm ci` 安装依赖，`npm run dev` 启动桌面应用。提交前运行 `npm run format:check`、`npm run lint`、`npm run typecheck`、`npm test` 和 `npm run build`。

开始新一轮后，依次记录摆放完成和不穩定后。通过「回放轮次」查看当时的地图，或用历史导入和导出在本地迁移记录。

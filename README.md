# PoE Temple Copilot

Local-first desktop companion for Path of Exile 2 temple construction. Evidence-based playbooks for 0.5+ only; no game automation or speculative collapse predictor.

本地神庙搭建助手。公开攻略与代码，私人实战记录及优化不公开。

当前有 Windows x64 试用构建，可录入棋盘、回放历史并试用女王短线。Hydra 和蛇链提供部分摆放候选，PoE2 1.0 实机验收待完成。完成项及剩余工作见 [P0 进度与验收](TASKS.md)。项目范围与证据要求见 [DESIGN.md](DESIGN.md) 和 [RESEARCH.md](RESEARCH.md)。

## 本地开发

需要 Node.js 22.13+ 或 Node.js 24+。运行 `npm ci` 安装依赖，`npm run dev` 启动桌面应用。提交前运行 `npm run format:check`、`npm run lint`、`npm run typecheck`、`npm test` 和 `npm run build`。

开始新一轮后，依次记录摆放完成和不穩定后。实机验证按 [VALIDATION.md](VALIDATION.md) 记录，每步改动会自动写进本轮步骤。通过「回放轮次」查看当时的地图，或用历史导入和导出在本地迁移记录。

## 1.0 蛇链起步

新存档默认蛇链。已有存档在顶部「攻略」切到「蛇链」，保留原棋盘。无需录入天赋。在可摆放阶段选择「自动跟随盘面」，手动选阶段只切换讲解，不改变落子规则。

按当前模板，先核对建築師之室是否在 3,5。到位后分铺双链，助手会在两侧只差一个目标房时指出潜在合链位，即使还没抽到这张牌。提示来自模板推断，落子前仍需核对游戏内连线、消耗房与闭环风险。合链后转入维护提示。

2026-12-20 复查了 [Guides Factory 的 1.0 更新](https://guides-factory.com/guides/poe2-temple-guide)，内容侧重女王与工坊收益路线。未找到足以替换[现有蛇链资料](strategies/research/deck-snake-1.0.md)的新版逐轮实测，保留原模板和候选标记。

从女王短线转蛇链时，切换攻略即可沿用现有棋盘。9×9 蛇链模板会先从女王端逐格提示清理中路，保留模板入口主干，遇到分支先核对。游戏里实际拆掉后再点击记录，若因不穩定消失则在开庙后的记录阶段更新。直路连到建築師不算完成蛇链。这是本地模板转换建议，未验证建筑师刷新机制。

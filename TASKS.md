# P0 进度与验收

按原始 P0 的 11 项交付物计，5 项工程功能已实现，6 项仍需补齐。以下状态以已合入主分支的代码为准。1.0 游戏内验收仍待完成。游戏名词以 [PoE2DB 繁中](https://poe2db.tw/tw/Atziris_Temple)为准，见 DESIGN.md「游戏名词」。

## 已实现（5 项）

- [x] Electron 桌面应用。
- [x] 手动编辑神廟棋盘、房间和实际连线。房名按 PoE2DB 三语房间表匹配，表外名称会提示。
- [x] 本地 JSON 存档及轮次快照，包含手牌、推荐、实际操作、版本和反馈。
- [x] 历史回放与 JSON 导入导出，可查看摆放前、摆放后和不穩定后的棋盘。
- [x] Windows x64 解压运行 ZIP 已由 CI 生成并检查压缩包。Windows 启动和游戏内操作见待验收项。

Issues [#1–#8](https://github.com/restartgr/poe-temple-copilot/issues?q=is%3Aissue+is%3Aclosed) 的修复已随 [PR #9](https://github.com/restartgr/poe-temple-copilot/pull/9) 合入。[主分支构建记录](https://github.com/restartgr/poe-temple-copilot/actions/runs/48704792056)

## 部分实现（6 项）

| P0 项目 | 当前能力 | 待完成 |
| --- | --- | --- |
| 本轮房间牌及聖徽录入 | 手动录入房间牌，保留重复牌。聖徽用文本记录，能按 PoE2DB 三语名称识别普希瓦爾聖徽并给出提示。 | 结构化录入 9 种聖徽的数量和使用目标，将其纳入推荐。 |
| Hydra | 识别已摆放生产链的局部前缀，有下一张牌时推荐相邻候选。 | 核实并实现中央通道起手、供电覆盖、T3/T4 升级、约 11 格消耗区、核心保护与成型维护。 |
| 高增益蛇链 | 在手选的外圈末端检查指揮官候选，支持一种历史记录驱动的补房。 | 核实并实现外圈起手与转角、内圈与合链、增益房优先级、核心保护和消耗房补充。 |
| 搭建阶段识别 | 阿茲里短线根据本轮目标和连通状态定下一步。Hydra 识别局部生产链进度。蛇链阶段由玩家手选。 | 识别 Hydra 的起手、扩张和维护阶段，以及蛇链的外圈、内圈和维护阶段。 |
| 动态摆放推荐 | 根据已录入的棋盘和手牌给出房间、坐标、排序、理由和证据。无可靠覆盖时提示证据缺口。 | 处理实际通道牌开口、房间连接约束和多张牌的使用顺序。补上必须留空的位置、应跳过的牌和聖徽使用条件。 |
| 不穩定后修复 | 阿茲里短线可按更新后的图重算。蛇链可检查上一轮确认不穩定、原格已空、邻房仍在且手上有同类牌的单连接末房。 | 核实并实现 Hydra 供电和断链修复，以及蛇链中段断口、多格损失和成型维护。 |

Hydra 和蛇链候选分别由 [hydra.ts](src/advisor/hydra.ts) 和 [snake.ts](src/advisor/snake.ts) 生成。当前两份策略 JSON 的通用 `rules` 数组为空，代码直接读取包中的策略专用配置。覆盖范围及来源见 [Hax Hydra](strategies/research/hax-hydra.md)、[SnooBAE85 蛇链](strategies/research/snoobae85-snake.md) 和 [Spud 阿茲里与鑄造師](strategies/research/spud-temple.md)。[PR #10](https://github.com/restartgr/poe-temple-copilot/pull/10)

## 待验收

- [ ] 补核 0.5+ 原始录像，提取可追溯的起手、发牌应对、保护和维护规则。0.5.5 和 1.0 的策略候选分别核验。
- [ ] 用阿茲里短线核对棋盘方向、随机门和通道牌开口、实际连边，以及完成「皇家通道室」后解锁阿茲里密室的流程。房名和开门前置以 PoE2DB 为准。当前路线按路徑（Path）做距离排序，皇家通道室只比较玩家录入的高亮格。[PR #11](https://github.com/restartgr/poe-temple-copilot/pull/11) · [PoE2DB](https://poe2db.tw/tw/Atziris_Temple)
- [ ] 在 Windows 解压运行，完成摆放、房间不穩定、保存重开、历史回放和导出，以及存档目录只读时的关窗弹框；在 PoE2 1.0 实机验证策略的摆放与多轮维护。

## 后续优先级

- [ ] P1 Sulozor 蓝图导入导出、游戏浮窗。
- 截图、图标识别和 OCR 暂缓，继续手动录入。调研结论与 GGG 规则见 RESEARCH.md「截图识别（暂缓）」。
- [ ] P2/P3 私人策略优化、不穩定统计和假设检验。个人数据及私有研究留在本地。

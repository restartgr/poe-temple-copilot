# [Feature/P0 gap] 历史回放、导出缺失；TASKS.md 勾选与实际不符

DESIGN.md P0 要求 "JSON 历史及回放"。目前只有 `<details><pre>JSON</pre>` 展示，没有：
- 在棋盘上回放某一轮的 before / afterPlacement / afterCollapse；
- 导出/导入单轮或全部历史（便于用户把数据带到 private/ 做分析）；
- 删除/编辑某一轮（误点"开始新一轮"后无法撤销，因为下一轮必须先记录坍塌后才能开始）；
- 每轮记录游戏版本、时间戳（`Round` 只有 `strategyVersion`，P2 要求按游戏版本分层，这个字段缺失会导致数据以后无法分层）。

**建议**: `Round` 增加 `createdAt`、`gameVersion`、`schemaVersion`；实现只读回放视图和导出。TASKS.md 中"Local JSON storage and round snapshots"可以保持勾选，但另起一项"History replay/export"。

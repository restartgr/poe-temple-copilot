# [Design] `advise()` 要求整盘完全相等，实际几乎不可能命中；房间牌输入未规范化

**位置**: `src/advisor/index.ts:2-5`, `src/renderer/src/main.tsx`（房间牌 textarea）

- `canonical(r.match) === canonical(board)` 比较的是**整张棋盘**（所有房间、连接、房间牌、徽章、尺寸）。真实对局中整盘完全一致的概率接近 0，规则引擎即使录入了经验证规则也基本不会触发。
- 房间牌 `e.target.value.split('\n')` 会保留空行、`\r`（Windows 粘贴）、前后空格；`canonical` 不做 trim / 规范化，"Smithy" 与 "Smithy " 不相等。房间类型同样是自由文本（`Golem Works` / `golemworks` / `魔像工坊`）。
- 重复房间牌会让 `hydra` 产生相同 key 的候选（`c.cell+c.card+c.anchor`）→ React key 冲突警告、重复按钮。

**建议**
- 规则 match 改成"模式"：局部子图/锚点 + 所需房间牌（包含关系）+ 可选条件，而不是全量快照。先定 schema 再录入攻略。
- 引入房间类型目录（id + 中英名称别名），编辑器用下拉选择；房间牌也从目录选择或做 `trim`、去空、去重、别名归一。
- 加正向测试：一条 verified 规则在匹配局面下确实输出建议（目前只有"弃权"测试）。

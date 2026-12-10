# [Bug] 版本门槛逻辑与设计相反：1.0 默认放行、0.6+ 被拒、advise 不拦 0.4

**位置**: `src/advisor/hydra.ts:13`, `src/shared/model.ts:5`, `src/advisor/index.ts:4`

- `hydra()` 条件 `!/^0\.5(?:\.|$)/.test(v) && v !== '1.0'`：只放行 `0.5.x` 和 `1.0`。但 RESEARCH.md/HYDRA.md 明确 "0.5.5 不自动视为 1.0 兼容"，而 `initial.board.version` 默认就是 `'1.0'` → 默认状态下就会给出未验证的 1.0 候选。
- "0.5+" 的目标下 `0.6`、`0.5`以上的其它版本会被直接拒绝。
- `advise()` 只做 `r.version === board.version` 字符串相等，没有 "≥0.5 / 禁止 0.4" 的下限：规则 version=`0.4` 且棋盘 version=`0.4` 时会照常输出建议，违反 AGENTS.md "No 0.4 strategy"。
- 版本是自由文本输入，`0.5.5 `（尾空格）、`v0.5.5` 都会静默失效。

**建议**
- 抽出 `src/shared/version.ts`：解析 semver-ish 版本，`isSupported(v)` = `>=0.5 && 不在 blockedVersions`；1.0 需由攻略文件显式声明支持（如 playbook 增加 `supportedVersions`）。
- 默认版本改成 `''`/未选择，UI 用下拉或校验输入。
- `advise()` 和 `hydra()` 共用同一门槛；补测试：`0.4` 两边都拒、`1.0` 未声明时拒、`0.5.5` 放行、带空格输入被规范化。

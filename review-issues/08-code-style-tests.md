# [Maintainability] 代码被压成单行，难以审查/维护；测试覆盖薄弱

- `src/renderer/src/main.tsx` 的整个 UI 在一行 JSX 里（第 20 行几千字符），`main/index.ts` 的 save handler、`advisor/index.ts` 也都是单行。状态变量用 `S/P/R/E/Q/T/L/K/N` 单字母命名。diff 基本无法 review，Codex/人都很难做局部修改。
- `index.html`、`style.css`、`strategies/*.json` 没有结尾换行。

**建议**
- 加 Prettier + ESLint（typescript-eslint、react-hooks 插件），一次性格式化提交（单独 commit，方便 blame 忽略）。
- 拆分组件：`BoardView`、`RoomEditor`、`CardsPanel`、`AdvicePanel`、`HistoryPanel`；状态逻辑抽成 reducer（纯函数，可测）。
- 测试补充：
  - `advisor.test.ts` 里 "rejects old version" 实际测的是 `0.4 !== 1.0` 的不等，而不是"0.4 被拒"——换成两边都是 0.4 的用例（目前会失败，见版本门槛 issue）。
  - hydra：多锚点、已连接的链（golemworks → depot 分支）、房间牌重复/大小写、越界格。
  - 存储层：损坏文件、`.bak` 恢复、并发保存顺序。

# [Bug] 读取 session.json / strategies/*.json 无校验，任何损坏都会让应用整体不可用

**位置**: `src/main/index.ts:9,11`, `src/renderer/src/main.tsx:10,13`

1. `session.json` 解析失败（写到一半断电、手改出错）→ `load` 抛错 → 渲染层 `ready` 永远为 false，只显示错误；不会尝试 `.bak`，用户也没有恢复入口。
2. 读到的 session 没有结构校验/迁移：旧版本缺 `size`、`cards` 等字段时 `Array.from({length: b.size*b.size})`、`b.cards.join` 会崩或画空网格。`Session` 没有 `schemaVersion`。
3. 策略文件：`Promise.all` 中任一 JSON 坏掉 → 全部失败，应用打不开；结构不对（如缺 `rules`）时 `advise()` 在渲染中抛错 → 白屏（没有 ErrorBoundary）。
4. 同 id 的策略包重复时会重复输出建议。

**建议**
- 加 `schemaVersion` + 纯函数 `parseSession(unknown): Session`（可用 zod 或手写校验），失败时尝试 `.bak`，再失败把原文件改名为 `session.corrupt-<ts>.json` 后以空 session 启动并提示用户。
- 策略逐个加载、逐个校验，坏文件跳过并在 UI 列出警告。
- 渲染层加 ErrorBoundary。
- 用合成数据加 main 存储层单测（把 fs/路径逻辑抽到可测试的纯模块）。

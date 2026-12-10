# [Bug] 每次按键都整文件写盘，`.bak` 只保留"上一次按键"，备份形同虚设；无单实例锁

**位置**: `src/renderer/src/main.tsx:11`, `src/main/index.ts:10`

- `useEffect(..., [s, ready])` 在每次状态变化（输入版本号、房间牌 textarea 的每个字符）都触发 save；每次 save 都 `copyFile → .bak` + 整个 session（含不断增长的 history 快照）pretty-print 写盘。
- 结果：`.bak` 与主文件只差一个按键，不能防止"误操作/逻辑 bug 写坏数据"；历史越长 IO 越重。
- 没有 `app.requestSingleInstanceLock()`：用户双开两个窗口时两个进程交替覆盖同一 `session.json`，造成数据丢失。
- Windows 上 `rename` 覆盖可能因杀软/索引占用报 `EPERM/EBUSY`，目前没有重试，直接把错误显示给用户。

**建议**
- 渲染层 debounce（~500ms）+ 窗口关闭前 flush。
- 备份改为按时间/按轮次轮转（如保留最近 N 个 `session.<ts>.json`，或每次"开始新一轮"时快照）。
- 加单实例锁，第二实例聚焦已有窗口。
- rename 遇 EPERM/EBUSY 时短暂重试。

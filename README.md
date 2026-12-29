# PoE Temple Copilot

> **项目已搁置，蛇链目标没有做成。** 2026-12-23 按[新的参考资料](strategies/research/a-temple-solver.md)改进过接链规则，还没有实测。请不要把 App 的摆法建议当成可靠攻略。
>
> Shelved. Chain rules were revised on 2026-12-23 but not tested in game. The snake layout goal was not achieved; do not treat the placement advice as a reliable guide.

## 项目结果

**做到了：** 能记录棋盘、手牌和每轮塌房，能回放历史，能按手牌给出摆法建议。

**没做到：** 照着 App 搭不出蛇链。实测 21 轮，后 7 轮改用新打法（不打建築師，从門廳左右各铺一条链），结束时两条链合计仍只有 5 间房。

**原因：**

- 塌房和建築師落点的规则没有找到可靠的完整来源。现有资料版本不一，有些互相矛盾。
- 模拟用了没有验证的假设。模拟里链会持续变长，实测没有，所以模拟结果不能证明打法有效。
- 实测样本少，只能看出倾向。例如塌的多半是末端的房间或路徑，但具体塌哪一间、建築師会落在哪里，仍不确定。

还没解决的问题、各自的依据和以后怎么查，见 [蛇链没解决的问题](OPEN-PROBLEMS.md)。

以下是搁置前的说明，仅供参考，其中的蛇链打法没有被证明有效。

## 原项目说明

Local-first desktop companion for Path of Exile 2 temple construction. Evidence-based playbooks for 0.5+ only; no game automation or speculative collapse predictor.

本地神庙搭建助手。公开攻略与代码，私人实战记录及优化不公开。

最后的构建是 Windows x64 试用版，可录入棋盘、回放历史并试用女王短线。Hydra 和蛇链提供部分摆放候选，PoE2 1.0 实机验收没有完成。完成项及剩余工作见 [P0 进度与验收](TASKS.md)。项目范围与证据要求见 [DESIGN.md](DESIGN.md) 和 [RESEARCH.md](RESEARCH.md)。

## 本地开发

需要 Node.js 22.13+ 或 Node.js 24+。运行 `npm ci` 安装依赖，`npm run dev` 启动桌面应用。提交前运行 `npm run format:check`、`npm run lint`、`npm run typecheck`、`npm test` 和 `npm run build`。

开始新一轮后，依次记录摆放完成和不穩定后。实机验证按 [VALIDATION.md](VALIDATION.md) 记录，每步改动会自动写进本轮步骤。通过「回放轮次」查看当时的地图，或用历史导入和导出在本地迁移记录。

## 铁匠链

新存档默认「蛇链（就地升鑄造師）」，顶部「攻略」可以换成「铁匠链」（接到阿茲里之廳，把鑄造師锁在链里）、阿茲里短线或鑄造師 Hydra。换攻略保留原棋盘。

两种链都以 3 階以上的鑄造師间数为目标，做法、模拟和证据见 [smithy-chain.md](strategies/research/smithy-chain.md)：

- 蛇链不移动建築師，也不打他。先在棋盘上标出他的位置，再按本轮计划从門廳左右两侧接外链，多出的房放在旁边挡刀。
- 铁匠链把一头接到阿茲里之廳旁边的 0,4，中间的房就不会塌。空盘先在左边铺路，再从 0,2 往回交替放鑄造師和魔像工坊；已有链的盘面先接到 0,4，再把鑄造師一间一间换进去。做法和模拟见 [queen-chain.md](strategies/research/queen-chain.md)。

每次开庙后按实际结果记录塌掉的房间，下一轮会按新盘面重新计算。

早期照固定成品图铺链、把建築師刷到 3,3 的做法已经删除。成品图留在 `strategies/research/` 里，只用来检查接链规则。

## Windows 便携版更新

下面是更新机制的说明。

首次使用支持更新的版本时，关闭旧程序并解压到可写目录。沿用原目录的 data 文件夹。始终打开根目录 TempleCopilot.exe。程序启动后自动查询 GitHub 已发布的 Windows x64 包，在后台下载。切回 App 窗口时会再查（至少间隔 5 分钟，出错后间隔 30 分钟），其余时间每小时查一次。下载完成后，如果窗口 1 分钟没有操作，会先存档，再自动退出并用新版重新打开，窗口回到原来的位置；也可以点顶部按钮立即更新。摆牌途中、有没写完的内容或存档失败时不会自动重启。同一个版本只自动重启一次，没换成功就等你手动点或下次打开。未发布的 PR、草稿和工作流产物不会触发更新。

Beta 版接收更高的 beta.N 和正式版，正式版只接收更高的正式版。校验 GitHub 资产摘要、SHA256SUMS.txt、文件大小及便携版标记。发布包仍未签名，信任来源为本仓库的 GitHub Release。每个解压版本需要约 370 MiB，新版确认能打开后会自动删除更旧的版本，只留当前和上一个。若首次启动未成功加载存档界面，再次打开原快捷方式会回到上次已确认的版本。存档位于根目录 data，不随版本回滚。需要回到初始程序时，关掉程序后将 .temple-updates 文件夹改名。

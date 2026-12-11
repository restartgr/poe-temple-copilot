# Hax · Hydra 铁匠房

## 原始资料和证据

- [Hax 原视频](https://www.youtube.com/watch?v=HKO4Ims1lj0)的作者、发布日期和章节可核对。原视频索引显示 2026-09-19，文字整理显示 09-18，两者都在 [0.5.5 Forbidden Rites](https://www.youtube.com/watch?v=WMo3RYyr4vY)上线后。作者章节和实战说明支持按 0.5.5 研究，尚未从正片的客户端画面读到具体补丁后缀。
- [Exile Codex 的文字整理](https://exile.codex-wiki.com/guides/temple-is-easy-how-to-make-100-divines-per-hour-path-of)用于交叉核对。原视频有实际运行与完整成品章节，本次获取了作者章节、视频说明和二手文字，未逐帧验证正片，也未找到可归属于 Hax 这版的独立分享码。成品参考 [05:52](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=352s)，不能从成品反推出每一步。
- 1.0 [补丁说明](https://pathofexile2.com/community/post/683)及[可检索版本](https://guidesofexile.com/poe2/patch-notes-1-0)未列出这组房间的摆放、连接或升级重做，提到了神庙门和信标修复。1.0 候选是试用兼容。

## 分阶段操作

| 阶段 | 玩家可以尝试的操作 | 需要保留的条件或未知项 |
| --- | --- | --- |
| 起手 | 从游戏画面左下的固定入口出发，先录入已出现的通道和接点。Hax 讲的是从入口取得中央区域作为分支起点。 | 女王在入口的正对面。建筑师按本局录入。没有确认 Hax 第几回合从哪一格转向，或空盘各方向的牌面。见 [03:41](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=221s)。 |
| 消耗区 | 在生产链之外留出一块容易补充的区域。一轮有更合适的杂房牌时，考虑补回消耗区。 | 整理稿提到约 11 个格位，是示范安排。没逐格确认其布局、每轮数量和优先级。避免占用主链的供电通路和连接预留格。 |
| 生产链 | 已有 Smithy（如青銅工坊）时，检查能否接 Golem Works（如 Workshop）。链末端已有 Golem Works 时沿该条链继续接 Smithy，再接 Depot。 | 先核对游戏的可放置高亮及实际连接。牌缺失、接入方向不明或目标会意外与另一链相连时，保留空格。见 [00:26](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=26s)。 |
| 升级和供电 | 对照 [04:43](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=283s) 做发电机和房间升级。优先检查 Smithy 是否能接 Golem Works，并在游戏里核实相邻通道是否有电。 | [房间表](https://poe2db.tw/tw/Atziris_Temple)给出 Smithy 的升级关联，[Power 说明](https://poe2db.tw/us/Power)说明电经相连的通道传递。T4 还须满足 [0.5.0 的神庙 Atlas 门槛](https://poe2db.tw/us/Version_0.5.0)。发电半径、重叠覆盖和具体升级组合仍需按实盘确认。 |
| 保护供电 | 区分发电机本身、它到生产链的通道，以及可替换的周边房。文字整理把 Alchemy Lab 和其他房用于发电机周边，参考 [05:17](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=317s)。 | 不能根据章节把某种衔接视作永久保护。旗帜房的正式牌名、可用条件和与 Commander 的精确配对待核对。 |
| 经营 | 文字整理描述优先清理生产铁匠房，再选择能补充房间来源的 Commander 或 Spymaster。早期升级 Commander/Garrison 的讨论见 [06:07](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=367s)。 | 先读设备明确的清理/使用后失稳提示，再决定哪些房跳过。留出下一轮的补房余量。不能把作者的每小时收益或消耗格数当作产品承诺。 |
| 修复 | 对照摆放后和坍塌后实盘。若只丢了生产链末房，先重新录入当前发牌，再用同类牌和仍存在的链端检查可摆放位置。若发电机或路径丢失，先确认供电，再考虑续生产房。 | 内部断链、多锚点和掉级后的原位合法性没有足够录像证据。以游戏提示为准。 |

## 徽章和缺牌

- 本轮缺生产牌时，先检查是否已经摆下合适的牌。可用 [Puhuarte 重掷徽章](https://poe2db.tw/us/Puhuartes_Medallion)时，按游戏说明考虑重掷剩余手牌，操作后重新录入结果。没有可用牌时保留目标格。
- [Uromoti 和 Quipolatl](https://poe2db.tw/us/Atziris_Temple#Medallions)分别用于额外房间和等级用途。只有实际提示允许且达成明确链条/升级目标时才考虑。Juatalotli 的文字描述针对下次单房失稳，是否能在该补丁取得以及对具体房间是否有效仍以游戏为准。
- 本实现把这四房顺序转成有版本、牌、锚点、空格和无额外相邻房限制的候选。消耗区、供电、清房、旗帜房以及徽章动作目前只提供上述人工判断依据。[策略包](../smithy-hydra.json)

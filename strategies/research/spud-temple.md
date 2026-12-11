# Spud the King · 女王速刷与铁匠转换

## 原始资料

- [Spud 原视频](https://www.youtube.com/watch?v=N7h7J-FhqHk)由 Spud the King 发布，索引日期 2026-09-21，处于 0.5.5 Forbidden Rites 期间。[Guides Factory](https://guides-factory.com/guides/poe2-temple-guide)记录其两种打法和画面可核对的项目。本次取得原视频元数据及文字整理，未逐帧核实 Spud 的每个格位，未找到已验证可归属于该视频的分享码。
- 补充来源 [Master T](https://www.youtube.com/watch?v=en1IMZvMJAg)，2026-10-09。作者说明从空盘演示，其章节点可复查，[07:54 走向女王](https://www.youtube.com/watch?v=en1IMZvMJAg&t=474s)、[15:40 建筑师](https://www.youtube.com/watch?v=en1IMZvMJAg&t=940s)、[19:53 继续接路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1193s)、[24:25 打女王](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1465s)和 [27:30 经营循环](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1650s)。阶段作为复核入口，具体牌型和开口必须看实盘。
- [1.0 补丁](https://guidesofexile.com/poe2/patch-notes-1-0)中仍可看到女王 Atlas 积分、信标和门的相关变化。0.5.5 报价、积分收益和用时都不作为 1.0 的预期。

## 判断与动作

| 阶段 | 优先动作 | 条件与拒绝理由 |
| --- | --- | --- |
| 起手 | 左下 Foyer 到正对面的女王是大方向，先确认建筑师所在格。以能连通目标且附带房更少的路径为规划目标。 | 当前卡片开口、可落格和已有可走边都以游戏为准。抽象相邻只能用于过滤。 |
| 建筑师 | 进本之前确认能到建筑师。有奖励选择且还需解锁女王时，优先确认 Royal Access Chamber 的可放位置和连通性。 | [房间说明](https://poe2db.tw/us/Atziris_Temple)表明完成 Royal Access Chamber 打开女王入口。画面中女王始终在 Foyer 对侧，建筑师可移动。 |
| 女王 | 完成 Royal Access Chamber，再确认能进入女王房，战后取得其徽章后开宝库。维护阶段优先保留进房短路与下一轮修复空间。 | 速刷核心是减少需要处理的额外房间。两个 Boss 会造成额外坍塌，攻略将建筑师与女王操作分轮。 |
| 缺牌与保护 | 保留下一步核心路径格。确认徽章有效和确实缺少关键牌时，按游戏说明考虑重掷。若是限制房问题，先核对 Hayoxi 对限制房的当前效果。 | 避免拿随机奖励牌占用核心路径或 Royal Access 预留格。可用的牺牲房位置取决于实际布局。 |
| 转铁匠 | 如果连续抽到能建立 Smithy–Workshop 路线的牌，先比较牌面、供电和后续维护条件，再从速刷路线转移或分出产线。Spud 的生产链和 Hax 的四房顺序相容；使用中应把专门给女王的短路与生产支线区分。 | Golem Works/Generator 对 Smithy 的作用可交叉核对 [Power](https://poe2db.tw/us/Power)。T3/T4 需要游戏实际达到的等级。不能拿单轮爆率代替维护成本。 |
| 修复 | 一轮结束后先核对实际丢失格和仍连着的节点。恢复通向当前目标的必经环节，再补收益房。 | 坍塌出的 Path 与真正空格要分别录入。尚无可复用的逐格女王修复规则。 |

这份资料用于核对路线阶段、皇家通道室条件和房间名称。

## 女王短线试用实现

选择「女王短线」，按游戏地图录入建筑师、已有房和真实连线。默认 9×9 中，左下入口的边内格是 `8,4`，正对的女王边内格是 `0,4`。入口已有房时先确认实机连线。选择建筑师或女王为本轮目标，程序从实际已连通房计算能接的下一张通道牌，用空格距离排序。

建筑师控制台给出觐见厅（Royal Access Chamber，繁中也称皇家通道室）后，先在游戏里选中它，再把游戏高亮的空格点到 Copilot 上。程序只从这些已录入的格比较位置。确认摆放觐见厅后，按游戏实际显示补记连线。女王轮要同时确认入口能走到觐见厅和女王房，两者可以从同一条主路分支。只连上女王房、觐见厅没接入时优先补觐见厅。完成觐见厅由玩家按游戏进度确认。

推荐的相邻关系列为候选，游戏内要核对可放置高亮和房间开口。程序不推算建筑师的移动、限制房的可放格或坍塌概率。0.5.5 录像作为来源，1.0 尚待实机对照。

- [Master T 起路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=474s)、[建筑师](https://www.youtube.com/watch?v=en1IMZvMJAg&t=940s)、[继续修路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1193s)
- [Diztoh 初始路线与轮换](https://www.youtube.com/watch?v=yzhgCGTVfZ4)
- [PoE2DB 皇家通道室前置](https://poe2db.tw/us/Atziri%2C_the_Red_Queen)及[繁中房名](https://poe2db.tw/tw/Atziris_Temple)

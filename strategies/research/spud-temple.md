# Spud the King · 阿茲里速刷与鑄造師转换

## 原始资料

- [Spud 原视频](https://www.youtube.com/watch?v=N7h7J-FhqHk)由 Spud the King 发布，索引日期 2026-09-21，处于 0.5.5 Forbidden Rites 期间。[Guides Factory](https://guides-factory.com/guides/poe2-temple-guide)记录其两种打法和画面可核对的项目。本次取得原视频元数据及文字整理，未逐帧核实 Spud 的每个格位，未找到已验证可归属于该视频的分享码。
- 补充来源 [Master T](https://www.youtube.com/watch?v=en1IMZvMJAg)，2026-10-09。作者说明从空盘演示，其章节点可复查，[07:54 走向阿茲里](https://www.youtube.com/watch?v=en1IMZvMJAg&t=474s)、[15:40 建築師](https://www.youtube.com/watch?v=en1IMZvMJAg&t=940s)、[19:53 继续接路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1193s)、[24:25 挑战阿茲里](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1465s)和 [27:30 经营循环](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1650s)。阶段作为复核入口，具体牌型和开口必须看实盘。
- [1.0 补丁](https://guidesofexile.com/poe2/patch-notes-1-0)中仍可看到阿茲里 Atlas 积分、信标和门的相关变化。0.5.5 报价、积分收益和用时都不作为 1.0 的预期。

## 判断与动作

| 阶段 | 优先动作 | 条件与拒绝理由 |
| --- | --- | --- |
| 起手 | 左下門廳（Foyer）到正对面的阿茲里的密室是大方向，先确认建築師之室所在格。以能连通目标且附带房更少的路径为规划目标。 | 当前卡片开口、可落格和已有可走边都以游戏为准。抽象相邻只能用于过滤。 |
| 建築師 | 进本之前确认能到建築師之室。击败建築師后可使用希波卡多的控制台放置限制房间；还需解锁阿茲里时，优先确认皇家通道室（Royal Access Chamber）的可放位置和连通性。 | 按 [PoE2DB 房间表](https://poe2db.tw/tw/Atziris_Temple#Rooms)，完成皇家通道室解锁进入阿茲里的密室，皇家通道室可通行后会不穩定。画面中阿茲里的密室始终在門廳对侧，建築師之室可移动。 |
| 阿茲里 | 按 [PoE2DB 阿茲里页面](https://poe2db.tw/tw/Atziri%2C_the_Red_Queen)，可以直接走到阿茲里的密室，但通往竞技场的门要等角色与皇家通道室互动后才会解锁。击败阿茲里后，她掉落阿茲里的聖徽，带到检查点的阿茲里的密室入口，用来解锁阿茲里的寶庫和六个皇家藏品。维护阶段优先保留进房短路与下一轮修复空间。 | 速刷核心是减少需要处理的额外房间。两个 Boss 会造成额外不穩定，攻略将建築師与阿茲里操作分轮。 |
| 缺牌与保护 | 保留下一步核心路径格。确认聖徽有效和确实缺少关键牌时，按游戏说明考虑重掷。若是限制房间问题，可考虑荷霖蔡聖徽（Hayoxi），按 [PoE2DB](https://poe2db.tw/tw/Atziris_Temple#Medallions) 它重骰神廟内的一间限制房间；普希瓦爾聖徽不会重骰限制房间。 | 避免拿随机奖励牌占用核心路径或皇家通道室预留格。0.5.0 起，可通行的限制房间在离开神廟时一定会不穩定。可用的獻祭室位置取决于实际布局。 |
| 转鑄造師 | 如果连续抽到能建立鑄造師–工坊（Smithy–Workshop，工坊是魔像工坊第 1 階）路线的牌，先比较牌面、供电和后续维护条件，再从速刷路线转移或分出产线。Spud 的生产链和 Hax 的四房顺序相容；使用中应把专门给阿茲里的短路与生产支线区分。 | 按 [PoE2DB 電力说明](https://poe2db.tw/tw/Power)，鑄造師由魔像工坊升级，也可以靠電力升级；鑄造師需要 1 座發電機，魔像工坊需要 2 座。房间默认最高第 3 階，第 4 階需在神廟天赋树解锁。不能拿单轮爆率代替维护成本。 |
| 修复 | 一轮结束后先核对实际丢失格和仍连着的节点。恢复通向当前目标的必经环节，再补收益房。 | 不穩定后变成路徑（Path）的格与真正空格要分别录入。尚无可复用的逐格阿茲里修复规则。 |

这份资料用于核对路线阶段、皇家通道室条件和房间名称。

## 阿茲里短线试用实现

选择「阿茲里短线」，按游戏地图录入建築師、已有房和真实连线。默认 9×9 中，左下門廳的边内格是 `8,4`，正对的阿茲里的密室边内格是 `0,4`。門廳已有房时先确认实机连线。选择建築師或阿茲里为本轮目标，程序从实际已连通房计算能接的下一张路徑牌，用空格距离排序。

希波卡多的控制台给出皇家通道室后，先在游戏里选中它，再把游戏高亮的空格点到 Copilot 上。程序只从这些已录入的格比较位置。确认摆放皇家通道室后，按游戏实际显示补记连线。阿茲里轮要确认門廳能走到皇家通道室和阿茲里的密室边内格，再确认实机连到了阿茲里的密室。与皇家通道室互动由玩家按游戏进度确认。

推荐的相邻关系列为候选，游戏内要核对可放置高亮和房间开口。程序不推算建築師之室的移动、限制房间的可放格或不穩定概率。0.5.5 录像作为来源，1.0 尚待实机对照。

- [Master T 起路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=474s)、[建築師](https://www.youtube.com/watch?v=en1IMZvMJAg&t=940s)、[继续修路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1193s)
- [Diztoh 初始路线与轮换](https://www.youtube.com/watch?v=yzhgCGTVfZ4)
- [PoE2DB 皇家通道室前置](https://poe2db.tw/tw/Atziri%2C_the_Red_Queen)及[房名](https://poe2db.tw/tw/Atziris_Temple#Rooms)

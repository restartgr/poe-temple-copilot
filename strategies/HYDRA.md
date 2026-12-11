# Hydra 鑄造師链 · 0.5.5 攻略与 1.0 试用候选

| 录像时间 | 出处与可核对内容 | 当前实现 |
| --- | --- | --- |
| [00:26](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=26s) | Hax 的章节给出四房顺序：Smithy → Golem Works → Smithy → Depot（鑄造師 → 魔像工坊 → 鑄造師 → 倉庫）。视频发布于 0.5.5 期间。按 [PoE2DB 升级表](https://poe2db.tw/tw/Atziris_Temple#Upgrades)，魔像工坊升级鑄造師，鑄造師升级軍械庫，倉庫是軍械庫的第 1 階。 | 从已录入的鑄造師链末端和当前房间牌推导下一张牌。链完成、缺牌、没有空格或相邻关系有歧义时，可以没有候选。 |
| [03:41](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=221s) | Hax 讲解前期路徑和獻祭室安排。 | 参考。空棋盘需要手动录入門廳、路徑和首个鑄造師房。 |
| [04:43](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=283s) | Hax 讲解發電機和鑄造師链升级。[PoE2DB 房间表](https://poe2db.tw/tw/Atziris_Temple)可核对鑄造師、青銅工坊、魔像工坊等名称。按 [PoE2DB 電力说明](https://poe2db.tw/tw/Power)，鑄造師需要 1 座發電機，魔像工坊需要 2 座。 | 参考。工具不推断電力、階級变化或哪些房间会不穩定。 |
| [05:52](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=352s) · [08:29](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=509s) | Hax 展示成型布局并讨论维护。 | 参考。若不穩定留下了仍可识别的链前缀，下一轮可继续生成补回末端的候选。内部断链和不明确的分支保留人工判断。 |

候选来自视频章节与[文字摘要](https://exile.codex-wiki.com/guides/temple-is-easy-how-to-make-100-divines-per-hour-path-of)。抽象网格的相邻检查只用于过滤候选，实际可摆放格与连接以游戏为准。先手动确认游戏里的摆放结果，再在工具里确认房间和连接。启用明确声明的 0.5.5、0.5.5h 与 1.0。1.0 沿用 0.5.5 的候选顺序，游戏内兼容性待验证。

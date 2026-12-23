# Evidence registry

候选资料（此前讨论的链接，尚未逐段审查视频或源码，不代表已确认内容）：

- Hax Hydra: https://www.youtube.com/watch?v=HKO4Ims1lj0
- 高增益蛇链（玩家反馈实际搭建有问题，已不用于攻略包）: https://www.youtube.com/watch?v=wUJ-IWQ2HsE
- 1.0 蛇链幻灯片（当前蛇链攻略包的出处）: https://docs.google.com/presentation/d/18E9WLDAsgyypxqm9TonM17J9sgCs4w2keYx1kD7epnk/present
- https://guides-factory.com/guides/poe2-temple-guide
- https://github.com/superness/poe2templesolver
- https://github.com/akashdeepo/Temple-Optimizer
- https://github.com/Denzeriko/RuneHelper
  核对发布日期、实际游戏版本、作者、许可证、实战录像、搭建顺序、维护过程。只采用 0.5+；1.0 未改神廟机制，0.5 起的攻略在 1.0 上直接沿用，实战结果另行记录。每个规则须有来源、时间戳、条件、操作、例外和版本。未验证规则保持 disabled。当前没有提取完成的可执行主播规则，不发布虚构推荐。第三方代码尚未复制。

## 2026-12-11 补查

- Hydra 首选 Hax [00:26 房间顺序](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=26s) 和 [04:43 供电](https://www.youtube.com/watch?v=HKO4Ims1lj0&t=283s)。已用作者章节与 [Exile Codex 文字摘要](https://exile.codex-wiki.com/guides/temple-is-easy-how-to-make-100-divines-per-hour-path-of) 交叉检查房间顺序。仓库内的 [Hydra 攻略候选](strategies/HYDRA.md) 记录可用内容和边界。
- 同类农房链与速刷阿茲里参考 [Spud the King](https://www.youtube.com/watch?v=N7h7J-FhqHk)。空图到阿茲里路径参考 Master T [07:54 起路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=474s)、[15:40 建築師](https://www.youtube.com/watch?v=en1IMZvMJAg&t=940s)、[19:53 继续修路](https://www.youtube.com/watch?v=en1IMZvMJAg&t=1193s)。[Guides Factory](https://guides-factory.com/guides/poe2-temple-guide) 对两条路线有文字整理。阿茲里包仍待从实战验证可执行条件。
- 官方 [0.5.5h 公告](https://www.pathofexile.com/forum/view-thread/4016665) 确认后缀属于版本标识。[1.0 更新说明](https://pathofexile2.com/community/post/683)列出了神庙门、信标掉落及阿兹里相关的修复，没有列出房间摆放或升级机制重做。[可检索的完整补丁说明](https://guidesofexile.com/poe2/patch-notes-1-0#bug-fixes-leagues)提供交叉核对。攻略包明确为 1.0 开放试用候选，实战验证另行记录。

## 研究文档和第三方实现

- [Hax Hydra](strategies/research/hax-hydra.md)
- [1.0 蛇链幻灯片](strategies/research/deck-snake-1.0.md)：2026-12-14 起蛇链攻略包的出处
- [SnooBAE85 高增益蛇链](strategies/research/snoobae85-snake.md)（已被幻灯片取代，保留作对照）
- [Spud 阿茲里与鑄造師](strategies/research/spud-temple.md)
- [规则与攻略审计](strategies/research/knowledge-audit.md)：按 ex3ma1 的 A–D 规则表逐条对照本项目引擎和三份攻略，列出缺口与实机核验清单
- [2026-12 补查：1.0 前后的攻略与不穩定规则](strategies/research/2026-12-update.md)
- [2026-12-21 补查：0.5 之后的蛇链攻略](strategies/research/2026-12-21-snake.md)

[Temple Solver](https://github.com/superness/poe2templesolver/tree/3472f30)拆分了房型、棋盘、连接检查和 Sulozor 编解码，提交日期 2026-01-07。[Temple Optimizer](https://github.com/akashdeepo/Temple-Optimizer/tree/942a7f5)展示了牌面、聖徽和局部候选的交互，提交日期 2025-12-31。两份仓库均未标注授权许可证，且早于 0.5；本实现仅参考数据边界和交互思路，代码、资产、旧版房间连接及锁蛇规则均未引入。[Sulozor](https://sulozor.github.io/#/atziri-temple)可作成品布局的参照，导入导出列为后续任务。

默认九格边长的棋盘在左下标出門廳，阿茲里在同一轴线的右上对侧。建築師仍由玩家按游戏画面标记。参考 [九乘九棋盘与两个外侧地标](https://poe2source.com/learn/poe2/endgame/vaal-building-the-temple)。这些视觉参照不会自动建立连接。

## 房间名称表

2026-12-11 从 PoE2DB 的 [英文](https://poe2db.tw/us/Atziris_Temple#Rooms)、[繁中](https://poe2db.tw/tw/Atziris_Temple#Rooms)和[简中](https://poe2db.tw/cn/Atziris_Temple#Rooms)房间表取得 29 种房型和 77 个阶名，并按页面里的房间图标逐条对齐三种语言。页面没有标注对应的游戏补丁。旧的别名表中有几项与 PoE2DB 不符，已删除，例如「駐軍」（PoE2DB 繁中为衛兵）、「黃金工坊」（为黃金熔爐）、「建築師密室」（为建築師之室），以及 Corridor、走廊、鑄造師等表外叫法。升级表确认 Golem Works 升级 Smithy、Smithy 升级 Armoury，Depot 是 Armoury 的第 1 阶。这与 Hydra 的 Smithy → Golem Works → Smithy → Depot 顺序一致。

同日从 PoE2DB 补核了聖徽（[繁中](https://poe2db.tw/tw/Atziris_Temple#Medallions)、[英文](https://poe2db.tw/us/Atziris_Temple#Medallions)、[简中](https://poe2db.tw/cn/Atziris_Temple#Medallions)）、[電力](https://poe2db.tw/tw/Power)、[0.5.0 神廟改动](https://poe2db.tw/us/Version_0.5.0)和[阿茲里](https://poe2db.tw/tw/Atziri%2C_the_Red_Queen)页面，研究文档中的相关说法已按这些页面更正：阿茲里的聖徽要带到检查点的阿茲里的密室入口；普希瓦爾聖徽不重骰限制房间；作用于房间的聖徽不能在进行中的神廟里使用。PoE2DB 繁中页面自身有两处不一致：控制台在房间表写作「希波卡多的控制台」，在阿茲里页面写作「賽匹卡托的控制台」，本项目采用房间表写法；Tablets Vault 与 Uniques Vault 的房型都写作「碑牌密庫」，这个名称不用于匹配。

## 逐张摆放建议

2026-12-11 读了 ex3ma1/atziri-temple-assistant 的 `docs/knowledge-audit.md` 与优化器源码。它为每张手牌试遍合法空格、按目标打分，再比较不同首张的贪心摆法；规则按来源标 A–D 级，只用确认的规则选建议。本项目按这一思路重写了规则引擎（见 DESIGN「本轮计划」），没有复制代码或数值表：房间价值改为「階級 × 攻略权重」。同日核对 [PoE2DB Room Upgrades](https://poe2db.tw/us/Room_Upgrades)：大多数房间靠相邻房间升级，部分靠有電力的路徑；默认最高 3 階；電力由發電機经相连路徑传给相邻房间，鑄造師、合膚實驗室、超凡營房和魔像工坊可借電力升级。供电距离 PoE2DB 只写「随階級增加」，引擎暂不计入。

## 路徑开口与选牌

路徑的 11 种开口形状、选牌面板（路徑页 + 房间页）和牌上的落点提示，参考了 ex3ma1/atziri-temple-assistant 的做法，没有复制代码。开口规则（新路徑须有开口朝向相邻路徑或門廳，發電機须有路徑开口朝向它）来自 0.5.5 PoE2 Wiki，经 ex3ma1 的 knowledge-audit 整理，未在 1.0 实测。手牌规则（每轮 6 张；牌面写 1 階名称；转换房、建築師之室、阿茲里的密室不会成为牌；限制房是另一套奖励）来自同一份 knowledge-audit 的 CARD-1、CARD-3、CARD-5，同样未在 1.0 实测。房间图标地址取自 PoE2DB 阿茲里神廟页 Rooms 表（2026-12-11），图标与房名逐个按表中相邻文字核对。

## ex3ma1 规则覆盖与 Sulozor 对照

对照 ex3ma1 `docs/knowledge-audit.md` 的规则表（2026-12-11）。已实现：GRID-1/2/4/5/8、CARD-1/3/4/5、PLACE-1~6/8/9、CONN-1~6/8/9、TIER-1~13/15、CONV-1~4、POWER-1~8（严格读法）、DESTAB-2（手动记录）、DESTAB-5。未实现：CONN-7（同类升级者超上限不相连）、CONN-10 与 GRID-6/7、PROG-1~7（阿茲里短线面板只部分覆盖）、TIER-14（克特帕托聖徽只提示位置，不计入价值）、DESTAB-1/3/4（不穩定概率，按项目规则不臆造）、CARD-6/8。TIER-11u 与 TIER-12u 采用 PoE2DB 的升级表（情報師升軍團營房、合膚實驗室升超凡營房都计入），与 ex3ma1 的严格读法不同。

玩家提供的三张 Sulozor 规划器截图（鑄造師 Hydra、蛇链、阿茲里短线）不入库，只记录对照结果。鑄造師图 28 个房间的階級与引擎一致（含電力加階）。蛇链图 50 个房间中 43 个一致；不一致的 7 个都是奇術師与腐化之室：Sulozor 中两侧各一个奇術師的腐化之室为 3 階，引擎按 PoE2DB「Upgraded by: Thaumaturge」（无 x2）给 2 階；贴着 1 階獻祭之室的奇術師在 Sulozor 中为 2 階，引擎按 TIER-6 取獻祭之室的階級给 1 階。2026-12-23 起引擎改按 Sulozor 和 1.0 幻灯片 P.06 算（两份来源一致）：前者 3 階，后者 2 階。仍待游戏内实测。截图来源：玩家提供的 bilibili 视频 <https://www.bilibili.com/video/BV1fACeznELt/>，截图中是 Sulozor 规划器画面（sulozor.github.io）。视频标题、作者、时间点与适用版本尚未核对（本环境无法访问 bilibili）。三套布局逐格记录在 [strategies/research/bilibili-sulozor.md](strategies/research/bilibili-sulozor.md)。

## 挡房挪建築師（候选，待实测）

来源：玩家提供的一段 bilibili 录屏（本地文件，原链接、标题未核对），时长约 15 分钟，内容是 Sulozor 规划器上的开局讲解，中间穿插神廟主控台的游戏截图。主播疑似 bowbowbowpoe（画面里群管理员与弹幕水印的名字，视频内未自述）。视频没有说游戏版本：任务栏日期为 2026-12-17，12:58 处说「开服一个星期到今天」，推测为 1.0 赛季，未核实。视频没有字幕，下列要点来自机器转写，时间点已逐帧对照画面。视频本身不入库。

- 01:12–01:35：从一侧打建築師，它会被「推」到另一个方向，常被推到棋盘边上；推到边上就贴着它继续打。
- 01:37–02:24：建築師堵在要修的路上时，在它旁边放房间「挡」住，让它刷新时往棋盘内侧跳。
- 02:25–02:28：建築師在棋盘两侧边上时「无所谓」，不用处理。
- 03:01–03:13：钥匙房按同样思路处理，贴着打、往里打。
- 05:04–06:22：最差情况是建築師在拐不过去的位置。主播放房间把它「锁」住，旁边堆满消耗房，用两个锁卡住它，称这样「是必调到的」。

边界：这是主播的个人经验，没有给出刷新规则、概率，也没有说建築師在哪些格子可以开始搭蛇链，也没有讲模板的平移或镜像。主播的布局是他自己的开局，不是 `strategies/monster-snake.json` 的蛇链模板。因此蛇链计划仍要求建築師在 `snake.layout.architect`（3,5），这条只作为挪建築師的候选做法记录，待游戏内实测后再决定是否进入引擎。

### 已进入引擎：先拆中路、只留一个四面全空的格子（候选，2026-12-21）

- 玩家 7 轮记录：旧中路（第 4 列）一直留着，按刷新路线打建築師，它只在 3,6 和 1,2 之间来回，一次也没到目标格。中路的 3,4 正好挨着目标格，目标格四面不空。
- SnooBAE85 11:40：故意只留一个四面全空的格子，建築師被打后大概率刷到那里；01:10：建築師旁的空格要留着。结合上面视频的「挡房」：用房间把别的空位挡住。
- 实现（`src/advisor/snake.ts`）：建築師不在目标格、且旧中路或挂在上面的布局外房间挨着目标格时，不再给刷新路线，改为不在中路上再接任何东西，等它从离入口最远的死胡同起被不穩定删掉（或用獻祭之室的獻祭工具献掉一格死胡同），同时只在入口一侧按模板搭外圈。游戏里没有手动拆房间或路徑的办法（beta.13 误写成「拆路」，玩家指出后改正）；獻祭工具的说法来自 Sulozor 獻祭之室说明「Upgrades by sacrificing a dead-end room or path. Use the Sacrifice tool when it appears.」，未实测。面板列出目标格旁被占的格子和其余四面全空的格子。刷新路线（`refresh.ts`）不再把房间放在目标格的邻格上。
- 玩家说明（2026-12-21）：建築師不能直接挨着道路刷出，至少隔一个空格。与上面两条一致，未找到官方出处。
- beta.15 更正：中路只作为背景说明，不再是主步骤或按钮。主步骤始终是本轮用手牌从入口按模板摆外圈。主干 7,3 挨着中路 7,4，之前「不挨着待删格」的限制让外圈一格也摆不了，现在主干路徑允许挨着中路（作者盘面 7,4 本来就是一格路徑车道）。
- beta.16（玩家思路 + 打前打后两张游戏截图）：一轮打建築師后，中路女王端挂着的死胡同房（指揮官、面具房、血肉外科、寶庫）被删，入口到岔口的中路还在，建築師挪到左上空地。和前 7 轮记录一致：不穩定先吃离入口最远的死胡同。外圈链头也是死胡同，会和中路抢刀；接上建築師后外圈不再有死胡同，刀只能落在中路上。所以建築師未到位、中路挨着目标格时：先用手牌摆外圈主干和模板房，剩下的牌从外圈（不经中路、不挨中路）往建築師接，期间不挂消耗房；接上后提示去打建築師。只有一轮截图，候选。
- beta.17（玩家确认的规则表，2026-12-21）：每轮三件事一起做。① 外圈：手牌按模板从 8,5 起摆房间链；攻略的链都是房间链，入口旁的路徑消耗道（8,3、7,3…）按 P.07 第 4 条留到外圈接完、接近合链时再铺。② 中路：上半段（第 5 行以上）不挂任何东西，让它的尖保持死胡同被不穩定吃掉。③ 建築師：每轮比较两条路线取短的，一条从外圈链头出发，一条从中路靠入口的低处（6,4、7,4）分出，都不占外圈和消耗道还没摆的格子；接上才去打。用不上的牌挂在外圈旁当挡刀房（SnooBAE85 18:10）。玩家日志里不打建築師的轮约塌 1 间、打的轮约塌 3~4 间，面板给出外圈以外能挡刀的死胡同数。新路徑只接在路徑或入口上（玩家规则，Wiki 同），女王速通路线也按此改。主按钮不再被「中路已消失」挡住，「已开启神廟 / 本轮结束」始终可按。用 8 轮日志和 10:51、10:57 两张截图的盘面回放检查：没有拆或等的步骤，路徑都接在路徑上，每步都用手里的牌。
- beta.18（玩家确认，2026-12-21）：外链比中路短，中路的尖离入口最远会先被炸，所以外链能搭就先搭。外链下一格没有模板要的牌时不硬塞别的房（拆不掉），面板写「外链卡在 X，等 Y」，并列出手里后面几格要用的牌（实机确认：血肉外科、腐化、鍊金實驗室在 8,5 發電機旁不高亮）。接不到建築師时仍给一步：往建築師方向多铺一格死胡同（只挂在中路低处、它铺出的分支或外链上，不连别的格子）。从中路低处铺出去的分支可以续接。面板最上面写本轮做什么，进度行挪到下面。
- beta.19 候选（玩家方案，2026-12-21）：建築師不在目标格、旧中路还挨着目标格时，先走女王链。顺着中路往建築師接，打它拿皇家通道室，再接皇家通道室和女王门 0,4（这一格朝上开口通向阿茲里的密室），然后打女王。手里其余房间牌按模板铺外链，外链里不放路徑。打完女王再搭蛇链。模板外链 20 格：前 8 格（8,5–4,8）是發電機、奇術師、鍊金實驗室、軍械庫、鑄造師、魔像工坊、鑄造師、軍械庫，后 12 格是衛兵、指揮官交替。冲突：模板的 0,4 是女王门，1,8 常是通货寶庫。本地模拟（不进仓库，塌陷和落点模型是猜的）：从玩家 12-21 23:40 的盘面跑 40 局，31 局打到女王，中位数第 15 轮；打女王后建築師落到 3,3 的只有 4/40。
- beta.20（2026-12-22）：建築師落点规则来自 NGA tid 46052071（0.4 时期的帖子，只采用其中的机制，并用玩家日志 6 次击杀核对）。打建築師那轮先塌房，然后他移到上半区（第 1–3 行、第 1–7 列）里周围 8 格被占最少的空格；如果原地最空，他会留在原地。按「先移动」核对，有 1 次和日志对不上。另一个 0.4 帖子也写「先塌房，再移动到不和房间相邻的位置」。打完女王、旧中路不再挨着目标格之后：3,3 周围 8 格不放东西，手牌放在和 3,3 一样空的上半区格子旁边；建築師接上、且最多还有 2 格和 3,3 并列时就打。路徑后面可以接房间，房间后面不能接路徑（玩家 12-22 确认）。本地模拟（不进仓库，塌陷比例和打女王后剩下多少是猜的）：从打完女王后的盘面跑 500 局，468 局建築師落到 3,3，中位数 34 轮。未在游戏里实测。
- 建築師留在原位的候选（2026-12-22，未实测）：玩家确认不再打建築師，也不再把他洗到 3,3，改为在他所在的格子直接铺。依据：SnooBAE85 07:10 不打建築師和阿茲里，15:10 先铺外链，30:00 每轮尽量用完手牌，18:10 在链头外面挂房挡刀。布局由盘面算出，不写死任何格子。锁定、聖徽掉落和塌房概率都没有计入。
- 全部是候选：刷新落点规则没有官方说明，「中路把建築師隔在两边」只来自一位玩家的 7 轮记录。

## 截图识别（暂缓）

2026-12-11 决定暂不做截图识别，棋盘继续手动录入。以后重启时从这里开始。

GGG [开发者文档](https://www.pathofexile.com/developer/docs)「API Policies and Third-Party Requirements」原文要点：

- 独立运行的桌面程序「While not encouraged, these are permitted」。
- 读取屏幕、剪贴板或游戏日志的程序须遵守 overlay 规则：「You may only read this information as long as the user is aware of what you are doing with that data.」「Reading from the screen or clipboard may only be performed once per manual key press.」
- 与游戏或游戏文件交互的程序「strictly against our Terms of Use (sections 7b, 7c, 7i)」，会立即封号。宏也不能由读屏触发。

调研过的开源项目：

- [ex3ma1/atziri-temple-assistant](https://github.com/ex3ma1/atziri-temple-assistant)：浏览器内识别玩家粘贴的神廟截图，不用 OCR 或 OpenCV。按固定视角的格距，用石框模板做 NCC 匹配定位棋盘，每格与房间图标做 NCC 比较，按走廊亮度判断路徑，按固定偏移读取房间牌栏和聖徽栏。阶级和连线不识别。低置信格标橙色供核对，玩家更正后的格保存为额外模板。只在 0.5.5、2000×1125 下标定，测试只用合成图。没有许可证，代码不可复制；图标是取自 PoE2DB 的 GGG 素材。
- [DUST41337/poe-temple-advisor](https://github.com/DUST41337/poe-temple-advisor)、[IoT-VN/poe2-temple-score](https://github.com/IoT-VN/poe2-temple-score) 等神廟工具只支持手动录入或分享链接导入。
- [SquirrelRat/IncursionHelper-PoE2](https://github.com/SquirrelRat/IncursionHelper-PoE2) 是 ExileAPI 插件，属于与游戏交互的一类，不参考。
- [Denzeriko/RuneHelper](https://github.com/Denzeriko/RuneHelper)、[nokranger/poe-price-check](https://github.com/nokranger/poe-price-check) 读的是文字面板，分别用自训练模型和 Windows OCR，对图标为主的神廟帮助不大。

重启时的建议范围：玩家用系统截图后粘贴，不由程序截屏；只识别房型和路徑并生成待确认草稿，阶级、连线和聖徽仍手动录入；图标不进公开仓库，运行时从 PoE2DB 获取或由玩家本地提供；公开测试只用合成图，真实截图只留在本地 `private/` 用于调参。需要先取得 1.0 客户端的实机截图。

## 神廟奖励与市价

2026-12-13 从 PoE2DB 阿茲里的神廟页面（[繁中](https://poe2db.tw/tw/Atziris_Temple)、[英文](https://poe2db.tw/us/Atziris_Temple)）取得奖励列表：物品 7 种、通貨 14 种、傳奇 6 种，与玩家提供的游戏内截图一致。瓦爾虹吸器在 PoE2DB 归入物品，不算通貨。玩家指定的价格来源是 poe.ninja 的 PoE2 經濟頁（赛季 `conquerorsofwraeclast`，通貨分类）；网页会弹出 Cloudflare 验证，但 `/poe2/api/` 接口直接返回 JSON。2026-12-13 读取真实返回核对了字段，换算结果与玩家提供的 poe.ninja 截图逐项一致（例如科佩克奉獻寶珠 0.2674 神聖石 × 20.2 = 5.4 混沌石，7 天 +385%）。接口的 `league` 参数要用赛季名（Conquerors of Wraeclast），用网址名会返回空列表。

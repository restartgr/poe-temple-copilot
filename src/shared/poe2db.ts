// Generated from PoE2DB Atziri's Temple tables (Rooms, Upgrades and Medallions), retrieved 2026-12-11:
// https://poe2db.tw/us/Atziris_Temple#Rooms
// https://poe2db.tw/tw/Atziris_Temple#Rooms
// https://poe2db.tw/cn/Atziris_Temple#Rooms
// Each name is [English, Traditional Chinese, Simplified Chinese]. Do not add names from other sources here.
export type LocalizedName = readonly [en: string, zhTW: string, zhCN: string]
export type CatalogRoom = {
  kind: string
  type: LocalizedName
  tiers: readonly { tier: number; names: LocalizedName }[]
}
// PoE2DB zh-TW gives both Tablets Vault and Uniques Vault the type label 碑牌密庫. The shared label is not used for matching.
export const ambiguousNames: readonly string[] = ['碑牌密庫']
export const roomCatalog: readonly CatalogRoom[] = [
  {
    kind: 'path',
    type: ['Path', 'Path', 'Path'],
    tiers: [{ tier: 1, names: ['Path', '路徑', '通路'] }],
  },
  {
    kind: 'garrison',
    type: ['Garrison', '衛兵', '驻军地'],
    tiers: [
      { tier: 1, names: ['Guardhouse', '衛兵所', '护卫间'] },
      { tier: 2, names: ['Barracks', '軍隊憩所', '军营'] },
      { tier: 3, names: ['Hall of War', '戰爭聖殿', '战争大厅'] },
      { tier: 4, names: ['Warrior Assembly', '戰士集會', '勇士集会'] },
    ],
  },
  {
    kind: 'commander',
    type: ['Commander', '指揮官', '指挥官'],
    tiers: [
      { tier: 1, names: ["Commander's Chamber", '指揮官之室', '指挥官密室'] },
      { tier: 2, names: ["Commander's Hall", '中樞指揮所', '指挥官大厅'] },
      {
        tier: 3,
        names: ["Commander's Headquarters", '軍團本部', '指挥官总部'],
      },
      { tier: 4, names: ["Commander's Station", '指揮官站點', '指挥官驻地'] },
    ],
  },
  {
    kind: 'armoury',
    type: ['Armoury', '軍械庫', '装备库'],
    tiers: [
      { tier: 1, names: ['Depot', '倉庫', '仓库'] },
      { tier: 2, names: ['Arsenal', '軍械室', '军库'] },
      { tier: 3, names: ['Gallery', '畫廊', '画廊'] },
      { tier: 4, names: ['Royal Reserves', '皇家後備', '皇家预备队'] },
    ],
  },
  {
    kind: 'smithy',
    type: ['Smithy', '鑄造師', '铁匠铺'],
    tiers: [
      { tier: 1, names: ['Bronzeworks', '青銅工坊', '青铜工坊'] },
      { tier: 2, names: ['Chamber of Iron', '鋼鍛之室', '铸铁大厅'] },
      { tier: 3, names: ['Golden Forge', '黃金熔爐', '黄金熔炉'] },
      { tier: 4, names: ['Immaculate Forge', '完美熔爐', '无瑕熔炉'] },
    ],
  },
  {
    kind: 'generator',
    type: ['Generator', '發電機', '发电机'],
    tiers: [
      { tier: 1, names: ['Dynamo', '發電機房', '动力核心'] },
      { tier: 2, names: ['Shrine of Empowerment', '恩賜神殿', '赋能圣所'] },
      { tier: 3, names: ['Solar Nexus', '日耀匯流之間', '烈日核心'] },
      { tier: 4, names: ['Infinite Horizon', '無限地平線', '无穷天际'] },
    ],
  },
  {
    kind: 'spymaster',
    type: ['Spymaster', '情報師', '密探'],
    tiers: [
      { tier: 1, names: ["Spymaster's Study", '情報大師書房', '密探书房'] },
      { tier: 2, names: ['Hall of Shadows', '陰影之殿', '暗影大厅'] },
      {
        tier: 3,
        names: ['Omnipresent Panopticon', '無所不在全視監', '全视监察所'],
      },
      { tier: 4, names: ['Espionage Core', '諜報核心', '间谍核心'] },
    ],
  },
  {
    kind: 'legion barracks',
    type: ['Legion Barracks', '軍團營房', '军团兵营'],
    tiers: [
      { tier: 2, names: ["Viper's Loyals", '毒蛇營房', '毒蛇亲卫'] },
      { tier: 3, names: ['Elite Legion', '菁英軍團', '精英军团'] },
      { tier: 4, names: ['Unmatched Legionnaires', '無雙軍團兵', '无敌军团'] },
    ],
  },
  {
    kind: 'synthflesh lab',
    type: ['Synthflesh Lab', '合膚實驗室', '合成血肉实验室'],
    tiers: [
      { tier: 1, names: ['Prosthetic Research', '義肢研究室', '义体研究所'] },
      { tier: 2, names: ['Synthflesh Sanctum', '合膚聖所', '血肉合成禁域'] },
      {
        tier: 3,
        names: ['Crucible of Transcendence', '超越熔鑄爐', '超然熔炉'],
      },
      { tier: 4, names: ['Supremacy of Function', '職能至上', '功能霸权'] },
    ],
  },
  {
    kind: 'flesh surgeon',
    type: ['Flesh Surgeon', '血肉外科醫師', '血肉医师'],
    tiers: [
      { tier: 1, names: ["Surgeon's Ward", '手術病房', '外科病房'] },
      { tier: 2, names: ["Surgeon's Theatre", '手術劇院', '外科手术室'] },
      { tier: 3, names: ["Surgeon's Symphony", '手術交響殿', '外科协奏厅'] },
      { tier: 4, names: ['Surgical Glory', '精準榮耀', '外科荣耀'] },
    ],
  },
  {
    kind: 'transcendent barracks',
    type: ['Transcendent Barracks', '超凡營房', '升华守卫兵营'],
    tiers: [
      { tier: 2, names: ['Steelflesh Quarters', '鋼筋血肉居所', '钢肤营区'] },
      { tier: 3, names: ['Collective Legion', '集群軍團', '集体军团'] },
      { tier: 4, names: ['Chamber of the Perfected', '完美密室', '完美殿堂'] },
    ],
  },
  {
    kind: 'alchemy lab',
    type: ['Alchemy Lab', '鍊金實驗室', '炼金实验室'],
    tiers: [
      { tier: 1, names: ['Chamber of Souls', '靈魂密室', '灵魂熔炉'] },
      { tier: 2, names: ['Core Machinarium', '核心機匠所', '核心机械殿'] },
      { tier: 3, names: ['Grand Phylactory', '宏大魂器庫', '宏伟命匣'] },
      { tier: 4, names: ['Decorous Phylactory', '精緻護符盒', '华美命匣'] },
    ],
  },
  {
    kind: 'thaumaturge',
    type: ['Thaumaturge', '奇術師', '奇术师'],
    tiers: [
      {
        tier: 1,
        names: ["Thaumaturge's Laboratory", '奇術師實驗室', '奇术实验室'],
      },
      {
        tier: 2,
        names: ["Thaumaturge's Cuttery", '奇術師切割所', '奇术切割坊'],
      },
      {
        tier: 3,
        names: ["Thaumaturge's Cathedral", '奇術師大教堂', '奇术大圣堂'],
      },
      {
        tier: 4,
        names: ["Thaumaturge's Culmination", '奇術師之巔', '奇术巅峰'],
      },
    ],
  },
  {
    kind: 'golem works',
    type: ['Golem Works', '魔像工坊', '魔像工坊'],
    tiers: [
      { tier: 1, names: ['Workshop', '工坊', '工坊'] },
      { tier: 2, names: ['Automaton Lab', '自運研究所', '自动机实验室'] },
      { tier: 3, names: ['Stone Legion', '石衛軍團', '石像军团'] },
      { tier: 4, names: ['Precision of Science', '精準科學', '科学精准'] },
    ],
  },
  {
    kind: 'corruption chamber',
    type: ['Corruption Chamber', '腐化之室', '腐化之室'],
    tiers: [
      { tier: 1, names: ['Crimson Hall', '緋紅大廳', '猩红大厅'] },
      {
        tier: 2,
        names: ['Catalyst of Corruption', '腐敗孳生室', '腐化演变室'],
      },
      { tier: 3, names: ['Locus of Corruption', '腐敗之地', '腐化蝗群'] },
      { tier: 4, names: ['Rapture of Corruption', '腐化狂喜', '腐化狂喜'] },
    ],
  },
  {
    kind: 'treasure vault',
    type: ['Treasure Vault', '藏寶庫', '藏宝库'],
    tiers: [{ tier: 1, names: ['Sealed Vault', '密封密庫', '封印宝库'] }],
  },
  {
    kind: 'sacrificial chamber',
    type: ['Sacrificial Chamber', '獻祭之室', '献祭室'],
    tiers: [
      { tier: 1, names: ['Altar of Sacrifice', '獻祭祭壇', '牺牲祭坛'] },
      { tier: 2, names: ['Hall of Offerings', '獻祭殿堂', '祭品大厅'] },
      { tier: 3, names: ['Apex of Oblation', '奉獻之峰', '祭奠之巅'] },
      { tier: 4, names: ['Empyrean of Blood', '血之星穹', '血之苍穹'] },
    ],
  },
  {
    kind: 'architect',
    type: ["Architect's Chamber", '建築師之室', '筑师殿堂'],
    tiers: [
      { tier: 1, names: ["Architect's Chamber", '建築師之室', '筑师殿堂'] },
    ],
  },
  {
    kind: 'entrance',
    type: ['Entrance', 'Entrance', 'Entrance'],
    tiers: [{ tier: 1, names: ['Foyer', '門廳', '门厅'] }],
  },
  {
    kind: 'currency vault',
    type: ['Currency Vault', '通貨密庫', '通货宝库'],
    tiers: [
      { tier: 1, names: ["Kishara's Vault", '奇夏拉的密庫', '琪莎拉的宝库'] },
    ],
  },
  {
    kind: 'lineage gems vault',
    type: ['Lineage Gems Vault', '族裔寶石密庫', '传承宝石宝库'],
    tiers: [{ tier: 1, names: ['Vault of Reverence', '敬畏寶庫', '敬畏宝库'] }],
  },
  {
    kind: 'augments vault',
    type: ['Augments Vault', '增幅密庫', '增幅器宝库'],
    tiers: [
      { tier: 1, names: ["Jiquani's Vault", '吉卡尼的密庫', '佳华尼的宝库'] },
    ],
  },
  {
    kind: 'tablets vault',
    type: ['Tablets Vault', '碑牌密庫', '石板宝库'],
    tiers: [
      {
        tier: 1,
        names: ['Tablet Research Vault', '碑牌研究密庫', '石板研究宝库'],
      },
    ],
  },
  {
    kind: 'uniques vault',
    type: ['Uniques Vault', '碑牌密庫', '传奇宝库'],
    tiers: [
      {
        tier: 1,
        names: ['Ancient Reliquary Vault', '遠古聖物密庫', '古藏宝库'],
      },
    ],
  },
  {
    kind: 'royal access chamber',
    type: ['Royal Access Chamber', '皇家通道室', '皇家谒见厅'],
    tiers: [
      { tier: 1, names: ['Royal Access Chamber', '皇家通道室', '皇家谒见厅'] },
    ],
  },
  {
    kind: 'extraction chamber',
    type: ['Extraction Chamber', '萃取室', '萃取厅'],
    tiers: [{ tier: 1, names: ['Extraction Chamber', '萃取室', '萃取厅'] }],
  },
  {
    kind: 'sacrifice room',
    type: ['Sacrifice Room', '獻祭室', '献祭间'],
    tiers: [{ tier: 1, names: ['Sacrifice Room', '獻祭室', '献祭间'] }],
  },
  {
    kind: "atziri's chamber",
    type: ["Atziri's Chamber", '阿茲里的密室', '阿兹里的殿堂'],
    tiers: [
      { tier: 1, names: ["Atziri's Chamber", '阿茲里的密室', '阿兹里的殿堂'] },
    ],
  },
  {
    kind: 'terraforming research',
    type: ['Terraforming Research', '改造研究所', '地貌改造研究'],
    tiers: [
      {
        tier: 1,
        names: [
          'Terraforming Research: Water',
          '改造研究所：水域',
          '地貌改造研究：水域',
        ],
      },
      {
        tier: 1,
        names: [
          'Terraforming Research: Mountain',
          '改造研究所：山地',
          '地貌改造研究：山地',
        ],
      },
      {
        tier: 1,
        names: [
          'Terraforming Research: Grass',
          '改造研究所：草原',
          '地貌改造研究：草地',
        ],
      },
      {
        tier: 1,
        names: [
          'Terraforming Research: Forest',
          '改造研究所：森林',
          '地貌改造研究：森林',
        ],
      },
      {
        tier: 1,
        names: [
          'Terraforming Research: Swamp',
          '改造研究所：沼澤',
          '地貌改造研究：沼泽',
        ],
      },
      {
        tier: 1,
        names: [
          'Terraforming Research: Desert',
          '改造研究所：沙漠',
          '地貌改造研究：沙漠',
        ],
      },
    ],
  },
]

// Medallions from the same pages (Medallions section), with PoE2DB's English effect text.
export const medallionCatalog: readonly {
  names: LocalizedName
  icon: string
  effect: string
}[] = [
  {
    names: ["Juatalotli's Medallion", '瓦爾羅特聖徽', '华塔洛蒂的纹章'],
    icon: 'MedallionPreventDeletionOfRoom',
    effect: 'Use to prevent the next Destabilisation of a Room',
  },
  {
    names: ["Hayoxi's Medallion", '荷霖蔡聖徽', '海幽夏的纹章'],
    icon: 'MedallionRerollRewardRoom',
    effect: 'Use to reroll a Restricted Room in the Temple',
  },
  {
    names: ["Quipolatl's Medallion", '克特帕托聖徽', '奎波拉特尔的纹章'],
    icon: 'MedallionLevelUpRoom',
    effect: 'Use to increase the Tier of a Room (does not stack)',
  },
  {
    names: ["Uromoti's Medallion", '烏爾摩堤聖徽', '武罗摩提的纹章'],
    icon: 'MedallionBonusRoom',
    effect: 'Use to add Room: {0}',
  },
  {
    names: ["Xopec's Medallion", '柔派克聖徽', '肖佩克的纹章'],
    icon: 'MedallionIncreaseMaxTokens',
    effect: 'Use to increase Maximum Crystal Capacity by 6 (up to 60)',
  },
  {
    names: ["Azcapa's Medallion", '阿茲卡帕聖徽', '阿兹卡帕的纹章'],
    icon: 'MedallionIncreaseMaxMedallions',
    effect: 'Use to increase Maximum Medallion Capacity by 1 (up to 6)',
  },
  {
    names: ["Estazunti's Medallion", '艾斯祖太聖徽', '埃斯塔祖提的纹章'],
    icon: 'MedallionExtraRewardRoom',
    effect:
      'Use to place an additional Restricted Room Card after defeating the Architect',
  },
  {
    names: ["Puhuarte's Medallion", '普希瓦爾聖徽', '普华特的纹章'],
    icon: 'MedallionRerollRemainingRewardRoom',
    effect: 'Use to reroll the Room Cards available for placement',
  },
  {
    names: ["Zantipi's Medallion", '善堤比聖徽', '赞提佩的纹章'],
    icon: 'MedallionRandomWaystoneModifier',
    effect:
      'Use to add one to the number of random Waystone Modifiers added to your Temple. This number reduces by 1 for every 10 Temples opened.',
  },
]

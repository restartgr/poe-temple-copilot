import { useState } from 'react'
import { roomKind } from '../../../shared/rooms'

// In-game room icons as PoE2DB serves them (Atziri's Temple page, Rooms table, checked 2026-12-11).
// They are loaded from PoE2DB at run time and never bundled. Offline, the drawn icon below is used.
const iconBase =
  'https://cdn.poe2db.tw/image/Art/2DArt/UIImages/InGame/Incursion2/RoomIcons/'
const gameIcons: Record<string, string> = {
  garrison: 'IconGarrison',
  commander: 'IconCommander',
  armoury: 'IconArmoury',
  smithy: 'IconSmithy',
  generator: 'IconGenerator',
  spymaster: 'IconViperSpymaster',
  'legion barracks': 'IconViperLegionBarracks',
  'synthflesh lab': 'IconSynthflesh',
  'flesh surgeon': 'IconFleshSurgeon',
  'transcendent barracks': 'IconTranscendentBarracks',
  'alchemy lab': 'IconAlchemyLab',
  thaumaturge: 'IconThaumaturge',
  'golem works': 'IconGolemWorks',
  'corruption chamber': 'IconCorruption',
  'treasure vault': 'IconVault',
  'sacrificial chamber': 'IconSacrificialChamber',
  architect: 'IconArchitect',
  'currency vault': 'IconRewardCurrency',
  'lineage gems vault': 'IconRewardGem',
  'augments vault': 'IconRewardSocketable',
  'tablets vault': 'IconRewardTablet',
  'uniques vault': 'IconRewardUnique',
  'royal access chamber': 'IconAccessChamber',
  'extraction chamber': 'IconRewardExtract',
  'sacrifice room': 'SacrificeRoom',
  "atziri's chamber": 'IconAtziri',
}

/** PoE2DB image address of a room type's in-game icon, if it has one. */
export function gameIconUrl(type: string): string | undefined {
  const file = gameIcons[roomKind(type)]
  return file && `${iconBase}${file}.webp`
}

// Our own drawn icons: a colour per group and one character per room type.
// Game art is not bundled. The groups only colour the icons and play no part in the advice.
const groups = {
  military: '#a8513e',
  craft: '#b9822f',
  lab: '#4f8794',
  blood: '#7f4e93',
  vault: '#a89234',
  special: '#5f6874',
} as const

const icons: Record<string, [glyph: string, group: keyof typeof groups]> = {
  garrison: ['衛', 'military'],
  commander: ['指', 'military'],
  spymaster: ['情', 'military'],
  'legion barracks': ['團', 'military'],
  'transcendent barracks': ['超', 'military'],
  armoury: ['械', 'craft'],
  smithy: ['鑄', 'craft'],
  'golem works': ['像', 'craft'],
  generator: ['電', 'craft'],
  'synthflesh lab': ['膚', 'lab'],
  'flesh surgeon': ['醫', 'lab'],
  'alchemy lab': ['鍊', 'lab'],
  thaumaturge: ['奇', 'lab'],
  'corruption chamber': ['腐', 'blood'],
  'sacrificial chamber': ['獻', 'blood'],
  'sacrifice room': ['祭', 'blood'],
  'extraction chamber': ['萃', 'blood'],
  'treasure vault': ['寶', 'vault'],
  'currency vault': ['幣', 'vault'],
  'lineage gems vault': ['裔', 'vault'],
  'augments vault': ['增', 'vault'],
  'tablets vault': ['碑', 'vault'],
  'uniques vault': ['傳', 'vault'],
  architect: ['建', 'special'],
  'royal access chamber': ['皇', 'special'],
  'terraforming research': ['造', 'special'],
  entrance: ['門', 'special'],
  "atziri's chamber": ['阿', 'special'],
}

/** Fill colour for a room on the board, or undefined for unknown types. */
export function roomColor(type: string): string | undefined {
  const icon = icons[roomKind(type)]
  return icon && groups[icon[1]]
}

/** One character for a room, drawn where its icon cannot load. */
export function roomGlyph(type: string): string | undefined {
  return icons[roomKind(type)]?.[0]
}

export function RoomIcon({ type, size = 40 }: { type: string; size?: number }) {
  const icon = icons[roomKind(type)]
  const url = gameIconUrl(type)
  const [loaded, setLoaded] = useState<string>()
  const drawn = (
    <svg
      className="room-icon"
      width={size}
      height={size}
      viewBox="-20 -20 40 40"
      aria-hidden
    >
      <polygon
        points="0,-18 18,0 0,18 -18,0"
        fill={icon ? groups[icon[1]] : '#3a4049'}
        stroke="#e7dcc7"
        strokeOpacity="0.35"
      />
      <text y="5" textAnchor="middle">
        {icon?.[0] ?? '?'}
      </text>
    </svg>
  )
  if (!url) return drawn
  // Show the drawn icon until the PoE2DB image has loaded; keep it if loading fails.
  return (
    <>
      {loaded !== url && drawn}
      <img
        className="room-icon game"
        src={url}
        width={size}
        height={size}
        alt=""
        hidden={loaded !== url}
        onLoad={() => setLoaded(url)}
      />
    </>
  )
}

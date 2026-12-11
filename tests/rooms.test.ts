import { describe, expect, it } from 'vitest'
import { isGuideVideoUrl } from '../src/shared/links'
import { medallionCatalog, roomCatalog } from '../src/shared/poe2db'
import {
  catalogRoom,
  mentionsMedallion,
  roomKind,
  roomSuggestions,
} from '../src/shared/rooms'

describe('PoE2DB room catalog', () => {
  it('matches type and tier names in all three languages', () => {
    for (const name of ['Smithy', '鑄造師', '铁匠铺', 'Bronzeworks']) {
      expect(roomKind(name)).toBe('smithy')
    }
    expect(catalogRoom('Chamber of Iron')).toEqual({ kind: 'smithy', tier: 2 })
    expect(catalogRoom('黃金熔爐')).toEqual({ kind: 'smithy', tier: 3 })
    expect(catalogRoom('自动机实验室')).toEqual({
      kind: 'golem works',
      tier: 2,
    })
    expect(roomKind('Workshop')).toBe('golem works')
    expect(roomKind('Depot')).toBe('armoury')
    expect(roomKind('衛兵所')).toBe('garrison')
    expect(roomKind('門廳')).toBe('entrance')
    expect(roomKind('路徑')).toBe('path')
    expect(roomKind('通路')).toBe('path')
    expect(roomKind('建築師之室')).toBe('architect')
    expect(roomKind('皇家通道室')).toBe('royal access chamber')
    expect(roomKind('阿茲里的密室')).toBe("atziri's chamber")
  })

  it('normalizes case, spacing and typographic apostrophes', () => {
    expect(catalogRoom('  commander’s   HALL ')).toEqual({
      kind: 'commander',
      tier: 2,
    })
  })

  it('does not recognize names missing from PoE2DB or shared by two room types', () => {
    for (const name of ['駐軍', '铁匠', 'Corridor', '黃金工坊', '碑牌密庫']) {
      expect(catalogRoom(name)).toBeUndefined()
    }
    expect(roomSuggestions).not.toContain('碑牌密庫')
  })

  it('keeps one entry per room type with tiers in order', () => {
    const kinds = roomCatalog.map(({ kind }) => kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (const { tiers } of roomCatalog) {
      const order = tiers.map(({ tier }) => tier)
      expect(order).toEqual([...order].sort())
    }
  })
})

describe('guide links', () => {
  it('opens only HTTPS YouTube addresses', () => {
    expect(isGuideVideoUrl('https://youtu.be/HKO4Ims1lj0')).toBe(true)
    expect(isGuideVideoUrl('https://youtube.com/watch?v=x')).toBe(true)
    expect(isGuideVideoUrl('http://www.youtube.com/watch?v=x')).toBe(false)
    expect(isGuideVideoUrl('https://youtube.com.example.org/')).toBe(false)
    expect(isGuideVideoUrl('not a url')).toBe(false)
  })
})

describe('PoE2DB medallions', () => {
  it('recognizes medallion notes in all three languages', () => {
    for (const note of [
      "Puhuarte's Medallion x1",
      'puhuarte',
      '普希瓦爾聖徽',
      '还有 普华特的纹章',
    ]) {
      expect(mentionsMedallion(note, "Puhuarte's Medallion"), note).toBe(true)
    }
    expect(mentionsMedallion('瓦爾羅特聖徽', "Puhuarte's Medallion")).toBe(
      false,
    )
    expect(medallionCatalog).toHaveLength(9)
  })
})

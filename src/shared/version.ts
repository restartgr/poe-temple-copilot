// The live game version. The player no longer picks it: 1.0 did not change temple rules,
// so every board is recorded as 1.0 and all 0.5+ playbooks apply to it.
export const CURRENT_GAME_VERSION = '1.0'

// GGG ships lettered hotfixes such as 0.5.5h or 1.0.0b. The letter is accepted but ignored,
// so 1.0, 1.0.0 and 1.0.0b are the same version. Numbered patches such as 1.0.1 stay distinct.
export function normalizeVersion(value: string): string {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?[a-z]*$/i.exec(
    value.trim(),
  )
  if (!match) return ''
  const [, major, minor, patch] = match
  return patch && patch !== '0'
    ? `${major}.${minor}.${patch}`
    : `${major}.${minor}`
}

export function includesVersion(
  value: string,
  declared: readonly string[] = [],
): boolean {
  const version = normalizeVersion(value)
  return (
    !!version && declared.some((entry) => normalizeVersion(entry) === version)
  )
}

/**
 * Temple rules have not changed since 0.5, so any 0.5+ version can use any 0.5+ playbook or rule.
 * Versions before 0.5 (the 0.4 locked-snake era) are always rejected.
 */
export function isSupportedVersion(value: string): boolean {
  const version = normalizeVersion(value)
  if (!version) return false
  const [major, minor] = version.split('.').map(Number)
  return major > 0 || minor >= 5
}

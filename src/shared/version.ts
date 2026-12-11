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

export function isSupportedVersion(
  value: string,
  supportedVersions: readonly string[] = [],
): boolean {
  const version = normalizeVersion(value)
  if (!version) return false
  const [major, minor] = version.split('.').map(Number)
  if (major === 0) return minor >= 5
  return includesVersion(version, supportedVersions)
}

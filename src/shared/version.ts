// GGG uses both numeric versions and lettered patches such as 0.5.5h.
export function normalizeVersion(value: string): string {
  const match =
    /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?([a-z]+)?$/i.exec(
      value.trim(),
    )
  if (!match) return ''
  const [, major, minor, patch, suffix] = match
  if (suffix) return `${major}.${minor}.${patch ?? '0'}${suffix.toLowerCase()}`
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

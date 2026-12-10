// Accept the two- and three-component versions used by the game's guides.
export function normalizeVersion(value: string): string {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?$/i.exec(
    value.trim(),
  )
  if (!match) return ''
  const [, major, minor, patch] = match
  return patch && patch !== '0'
    ? `${major}.${minor}.${patch}`
    : `${major}.${minor}`
}

export function isSupportedVersion(
  value: string,
  supportedVersions: readonly string[] = [],
): boolean {
  const version = normalizeVersion(value)
  if (!version) return false
  const [major, minor] = version.split('.').map(Number)
  if (major === 0) return minor >= 5
  return supportedVersions.some(
    (supported) => normalizeVersion(supported) === version,
  )
}

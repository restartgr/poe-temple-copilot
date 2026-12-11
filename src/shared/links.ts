const videoHosts = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
])

/** Guide links open in the system browser only for HTTPS YouTube addresses. */
export function isGuideVideoUrl(url: string): boolean {
  try {
    const target = new URL(url)
    return target.protocol === 'https:' && videoHosts.has(target.hostname)
  } catch {
    return false
  }
}

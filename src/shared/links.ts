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

/** Guide slide decks: HTTPS Google Slides presentations only. */
function isGuideSlidesUrl(url: string): boolean {
  try {
    const target = new URL(url)
    return (
      target.protocol === 'https:' &&
      target.hostname === 'docs.google.com' &&
      target.pathname.startsWith('/presentation/d/')
    )
  } catch {
    return false
  }
}

/** Guide links that may open in the system browser: videos and slide decks. */
export function isGuideSourceUrl(url: string): boolean {
  return isGuideVideoUrl(url) || isGuideSlidesUrl(url)
}

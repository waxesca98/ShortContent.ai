export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes'
  
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = Math.floor(seconds % 60)
  
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`
  }
  
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
}

export function isValidVideoFile(file: File): boolean {
  const allowedTypes = ['video/mp4', 'video/mov', 'video/avi', 'video/mkv', 'video/webm']
  const maxSize = 500 * 1024 * 1024 // 500MB
  
  return allowedTypes.includes(file.type) && file.size <= maxSize
}

export function extractVideoId(url: string): string | null {
  // YouTube
  const youtubeRegex = /(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\n?#]+)/
  const youtubeMatch = url.match(youtubeRegex)
  if (youtubeMatch) return youtubeMatch[1]
  
  // Vimeo
  const vimeoRegex = /vimeo\.com\/(\d+)/
  const vimeoMatch = url.match(vimeoRegex)
  if (vimeoMatch) return vimeoMatch[1]
  
  return null
}

export function generateThumbnail(videoElement: HTMLVideoElement): Promise<string> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    
    canvas.width = videoElement.videoWidth
    canvas.height = videoElement.videoHeight
    
    ctx?.drawImage(videoElement, 0, 0)
    
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(URL.createObjectURL(blob))
      }
    }, 'image/jpeg', 0.8)
  })
}

export function validateVideoUrl(url: string): boolean {
  try {
    const parsedUrl = new URL(url)
    const allowedDomains = ['youtube.com', 'youtu.be', 'vimeo.com', 'www.youtube.com', 'www.vimeo.com']
    
    return allowedDomains.some(domain => parsedUrl.hostname.includes(domain))
  } catch {
    return false
  }
}
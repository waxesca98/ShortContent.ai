import { exec } from 'child_process'
import { promisify } from 'util'
import { existsSync } from 'fs'
import { mkdir } from 'fs/promises'
import { join } from 'path'

const execAsync = promisify(exec)

function getFFmpegPath(): string {
  const envPath = process.env.FFMPEG_PATH
  if (envPath && existsSync(envPath)) return envPath

  // Try common locations
  const paths = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg']
  for (const p of paths) {
    if (existsSync(p)) return p
  }

  // Fallback to PATH
  return 'ffmpeg'
}

function getFFprobePath(): string {
  const ffmpegPath = getFFmpegPath()
  return ffmpegPath.replace('ffmpeg', 'ffprobe')
}

export interface VideoMetadata {
  duration: number
  width: number
  height: number
  fps: number
  codec: string
  bitrate: number
  audioCodec: string
  audioSampleRate: number
}

export async function isFFmpegAvailable(): Promise<boolean> {
  try {
    await execAsync(`${getFFmpegPath()} -version`)
    return true
  } catch {
    return false
  }
}

export async function getVideoMetadata(filePath: string): Promise<VideoMetadata> {
  const ffprobe = getFFprobePath()

  try {
    const { stdout } = await execAsync(
      `${ffprobe} -v quiet -print_format json -show_format -show_streams "${filePath}"`
    )

    const data = JSON.parse(stdout)
    const videoStream = data.streams?.find((s: any) => s.codec_type === 'video')
    const audioStream = data.streams?.find((s: any) => s.codec_type === 'audio')
    const format = data.format || {}

    // Safely evaluate frame rate fraction like "30000/1001"
    let fps = 30
    if (videoStream?.r_frame_rate) {
      const parts = videoStream.r_frame_rate.split('/')
      if (parts.length === 2) {
        fps = parseFloat(parts[0]) / parseFloat(parts[1])
      } else {
        fps = parseFloat(videoStream.r_frame_rate)
      }
    }

    return {
      duration: parseFloat(format.duration || '0'),
      width: parseInt(videoStream?.width || '1920'),
      height: parseInt(videoStream?.height || '1080'),
      fps: Math.round(fps * 100) / 100,
      codec: videoStream?.codec_name || 'unknown',
      bitrate: parseInt(format.bit_rate || '0'),
      audioCodec: audioStream?.codec_name || 'unknown',
      audioSampleRate: parseInt(audioStream?.sample_rate || '44100'),
    }
  } catch (error) {
    console.error('FFprobe failed, returning defaults:', error)
    return {
      duration: 0,
      width: 1920,
      height: 1080,
      fps: 30,
      codec: 'unknown',
      bitrate: 0,
      audioCodec: 'unknown',
      audioSampleRate: 44100,
    }
  }
}

export async function extractAudio(videoPath: string, outputPath: string): Promise<string> {
  const ffmpeg = getFFmpegPath()
  await execAsync(
    `${ffmpeg} -i "${videoPath}" -vn -acodec libmp3lame -ab 128k -ar 44100 -y "${outputPath}"`
  )
  return outputPath
}

export async function extractFrames(
  videoPath: string,
  outputDir: string,
  intervalSeconds: number = 10
): Promise<string[]> {
  const ffmpeg = getFFmpegPath()
  await mkdir(outputDir, { recursive: true })

  const outputPattern = join(outputDir, 'frame_%04d.jpg')
  await execAsync(
    `${ffmpeg} -i "${videoPath}" -vf "fps=1/${intervalSeconds}" -q:v 2 -y "${outputPattern}"`
  )

  // List generated frames
  const { stdout } = await execAsync(`ls -1 "${outputDir}"/frame_*.jpg 2>/dev/null | sort`)
  return stdout.trim().split('\n').filter(Boolean)
}

export async function generateClip(
  videoPath: string,
  outputPath: string,
  startTime: number,
  endTime: number,
  options: {
    width?: number
    height?: number
    format?: 'vertical' | 'square' | 'horizontal'
    addFadeIn?: boolean
    addFadeOut?: boolean
  } = {}
): Promise<string> {
  const ffmpeg = getFFmpegPath()
  await mkdir(join(outputPath, '..'), { recursive: true })

  const duration = endTime - startTime
  const filters: string[] = []

  // Platform format presets
  if (options.format === 'vertical') {
    // 9:16 for TikTok/Reels/Shorts
    filters.push('scale=1080:1920:force_original_aspect_ratio=decrease')
    filters.push('pad=1080:1920:(ow-iw)/2:(oh-ih)/2')
  } else if (options.format === 'square') {
    // 1:1 for Instagram feed
    filters.push('scale=1080:1080:force_original_aspect_ratio=decrease')
    filters.push('pad=1080:1080:(ow-iw)/2:(oh-ih)/2')
  }

  // Fade effects
  if (options.addFadeIn) {
    filters.push('fade=t=in:st=0:d=0.5')
  }
  if (options.addFadeOut) {
    filters.push(`fade=t=out:st=${Math.max(0, duration - 0.5)}:d=0.5`)
  }

  const filterArg = filters.length > 0 ? `-vf "${filters.join(',')}"` : ''

  await execAsync(
    `${ffmpeg} -i "${videoPath}" -ss ${startTime} -t ${duration} ${filterArg} -c:v libx264 -preset fast -crf 23 -c:a aac -b:a 128k -movflags +faststart -y "${outputPath}"`
  )

  return outputPath
}

export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  timestamp: number = 0
): Promise<string> {
  const ffmpeg = getFFmpegPath()
  await mkdir(join(outputPath, '..'), { recursive: true })

  await execAsync(
    `${ffmpeg} -i "${videoPath}" -ss ${timestamp} -vframes 1 -q:v 2 -y "${outputPath}"`
  )

  return outputPath
}

import ffmpeg from 'fluent-ffmpeg'
import { join } from 'path'
import { mkdir, unlink, access } from 'fs/promises'
import { createWriteStream } from 'fs'
import { VideoFile, VideoMetadata, HighlightSegment, ClipSettings, TranscriptSegment } from '@/types'
import { config } from '@/lib/config'

export class VideoProcessor {
  async extractMetadata(filepath: string): Promise<VideoMetadata> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filepath, (err, data) => {
        if (err) return reject(new Error(`Failed to probe video: ${err.message}`))

        const videoStream = data.streams.find(s => s.codec_type === 'video')
        const audioStream = data.streams.find(s => s.codec_type === 'audio')

        resolve({
          duration: data.format.duration || 0,
          fps: videoStream ? eval(videoStream.r_frame_rate || '30') : 30,
          width: videoStream?.width || 0,
          height: videoStream?.height || 0,
          codec: videoStream?.codec_name || 'unknown',
          bitrate: parseInt(String(data.format.bit_rate || '0'), 10),
          audioCodec: audioStream?.codec_name || 'none',
          audioSampleRate: parseInt(String(audioStream?.sample_rate || '0'), 10),
        })
      })
    })
  }

  async extractAudio(filepath: string): Promise<string> {
    await mkdir(config.tempDir, { recursive: true })
    const audioPath = join(config.tempDir, `audio_${Date.now()}.mp3`)

    return new Promise((resolve, reject) => {
      ffmpeg(filepath)
        .noVideo()
        .audioCodec('libmp3lame')
        .audioBitrate('128k')
        .output(audioPath)
        .on('end', () => resolve(audioPath))
        .on('error', (err) => reject(new Error(`Audio extraction failed: ${err.message}`)))
        .run()
    })
  }

  async generateClip(
    inputPath: string,
    segment: HighlightSegment,
    settings: ClipSettings,
    outputFilename: string
  ): Promise<string> {
    await mkdir(config.clipsDir, { recursive: true })
    const outputPath = join(config.clipsDir, outputFilename)
    const duration = segment.endTime - segment.startTime

    return new Promise((resolve, reject) => {
      let cmd = ffmpeg(inputPath)
        .setStartTime(segment.startTime)
        .setDuration(Math.min(duration, settings.maxDuration))

      // Aspect ratio / reframing
      const filterChain: string[] = []
      if (settings.aspectRatio === '9:16') {
        filterChain.push('crop=ih*9/16:ih')
        filterChain.push('scale=1080:1920')
      } else if (settings.aspectRatio === '1:1') {
        filterChain.push('crop=min(iw\\,ih):min(iw\\,ih)')
        filterChain.push('scale=1080:1080')
      } else {
        filterChain.push('scale=1920:1080')
      }

      // Transitions: fade in/out
      if (settings.addTransitions) {
        filterChain.push('fade=t=in:st=0:d=0.5')
        const fadeDuration = Math.min(duration, settings.maxDuration)
        filterChain.push(`fade=t=out:st=${fadeDuration - 0.5}:d=0.5`)
      }

      if (filterChain.length > 0) {
        cmd = cmd.videoFilters(filterChain)
      }

      // Audio normalization
      if (settings.normalizeAudio) {
        cmd = cmd.audioFilters('loudnorm=I=-16:TP=-1.5:LRA=11')
      }

      cmd
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions(['-preset', 'fast', '-crf', '23', '-movflags', '+faststart'])
        .output(outputPath)
        .on('end', () => resolve(outputPath))
        .on('error', (err) => reject(new Error(`Clip generation failed: ${err.message}`)))
        .run()
    })
  }

  async generateSubtitleFile(
    segments: TranscriptSegment[],
    clipStart: number,
    clipEnd: number
  ): Promise<string> {
    await mkdir(config.tempDir, { recursive: true })
    const srtPath = join(config.tempDir, `subs_${Date.now()}.srt`)

    // Filter segments that fall within the clip range
    const clipSegments = segments.filter(
      s => s.end > clipStart && s.start < clipEnd
    )

    let srtContent = ''
    clipSegments.forEach((seg, i) => {
      const start = Math.max(0, seg.start - clipStart)
      const end = Math.min(clipEnd - clipStart, seg.end - clipStart)
      srtContent += `${i + 1}\n`
      srtContent += `${this.formatSrtTime(start)} --> ${this.formatSrtTime(end)}\n`
      srtContent += `${seg.text}\n\n`
    })

    const stream = createWriteStream(srtPath)
    stream.write(srtContent)
    stream.end()

    return new Promise((resolve, reject) => {
      stream.on('finish', () => resolve(srtPath))
      stream.on('error', reject)
    })
  }

  async burnSubtitles(
    videoPath: string,
    subtitlePath: string,
    style: 'default' | 'bold' | 'minimal'
  ): Promise<string> {
    const outputPath = videoPath.replace('.mp4', '_subtitled.mp4')

    const styles: Record<string, string> = {
      default: "FontName=Arial,FontSize=24,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Shadow=1",
      bold: "FontName=Impact,FontSize=28,PrimaryColour=&H0000FFFF,OutlineColour=&H00000000,Outline=3,Shadow=2,Bold=1",
      minimal: "FontName=Helvetica,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,Outline=1,Shadow=0",
    }

    return new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .videoFilters(`subtitles=${subtitlePath}:force_style='${styles[style]}'`)
        .videoCodec('libx264')
        .audioCodec('copy')
        .outputOptions(['-preset', 'fast', '-crf', '23'])
        .output(outputPath)
        .on('end', () => resolve(outputPath))
        .on('error', (err) => reject(new Error(`Subtitle burn failed: ${err.message}`)))
        .run()
    })
  }

  async generateThumbnail(filepath: string, timestamp: number): Promise<string> {
    await mkdir(config.tempDir, { recursive: true })
    const thumbPath = join(config.tempDir, `thumb_${Date.now()}.jpg`)

    return new Promise((resolve, reject) => {
      ffmpeg(filepath)
        .screenshots({
          timestamps: [timestamp],
          filename: thumbPath.split('/').pop()!,
          folder: config.tempDir,
          size: '320x180'
        })
        .on('end', () => resolve(thumbPath))
        .on('error', (err) => reject(new Error(`Thumbnail generation failed: ${err.message}`)))
    })
  }

  async cleanup(filepath: string): Promise<void> {
    try {
      await access(filepath)
      await unlink(filepath)
    } catch {
      // file doesn't exist, ignore
    }
  }

  private formatSrtTime(seconds: number): string {
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = Math.floor(seconds % 60)
    const ms = Math.floor((seconds % 1) * 1000)
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`
  }
}

export const videoProcessor = new VideoProcessor()
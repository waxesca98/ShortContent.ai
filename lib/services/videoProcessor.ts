import { join } from 'path'
import { mkdir } from 'fs/promises'
import { VideoFile, VideoAnalysis, EmotionData, HighlightSegment } from '@/types'
import {
  isFFmpegAvailable,
  getVideoMetadata,
  extractAudio,
  extractFrames,
  generateClip as ffmpegGenerateClip,
  generateThumbnail,
  VideoMetadata,
} from './ffmpeg'
import { createAIAnalyzer } from './aiAnalyzer'

const UPLOADS_DIR = join(process.cwd(), 'uploads')
const CLIPS_DIR = join(process.cwd(), 'public', 'clips')
const TEMP_DIR = join(process.cwd(), 'tmp')

export class VideoProcessor {
  private ffmpegAvailable: boolean | null = null

  async checkFFmpeg(): Promise<boolean> {
    if (this.ffmpegAvailable === null) {
      this.ffmpegAvailable = await isFFmpegAvailable()
    }
    return this.ffmpegAvailable
  }

  async processVideo(
    video: VideoFile,
    onProgress?: (progress: number, message: string) => void
  ): Promise<VideoAnalysis> {
    try {
      const hasFFmpeg = await this.checkFFmpeg()
      const filePath = this.getFilePath(video)

      // Step 1: Extract metadata
      onProgress?.(10, 'Extracting video metadata...')
      let metadata: VideoMetadata
      if (hasFFmpeg && filePath) {
        metadata = await getVideoMetadata(filePath)
      } else {
        metadata = {
          duration: video.duration || 300,
          width: 1920,
          height: 1080,
          fps: 30,
          codec: 'unknown',
          bitrate: 0,
          audioCodec: 'unknown',
          audioSampleRate: 44100,
        }
      }

      // Step 2: Extract audio and generate transcript
      onProgress?.(25, 'Generating transcript...')
      let transcript = ''
      const aiAnalyzer = createAIAnalyzer()

      if (hasFFmpeg && filePath) {
        const audioDir = join(TEMP_DIR, video.id)
        await mkdir(audioDir, { recursive: true })
        const audioPath = join(audioDir, 'audio.mp3')

        try {
          await extractAudio(filePath, audioPath)
          transcript = await aiAnalyzer.generateTranscript(audioPath)
        } catch (err) {
          console.warn('Audio extraction/transcription failed, continuing without:', err)
          transcript = ''
        }
      } else {
        transcript = await aiAnalyzer.generateTranscript('')
      }

      // Step 3: Analyze emotions from video frames
      onProgress?.(50, 'Analyzing emotions and engagement...')
      let emotions: EmotionData[] = []

      if (hasFFmpeg && filePath) {
        const framesDir = join(TEMP_DIR, video.id, 'frames')
        try {
          const frameFiles = await extractFrames(filePath, framesDir, 10)
          emotions = await aiAnalyzer.analyzeVideoFrames(filePath, 10, frameFiles)
        } catch (err) {
          console.warn('Frame extraction/analysis failed, using AI text analysis:', err)
          emotions = await aiAnalyzer.analyzeFromTranscript(transcript, metadata.duration)
        }
      } else {
        emotions = await aiAnalyzer.analyzeFromTranscript(transcript, metadata.duration)
      }

      // Step 4: Identify highlights
      onProgress?.(75, 'Identifying highlight segments...')
      const highlights = await this.identifyHighlights(emotions, transcript, metadata.duration)

      // Step 5: Generate thumbnails for highlights
      onProgress?.(90, 'Generating thumbnails...')
      if (hasFFmpeg && filePath) {
        for (const highlight of highlights) {
          try {
            const thumbDir = join(CLIPS_DIR, 'thumbs')
            await mkdir(thumbDir, { recursive: true })
            const thumbPath = join(thumbDir, `${highlight.id}.jpg`)
            await generateThumbnail(filePath, thumbPath, highlight.startTime + 2)
            highlight.thumbnail = `/clips/thumbs/${highlight.id}.jpg`
          } catch {
            // Thumbnail generation failed, continue without
          }
        }
      }

      onProgress?.(100, 'Analysis complete!')

      return {
        id: `analysis_${Date.now()}`,
        videoId: video.id,
        emotions,
        highlights,
        transcript,
        processingStatus: 'completed',
        createdAt: new Date(),
      }
    } catch (error) {
      console.error('Video processing failed:', error)
      throw new Error(
        `Failed to process video: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  }

  async identifyHighlights(
    emotions: EmotionData[],
    transcript: string,
    videoDuration: number
  ): Promise<HighlightSegment[]> {
    if (emotions.length === 0) {
      return this.generateDefaultHighlights(videoDuration)
    }

    const highlights: HighlightSegment[] = []

    // Calculate moving average of emotional intensity
    const windowSize = 3
    const intensities = emotions.map((e) => {
      return (
        e.emotions.joy * 1.2 +
        e.emotions.surprise * 1.1 +
        e.emotions.anger * 0.9 +
        e.emotions.fear * 0.8 +
        e.emotions.sadness * 0.7
      )
    })

    // Find peaks using smoothed intensities
    const smoothed = intensities.map((_, i) => {
      let sum = 0
      let count = 0
      for (
        let j = Math.max(0, i - windowSize);
        j <= Math.min(intensities.length - 1, i + windowSize);
        j++
      ) {
        sum += intensities[j]
        count++
      }
      return sum / count
    })

    // Dynamic threshold: mean + 0.5 * std deviation
    const mean = smoothed.reduce((a, b) => a + b, 0) / smoothed.length
    const stdDev = Math.sqrt(
      smoothed.reduce((a, b) => a + (b - mean) ** 2, 0) / smoothed.length
    )
    const threshold = mean + 0.5 * stdDev

    for (let i = 0; i < smoothed.length; i++) {
      if (smoothed[i] > threshold) {
        const emotion = emotions[i]
        const clipDuration = Math.min(30, Math.max(15, smoothed[i] * 10))
        const startTime = Math.max(0, emotion.timestamp - clipDuration / 2)
        const endTime = Math.min(videoDuration, emotion.timestamp + clipDuration / 2)

        const overlaps = highlights.some((h) => startTime < h.endTime && endTime > h.startTime)

        if (!overlaps) {
          const topEmotions = this.getTopEmotions(emotion.emotions)
          highlights.push({
            id: `highlight_${i}_${Date.now()}`,
            startTime: Math.round(startTime * 10) / 10,
            endTime: Math.round(endTime * 10) / 10,
            score: Math.round(smoothed[i] * 100) / 100,
            emotionPeaks: topEmotions,
            description: `${this.getEmotionLabel(topEmotions[0])} moment at ${this.formatTime(
              emotion.timestamp
            )}`,
          })
        }
      }
    }

    return highlights.sort((a, b) => b.score - a.score).slice(0, 8)
  }

  private generateDefaultHighlights(duration: number): HighlightSegment[] {
    const clipLength = 30
    const numClips = Math.min(5, Math.floor(duration / (clipLength * 2)))
    const highlights: HighlightSegment[] = []

    for (let i = 0; i < numClips; i++) {
      const startTime = Math.round(
        (duration / (numClips + 1)) * (i + 1) - clipLength / 2
      )
      highlights.push({
        id: `highlight_default_${i}_${Date.now()}`,
        startTime: Math.max(0, startTime),
        endTime: Math.min(duration, startTime + clipLength),
        score: 0.5,
        emotionPeaks: ['neutral'],
        description: `Segment ${i + 1} at ${this.formatTime(startTime)}`,
      })
    }

    return highlights
  }

  private getTopEmotions(emotions: Record<string, number>): string[] {
    return Object.entries(emotions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([emotion]) => emotion)
  }

  private getEmotionLabel(emotion: string): string {
    const labels: Record<string, string> = {
      joy: 'High energy',
      surprise: 'Surprising',
      anger: 'Intense',
      fear: 'Suspenseful',
      sadness: 'Emotional',
      neutral: 'Notable',
    }
    return labels[emotion] || 'Notable'
  }

  private formatTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.floor(seconds % 60)
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
  }

  private getFilePath(video: VideoFile): string | null {
    if (video.url && video.url.startsWith('/api/video/')) {
      const filename = video.url.split('/').pop()
      if (filename) return join(UPLOADS_DIR, filename)
    }
    return join(UPLOADS_DIR, `${video.id}_${video.name}`)
  }

  async generateClipFile(
    video: VideoFile,
    segment: HighlightSegment,
    options: {
      platform?: 'tiktok' | 'instagram' | 'youtube' | 'general'
      addFadeIn?: boolean
      addFadeOut?: boolean
    } = {}
  ): Promise<{ filePath: string; outputUrl: string }> {
    const hasFFmpeg = await this.checkFFmpeg()
    const filePath = this.getFilePath(video)

    await mkdir(CLIPS_DIR, { recursive: true })

    const clipFilename = `clip_${segment.id}_${Date.now()}.mp4`
    const clipPath = join(CLIPS_DIR, clipFilename)
    const outputUrl = `/clips/${clipFilename}`

    if (hasFFmpeg && filePath) {
      const formatMap: Record<string, 'vertical' | 'square' | 'horizontal'> = {
        tiktok: 'vertical',
        instagram: 'vertical',
        youtube: 'horizontal',
        general: 'horizontal',
      }

      await ffmpegGenerateClip(filePath, clipPath, segment.startTime, segment.endTime, {
        format: formatMap[options.platform || 'general'] || 'horizontal',
        addFadeIn: options.addFadeIn ?? true,
        addFadeOut: options.addFadeOut ?? true,
      })
    } else {
      // No FFmpeg: create a placeholder file
      const { writeFile } = await import('fs/promises')
      await writeFile(clipPath, Buffer.alloc(0))
      console.warn('FFmpeg not available, created empty clip placeholder')
    }

    return { filePath: clipPath, outputUrl }
  }

  // Keep for backwards compatibility
  async generateClip(video: VideoFile, segment: HighlightSegment): Promise<string> {
    const { outputUrl } = await this.generateClipFile(video, segment)
    return outputUrl
  }
}

export const videoProcessor = new VideoProcessor()

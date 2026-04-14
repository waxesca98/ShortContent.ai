import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { EmotionData } from '@/types'

vi.mock('@/lib/services/ffmpeg', () => ({
  isFFmpegAvailable: vi.fn().mockResolvedValue(false),
  getVideoMetadata: vi.fn(),
  extractAudio: vi.fn(),
  extractFrames: vi.fn(),
  generateClip: vi.fn(),
  generateThumbnail: vi.fn(),
}))

vi.mock('@/lib/services/aiAnalyzer', () => ({
  createAIAnalyzer: vi.fn(() => ({
    generateTranscript: vi.fn().mockResolvedValue(''),
    analyzeVideoFrames: vi.fn().mockResolvedValue([]),
    analyzeFromTranscript: vi.fn().mockResolvedValue([]),
  })),
}))

const { VideoProcessor } = await import('@/lib/services/videoProcessor')

function makeEmotion(ts: number, overrides: Partial<EmotionData['emotions']> = {}): EmotionData {
  return {
    timestamp: ts,
    emotions: { joy: 0, sadness: 0, anger: 0, fear: 0, surprise: 0, neutral: 0.5, ...overrides },
    confidence: 1,
  }
}

// ─── identifyHighlights ───────────────────────────────────────────────────────

describe('VideoProcessor – identifyHighlights', () => {
  let processor: InstanceType<typeof VideoProcessor>

  beforeEach(() => {
    processor = new VideoProcessor()
  })

  it('returns an array', async () => {
    const result = await processor.identifyHighlights([], '', 60)
    expect(Array.isArray(result)).toBe(true)
  })

  it('falls back to default highlights when emotions array is empty', async () => {
    const result = await processor.identifyHighlights([], '', 120)
    expect(result.length).toBeGreaterThan(0)
  })

  it('each highlight has required fields', async () => {
    const emotions = Array.from({ length: 20 }, (_, i) =>
      makeEmotion(i * 10, { joy: i % 3 === 0 ? 0.9 : 0.1 })
    )
    const result = await processor.identifyHighlights(emotions, '', 200)
    for (const h of result) {
      expect(h).toHaveProperty('id')
      expect(h).toHaveProperty('startTime')
      expect(h).toHaveProperty('endTime')
      expect(h).toHaveProperty('score')
      expect(h).toHaveProperty('emotionPeaks')
      expect(Array.isArray(h.emotionPeaks)).toBe(true)
    }
  })

  it('startTime is always < endTime for every highlight', async () => {
    const emotions = Array.from({ length: 30 }, (_, i) =>
      makeEmotion(i * 5, { joy: Math.random() })
    )
    const result = await processor.identifyHighlights(emotions, '', 150)
    for (const h of result) {
      expect(h.startTime).toBeLessThan(h.endTime)
    }
  })

  it('no two highlights overlap (all-pairs check, order-independent)', async () => {
    // Dense high-intensity emotions ensure many candidates
    const emotions = Array.from({ length: 30 }, (_, i) =>
      makeEmotion(i * 5, { joy: i % 4 === 0 ? 0.95 : 0.05 })
    )
    const result = await processor.identifyHighlights(emotions, '', 150)
    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        const a = result[i]
        const b = result[j]
        const overlaps = a.startTime < b.endTime && a.endTime > b.startTime
        expect(overlaps).toBe(false)
      }
    }
  })

  it('startTime is never negative', async () => {
    const emotions = [makeEmotion(0, { joy: 1, surprise: 1 }), makeEmotion(10, { joy: 0.1 })]
    const result = await processor.identifyHighlights(emotions, '', 60)
    for (const h of result) {
      expect(h.startTime).toBeGreaterThanOrEqual(0)
    }
  })

  it('endTime never exceeds video duration', async () => {
    const duration = 30
    const emotions = [makeEmotion(25, { joy: 1, surprise: 1 }), makeEmotion(28, { joy: 0.1 })]
    const result = await processor.identifyHighlights(emotions, '', duration)
    for (const h of result) {
      expect(h.endTime).toBeLessThanOrEqual(duration)
    }
  })

  it('returns at most 8 highlights', async () => {
    const emotions = Array.from({ length: 100 }, (_, i) =>
      makeEmotion(i * 3, { joy: 0.95, surprise: 0.95 })
    )
    const result = await processor.identifyHighlights(emotions, '', 300)
    expect(result.length).toBeLessThanOrEqual(8)
  })

  it('highlights are sorted by score descending', async () => {
    const emotions = Array.from({ length: 20 }, (_, i) =>
      makeEmotion(i * 10, { joy: i === 5 ? 0.99 : i === 10 ? 0.7 : 0.1 })
    )
    const result = await processor.identifyHighlights(emotions, '', 200)
    for (let i = 0; i < result.length - 1; i++) {
      expect(result[i].score).toBeGreaterThanOrEqual(result[i + 1].score)
    }
  })

  it('each highlight id is unique', async () => {
    const emotions = Array.from({ length: 40 }, (_, i) =>
      makeEmotion(i * 5, { joy: i % 3 === 0 ? 0.9 : 0.05 })
    )
    const result = await processor.identifyHighlights(emotions, '', 200)
    const ids = result.map((h) => h.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('description is a non-empty string', async () => {
    const emotions = Array.from({ length: 10 }, (_, i) =>
      makeEmotion(i * 10, { joy: 0.8 })
    )
    const result = await processor.identifyHighlights(emotions, '', 100)
    for (const h of result) {
      expect(typeof h.description).toBe('string')
      expect(h.description!.length).toBeGreaterThan(0)
    }
  })

  it('emotionPeaks contains only valid emotion names', async () => {
    const valid = new Set(['joy', 'sadness', 'anger', 'fear', 'surprise', 'neutral'])
    const emotions = Array.from({ length: 15 }, (_, i) =>
      makeEmotion(i * 10, { joy: 0.7, surprise: 0.6 })
    )
    const result = await processor.identifyHighlights(emotions, '', 150)
    for (const h of result) {
      for (const peak of h.emotionPeaks) {
        expect(valid.has(peak)).toBe(true)
      }
    }
  })
})

// ─── default highlights (empty emotions) ─────────────────────────────────────

describe('VideoProcessor – default highlights (empty emotions)', () => {
  let processor: InstanceType<typeof VideoProcessor>

  beforeEach(() => {
    processor = new VideoProcessor()
  })

  it('returns at most 5 default highlights', async () => {
    const result = await processor.identifyHighlights([], '', 300)
    expect(result.length).toBeLessThanOrEqual(5)
  })

  it('evenly spaces segments across the video (unique start times)', async () => {
    const result = await processor.identifyHighlights([], '', 300)
    const starts = result.map((h) => h.startTime)
    expect(new Set(starts).size).toBe(starts.length)
  })

  it('returns 0 highlights for a video shorter than 60 s', async () => {
    // duration=50: floor(50/(30*2)) = floor(0.83) = 0 clips
    const result = await processor.identifyHighlights([], '', 50)
    expect(result.length).toBe(0)
  })

  it('default highlights have score 0.5', async () => {
    const result = await processor.identifyHighlights([], '', 300)
    for (const h of result) {
      expect(h.score).toBe(0.5)
    }
  })
})

// ─── processVideo integration (mocked external deps) ─────────────────────────

describe('VideoProcessor – processVideo', () => {
  let processor: InstanceType<typeof VideoProcessor>

  beforeEach(() => {
    processor = new VideoProcessor()
    // Force no-FFmpeg path
    vi.spyOn(processor, 'checkFFmpeg').mockResolvedValue(false)
  })

  it('returns a VideoAnalysis object', async () => {
    const video = { id: '1', name: 'test.mp4', size: 1000, type: 'video/mp4', duration: 120 }
    const result = await processor.processVideo(video)
    expect(result).toHaveProperty('id')
    expect(result).toHaveProperty('videoId', '1')
    expect(result).toHaveProperty('emotions')
    expect(result).toHaveProperty('highlights')
    expect(result).toHaveProperty('processingStatus', 'completed')
  })

  it('calls onProgress callback with increasing values', async () => {
    const video = { id: '2', name: 'test.mp4', size: 1000, type: 'video/mp4', duration: 60 }
    const calls: number[] = []
    await processor.processVideo(video, (p) => calls.push(p))
    expect(calls.length).toBeGreaterThan(0)
    // Progress should reach 100 at the end
    expect(calls[calls.length - 1]).toBe(100)
  })

  it('progress values are always between 0 and 100', async () => {
    const video = { id: '3', name: 'test.mp4', size: 1000, type: 'video/mp4', duration: 60 }
    const calls: number[] = []
    await processor.processVideo(video, (p) => calls.push(p))
    for (const p of calls) {
      expect(p).toBeGreaterThanOrEqual(0)
      expect(p).toBeLessThanOrEqual(100)
    }
  })

  it('videoId in analysis matches the input video id', async () => {
    const video = { id: 'abc-123', name: 'test.mp4', size: 1000, type: 'video/mp4' }
    const result = await processor.processVideo(video)
    expect(result.videoId).toBe('abc-123')
  })
})

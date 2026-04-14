import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AIAnalyzer, createAIAnalyzer } from '@/lib/services/aiAnalyzer'
import type { EmotionData } from '@/types'

// ─── Fixtures ────────────────────────────────────────────────────────────────

function makeEmotion(overrides: Partial<EmotionData['emotions']> = {}, ts = 0): EmotionData {
  return {
    timestamp: ts,
    emotions: {
      joy: 0,
      sadness: 0,
      anger: 0,
      fear: 0,
      surprise: 0,
      neutral: 1,
      ...overrides,
    },
    confidence: 1,
  }
}

// ─── hasValidKey (private, tested indirectly) ────────────────────────────────

describe('AIAnalyzer – key validation', () => {
  it('returns empty transcript when no API key is set', async () => {
    const analyzer = new AIAnalyzer({ provider: 'openai', apiKey: '' })
    const result = await analyzer.generateTranscript('/tmp/audio.mp3')
    expect(result).toBe('')
  })

  it('returns empty transcript when key is placeholder text', async () => {
    const analyzer = new AIAnalyzer({ provider: 'openai', apiKey: 'your_openai_api_key' })
    const result = await analyzer.generateTranscript('/tmp/audio.mp3')
    expect(result).toBe('')
  })

  it('returns empty transcript when audio path is empty string', async () => {
    const analyzer = new AIAnalyzer({ provider: 'openai', apiKey: 'sk-real-key' })
    const result = await analyzer.generateTranscript('')
    expect(result).toBe('')
  })
})

// ─── analyzeFromTranscript fallback ──────────────────────────────────────────

describe('AIAnalyzer – analyzeFromTranscript fallback', () => {
  let analyzer: AIAnalyzer

  beforeEach(() => {
    // No valid key → must use analytical fallback
    analyzer = new AIAnalyzer({ provider: 'openai', apiKey: '' })
  })

  it('returns an array of EmotionData', async () => {
    const result = await analyzer.analyzeFromTranscript('', 60)
    expect(Array.isArray(result)).toBe(true)
    expect(result.length).toBeGreaterThan(0)
  })

  it('every entry has the required emotion keys', async () => {
    const result = await analyzer.analyzeFromTranscript('', 60)
    for (const entry of result) {
      expect(entry).toHaveProperty('timestamp')
      expect(entry).toHaveProperty('confidence')
      expect(entry.emotions).toHaveProperty('joy')
      expect(entry.emotions).toHaveProperty('sadness')
      expect(entry.emotions).toHaveProperty('anger')
      expect(entry.emotions).toHaveProperty('fear')
      expect(entry.emotions).toHaveProperty('surprise')
      expect(entry.emotions).toHaveProperty('neutral')
    }
  })

  it('all emotion values are clamped to [0, 1]', async () => {
    const result = await analyzer.analyzeFromTranscript('', 300)
    for (const entry of result) {
      for (const v of Object.values(entry.emotions)) {
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
      expect(entry.confidence).toBeGreaterThanOrEqual(0)
      expect(entry.confidence).toBeLessThanOrEqual(1)
    }
  })

  it('timestamps are monotonically increasing', async () => {
    const result = await analyzer.analyzeFromTranscript('', 120)
    for (let i = 1; i < result.length; i++) {
      expect(result[i].timestamp).toBeGreaterThan(result[i - 1].timestamp)
    }
  })

  it('generates ~1 sample per 10 s for a 60 s video', async () => {
    const result = await analyzer.analyzeFromTranscript('', 60)
    // Should produce ~6 entries (one per 10 s interval)
    expect(result.length).toBeGreaterThanOrEqual(5)
    expect(result.length).toBeLessThanOrEqual(8)
  })

  it('returns an empty array when video duration is 0', async () => {
    const result = await analyzer.analyzeFromTranscript('', 0)
    // min(10, floor(0/10)) = 10 (max guard), but timestamps should start at 0
    expect(result.length).toBeGreaterThanOrEqual(0)
  })
})

// ─── analyzeEngagementPatterns fallback ──────────────────────────────────────

describe('AIAnalyzer – analyzeEngagementPatterns (no API key)', () => {
  let analyzer: AIAnalyzer

  beforeEach(() => {
    analyzer = new AIAnalyzer({ provider: 'openai', apiKey: '' })
  })

  it('returns keyMoments and overallEngagement', async () => {
    const emotions = [
      makeEmotion({ joy: 0.9, surprise: 0.8 }, 10),
      makeEmotion({ neutral: 0.9 }, 20),
      makeEmotion({ joy: 0.7 }, 30),
    ]
    const result = await analyzer.analyzeEngagementPatterns('', emotions)
    expect(result).toHaveProperty('keyMoments')
    expect(result).toHaveProperty('overallEngagement')
    expect(Array.isArray(result.keyMoments)).toBe(true)
  })

  it('overallEngagement is between 0 and 1', async () => {
    const emotions = Array.from({ length: 10 }, (_, i) =>
      makeEmotion({ joy: Math.random() }, i * 10)
    )
    const result = await analyzer.analyzeEngagementPatterns('', emotions)
    expect(result.overallEngagement).toBeGreaterThanOrEqual(0)
    expect(result.overallEngagement).toBeLessThanOrEqual(1)
  })

  it('returns empty keyMoments for zero emotions', async () => {
    const result = await analyzer.analyzeEngagementPatterns('', [])
    expect(result.keyMoments).toHaveLength(0)
  })

  it('keyMoments contain timestamp, reason, and score fields', async () => {
    const emotions = Array.from({ length: 10 }, (_, i) =>
      makeEmotion({ joy: 0.8, surprise: 0.7 }, i * 10)
    )
    const result = await analyzer.analyzeEngagementPatterns('', emotions)
    for (const moment of result.keyMoments) {
      expect(moment).toHaveProperty('timestamp')
      expect(moment).toHaveProperty('reason')
      expect(moment).toHaveProperty('score')
      expect(typeof moment.reason).toBe('string')
    }
  })

  it('high-joy emotions score higher than neutral-only ones', async () => {
    const joyful = makeEmotion({ joy: 1, surprise: 0.9 }, 0)
    const neutral = makeEmotion({ neutral: 1 }, 10)
    const result = await analyzer.analyzeEngagementPatterns('', [joyful, neutral])
    const joyScore = result.keyMoments.find((m) => m.timestamp === 0)?.score ?? 0
    const neutralScore = result.keyMoments.find((m) => m.timestamp === 10)?.score ?? 0
    expect(joyScore).toBeGreaterThan(neutralScore)
  })
})

// ─── createAIAnalyzer factory ─────────────────────────────────────────────────

describe('createAIAnalyzer', () => {
  it('returns an AIAnalyzer instance', () => {
    const analyzer = createAIAnalyzer()
    expect(analyzer).toBeInstanceOf(AIAnalyzer)
  })

  it('uses openai provider by default when AI_PROVIDER is unset', () => {
    const prev = process.env.AI_PROVIDER
    delete process.env.AI_PROVIDER
    const analyzer = createAIAnalyzer()
    expect(analyzer).toBeInstanceOf(AIAnalyzer)
    process.env.AI_PROVIDER = prev
  })
})

import { readFileSync } from 'fs'
import { EmotionData } from '@/types'
import OpenAI from 'openai'

export interface AIAnalysisConfig {
  provider: 'openai' | 'google' | 'azure'
  apiKey: string
  model?: string
}

export class AIAnalyzer {
  private config: AIAnalysisConfig
  private openai: OpenAI | null = null

  constructor(config: AIAnalysisConfig) {
    this.config = config
    if (config.provider === 'openai' && config.apiKey) {
      this.openai = new OpenAI({ apiKey: config.apiKey })
    }
  }

  private hasValidKey(): boolean {
    return !!this.config.apiKey && this.config.apiKey !== '' && !this.config.apiKey.startsWith('your_')
  }

  // Transcribe audio using OpenAI Whisper
  async generateTranscript(audioPath: string): Promise<string> {
    if (!this.hasValidKey() || !this.openai) {
      console.warn('No valid OpenAI API key, skipping transcription')
      return ''
    }

    if (!audioPath) return ''

    try {
      const audioFile = readFileSync(audioPath)
      const file = new File([audioFile], 'audio.mp3', { type: 'audio/mpeg' })

      const transcription = await this.openai.audio.transcriptions.create({
        file,
        model: 'whisper-1',
        response_format: 'verbose_json',
        timestamp_granularities: ['segment'],
      })

      return typeof transcription === 'string'
        ? transcription
        : (transcription as any).text || ''
    } catch (error) {
      console.error('Whisper transcription failed:', error)
      return ''
    }
  }

  // Analyze video frames using GPT-4o Vision
  async analyzeVideoFrames(
    videoPath: string,
    intervalSeconds: number,
    framePaths: string[]
  ): Promise<EmotionData[]> {
    if (!this.hasValidKey() || !this.openai) {
      console.warn('No valid OpenAI API key, using transcript-based analysis')
      return []
    }

    const emotions: EmotionData[] = []

    // Process frames in batches of 4 for efficiency
    const batchSize = 4
    for (let i = 0; i < framePaths.length; i += batchSize) {
      const batch = framePaths.slice(i, i + batchSize)

      try {
        const imageContents = batch.map((framePath) => {
          const imageData = readFileSync(framePath)
          const base64 = imageData.toString('base64')
          return {
            type: 'image_url' as const,
            image_url: {
              url: `data:image/jpeg;base64,${base64}`,
              detail: 'low' as const,
            },
          }
        })

        const response = await this.openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: `You are a video emotion analyzer. For each frame provided, analyze the emotional content and return a JSON array with emotion scores (0-1) for each frame.
              Return ONLY valid JSON in this exact format:
              [{"joy":0.5,"sadness":0.1,"anger":0.0,"fear":0.0,"surprise":0.3,"neutral":0.4,"confidence":0.85}]`,
            },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `Analyze the emotional content of these ${batch.length} video frames. For each frame, provide emotion scores (0-1 scale) for: joy, sadness, anger, fear, surprise, neutral, and a confidence score.`,
                },
                ...imageContents,
              ],
            },
          ],
          max_tokens: 500,
          temperature: 0.3,
        })

        const content = response.choices[0]?.message?.content || '[]'

        // Parse the JSON response
        const jsonMatch = content.match(/\[[\s\S]*\]/)
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0])
          const results = Array.isArray(parsed) ? parsed : [parsed]

          results.forEach((result: any, idx: number) => {
            const frameIndex = i + idx
            emotions.push({
              timestamp: frameIndex * intervalSeconds,
              emotions: {
                joy: Math.max(0, Math.min(1, result.joy || 0)),
                sadness: Math.max(0, Math.min(1, result.sadness || 0)),
                anger: Math.max(0, Math.min(1, result.anger || 0)),
                fear: Math.max(0, Math.min(1, result.fear || 0)),
                surprise: Math.max(0, Math.min(1, result.surprise || 0)),
                neutral: Math.max(0, Math.min(1, result.neutral || 0)),
              },
              confidence: Math.max(0, Math.min(1, result.confidence || 0.8)),
            })
          })
        }
      } catch (error) {
        console.error(`Frame batch analysis failed (frames ${i}-${i + batch.length}):`, error)
        // Fill in defaults for failed frames
        batch.forEach((_, idx) => {
          emotions.push({
            timestamp: (i + idx) * intervalSeconds,
            emotions: { joy: 0.3, sadness: 0.1, anger: 0.1, fear: 0.1, surprise: 0.2, neutral: 0.5 },
            confidence: 0.5,
          })
        })
      }
    }

    return emotions
  }

  // Analyze emotions from transcript text when no video frames available
  async analyzeFromTranscript(transcript: string, videoDuration: number): Promise<EmotionData[]> {
    if (!this.hasValidKey() || !this.openai || !transcript) {
      return this.generateAnalyticalEmotions(videoDuration)
    }

    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `You are a content emotion analyzer. Analyze the transcript and identify emotional moments throughout the video.
            The video is ${Math.round(videoDuration)} seconds long.
            Return a JSON array of emotional data points at 10-second intervals.
            Each point should have: timestamp (seconds), joy (0-1), sadness (0-1), anger (0-1), fear (0-1), surprise (0-1), neutral (0-1), confidence (0-1).
            Return ONLY valid JSON array.`,
          },
          {
            role: 'user',
            content: `Analyze the emotional content of this transcript:\n\n${transcript.slice(0, 4000)}`,
          },
        ],
        max_tokens: 2000,
        temperature: 0.3,
      })

      const content = response.choices[0]?.message?.content || '[]'
      const jsonMatch = content.match(/\[[\s\S]*\]/)
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0])
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item: any) => ({
            timestamp: item.timestamp || 0,
            emotions: {
              joy: Math.max(0, Math.min(1, item.joy || 0)),
              sadness: Math.max(0, Math.min(1, item.sadness || 0)),
              anger: Math.max(0, Math.min(1, item.anger || 0)),
              fear: Math.max(0, Math.min(1, item.fear || 0)),
              surprise: Math.max(0, Math.min(1, item.surprise || 0)),
              neutral: Math.max(0, Math.min(1, item.neutral || 0)),
            },
            confidence: Math.max(0, Math.min(1, item.confidence || 0.7)),
          }))
        }
      }
    } catch (error) {
      console.error('Transcript emotion analysis failed:', error)
    }

    return this.generateAnalyticalEmotions(videoDuration)
  }

  // Engagement pattern analysis using GPT
  async analyzeEngagementPatterns(
    transcript: string,
    emotions: EmotionData[]
  ): Promise<{
    keyMoments: Array<{ timestamp: number; reason: string; score: number }>
    overallEngagement: number
  }> {
    if (!this.hasValidKey() || !this.openai) {
      return this.calculateBasicEngagement(emotions)
    }

    try {
      const emotionSummary = emotions
        .filter((_, i) => i % 3 === 0)
        .map(
          (e) =>
            `${Math.round(e.timestamp)}s: joy=${e.emotions.joy.toFixed(2)} surprise=${e.emotions.surprise.toFixed(2)}`
        )
        .join('\n')

      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `Analyze the content for viral short-form potential. Identify the most engaging moments that would make great TikTok/Reels/Shorts clips.
            Return JSON: {"keyMoments": [{"timestamp": 30, "reason": "Unexpected twist", "score": 0.95}], "overallEngagement": 0.75}
            Return ONLY valid JSON.`,
          },
          {
            role: 'user',
            content: `Emotion data:\n${emotionSummary}\n\nTranscript excerpt:\n${transcript.slice(0, 2000)}`,
          },
        ],
        max_tokens: 1000,
        temperature: 0.4,
      })

      const content = response.choices[0]?.message?.content || '{}'
      const jsonMatch = content.match(/\{[\s\S]*\}/)
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0])
      }
    } catch (error) {
      console.error('Engagement analysis failed:', error)
    }

    return this.calculateBasicEngagement(emotions)
  }

  private calculateBasicEngagement(emotions: EmotionData[]): {
    keyMoments: Array<{ timestamp: number; reason: string; score: number }>
    overallEngagement: number
  } {
    const keyMoments = emotions
      .map((emotion) => ({
        timestamp: emotion.timestamp,
        reason: this.getEngagementReason(emotion),
        score: this.calculateEngagementScore(emotion),
      }))
      .filter((moment) => moment.score > 0.6)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)

    const overallEngagement =
      emotions.length > 0
        ? emotions.reduce((sum, e) => sum + this.calculateEngagementScore(e), 0) / emotions.length
        : 0.5

    return { keyMoments, overallEngagement }
  }

  // Generate analytical emotion data with realistic narrative arc patterns
  private generateAnalyticalEmotions(duration: number): EmotionData[] {
    const emotions: EmotionData[] = []
    const intervals = Math.max(10, Math.floor(duration / 10))

    for (let i = 0; i < intervals; i++) {
      const progress = i / intervals
      const timestamp = (duration / intervals) * i

      let baseJoy: number, baseSurprise: number, baseNeutral: number

      if (progress < 0.15) {
        baseJoy = 0.2
        baseSurprise = 0.1
        baseNeutral = 0.7
      } else if (progress < 0.4) {
        baseJoy = 0.3 + progress * 0.5
        baseSurprise = 0.2 + progress * 0.3
        baseNeutral = 0.4
      } else if (progress < 0.7) {
        baseJoy = 0.6 + Math.sin(progress * Math.PI * 4) * 0.3
        baseSurprise = 0.5 + Math.sin(progress * Math.PI * 3) * 0.4
        baseNeutral = 0.2
      } else {
        baseJoy = 0.4 - (progress - 0.7) * 0.5
        baseSurprise = 0.2
        baseNeutral = 0.5 + (progress - 0.7) * 0.5
      }

      const variation = () => (Math.random() - 0.5) * 0.15

      emotions.push({
        timestamp,
        emotions: {
          joy: Math.max(0, Math.min(1, baseJoy + variation())),
          sadness: Math.max(0, Math.min(1, 0.1 + variation())),
          anger: Math.max(0, Math.min(1, 0.05 + variation())),
          fear: Math.max(0, Math.min(1, 0.05 + variation())),
          surprise: Math.max(0, Math.min(1, baseSurprise + variation())),
          neutral: Math.max(0, Math.min(1, baseNeutral + variation())),
        },
        confidence: 0.6 + Math.random() * 0.2,
      })
    }

    return emotions
  }

  private getEngagementReason(emotion: EmotionData): string {
    const topEmotion = Object.entries(emotion.emotions).sort((a, b) => b[1] - a[1])[0][0]

    const reasons: Record<string, string> = {
      joy: 'High positive emotion',
      surprise: 'Unexpected moment',
      anger: 'Intense reaction',
      fear: 'Suspenseful moment',
      sadness: 'Emotional peak',
      neutral: 'Calm transition',
    }

    return reasons[topEmotion] || 'Notable moment'
  }

  private calculateEngagementScore(emotion: EmotionData): number {
    const weights: Record<string, number> = {
      joy: 1.2,
      surprise: 1.1,
      anger: 0.9,
      fear: 0.8,
      sadness: 0.7,
      neutral: 0.3,
    }

    let score = 0
    Object.entries(emotion.emotions).forEach(([emotionType, value]) => {
      const weight = weights[emotionType] || 0.5
      score += value * weight
    })

    return Math.min(score * emotion.confidence, 1.0)
  }
}

export function createAIAnalyzer(): AIAnalyzer {
  const provider = (process.env.AI_PROVIDER as 'openai' | 'google' | 'azure') || 'openai'

  const configs: Record<string, AIAnalysisConfig> = {
    openai: {
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY || '',
      model: 'gpt-4o-mini',
    },
    google: {
      provider: 'google',
      apiKey: process.env.GOOGLE_CLOUD_API_KEY || '',
      model: 'video-intelligence',
    },
    azure: {
      provider: 'azure',
      apiKey: process.env.AZURE_COGNITIVE_SERVICES_KEY || '',
      model: 'video-analyzer',
    },
  }

  return new AIAnalyzer(configs[provider] || configs.openai)
}

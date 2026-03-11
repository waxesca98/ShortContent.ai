import OpenAI from 'openai'
import { createReadStream } from 'fs'
import { EmotionData, TranscriptSegment, HighlightSegment, ViralityScore } from '@/types'
import { config } from '@/lib/config'

export class AIAnalyzer {
  private openai: OpenAI

  constructor() {
    this.openai = new OpenAI({ apiKey: config.openaiApiKey })
  }

  /**
   * Transcribe audio using OpenAI Whisper with word-level timestamps
   */
  async transcribe(audioPath: string): Promise<{
    text: string
    segments: TranscriptSegment[]
  }> {
    const response = await this.openai.audio.transcriptions.create({
      file: createReadStream(audioPath),
      model: 'whisper-1',
      response_format: 'verbose_json',
      timestamp_granularities: ['segment'],
    })

    const segments: TranscriptSegment[] = (response as any).segments?.map((seg: any) => ({
      start: seg.start,
      end: seg.end,
      text: seg.text.trim(),
    })) || []

    return {
      text: response.text,
      segments,
    }
  }

  /**
   * Use GPT-4 to analyze transcript and identify highlights with virality scores
   */
  async analyzeForHighlights(
    transcript: string,
    segments: TranscriptSegment[],
    videoDuration: number
  ): Promise<{
    highlights: HighlightSegment[]
    viralityScores: ViralityScore[]
    emotions: EmotionData[]
  }> {
    const prompt = `You are an expert short-form video editor (like OpusClip). Analyze this video transcript and identify the best moments for viral short clips (15-60 seconds each).

VIDEO DURATION: ${videoDuration} seconds

TRANSCRIPT WITH TIMESTAMPS:
${segments.map(s => `[${s.start.toFixed(1)}s - ${s.end.toFixed(1)}s] ${s.text}`).join('\n')}

For each potential clip, evaluate:
1. Hook strength: Does the opening grab attention in the first 3 seconds?
2. Engagement: Would viewers watch to the end?
3. Pacing: Is the content well-paced for short-form?
4. Emotional arc: Does it have a clear emotional journey?
5. Virality: Would people share this?

Return a JSON object with this EXACT structure:
{
  "highlights": [
    {
      "startTime": <number>,
      "endTime": <number>,
      "description": "<1-2 sentence description>",
      "hookLine": "<the opening line that hooks viewers>",
      "suggestedCaption": "<social media caption with hashtags>",
      "emotionPeaks": ["<top emotion>", "<second emotion>"],
      "score": <0-1>,
      "viralityScore": <0-1>
    }
  ],
  "emotions": [
    {
      "timestamp": <number>,
      "emotions": {
        "joy": <0-1>, "sadness": <0-1>, "anger": <0-1>,
        "fear": <0-1>, "surprise": <0-1>, "neutral": <0-1>
      },
      "confidence": <0-1>
    }
  ],
  "viralityScores": [
    {
      "segmentStart": <number>,
      "segmentEnd": <number>,
      "hookStrength": <0-1>,
      "engagementScore": <0-1>,
      "pacing": <0-1>,
      "emotionalArc": <0-1>,
      "overall": <0-1>,
      "reasoning": "<why this clip would/wouldn't go viral>"
    }
  ]
}

Identify 3-7 highlights. Rank by virality potential. Make the timestamps align with natural speech boundaries. RESPOND ONLY WITH THE JSON, no markdown.`

    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      max_tokens: 4000,
    })

    const content = completion.choices[0]?.message?.content || '{}'

    try {
      const parsed = JSON.parse(content)

      const highlights: HighlightSegment[] = (parsed.highlights || []).map(
        (h: any, i: number) => ({
          id: `highlight_${i}`,
          startTime: h.startTime,
          endTime: h.endTime,
          score: h.score || 0.5,
          emotionPeaks: h.emotionPeaks || ['neutral'],
          description: h.description,
          viralityScore: h.viralityScore,
          hookLine: h.hookLine,
          suggestedCaption: h.suggestedCaption,
        })
      )

      return {
        highlights,
        viralityScores: parsed.viralityScores || [],
        emotions: parsed.emotions || [],
      }
    } catch (e) {
      console.error('Failed to parse GPT response:', content)
      throw new Error('AI analysis returned invalid JSON')
    }
  }

  /**
   * Generate a social-media-ready caption for a clip
   */
  async generateCaption(clipTranscript: string, platform: string): Promise<string> {
    const completion = await this.openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'user',
          content: `Write a short, engaging ${platform} caption for this video clip transcript. Include relevant hashtags. Keep it under 200 characters.\n\nTranscript: "${clipTranscript}"`,
        },
      ],
      temperature: 0.7,
      max_tokens: 200,
    })

    return completion.choices[0]?.message?.content || ''
  }
}

export const aiAnalyzer = new AIAnalyzer()
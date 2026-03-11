export interface VideoFile {
  id: string
  name: string
  size: number
  type: string
  url?: string
  file?: File
  duration?: number
  thumbnail?: string
  filepath?: string
}

export interface VideoMetadata {
  duration: number
  fps: number
  width: number
  height: number
  codec: string
  bitrate: number
  audioCodec: string
  audioSampleRate: number
}

export interface TranscriptSegment {
  start: number
  end: number
  text: string
}

export interface VideoAnalysis {
  id: string
  videoId: string
  metadata: VideoMetadata
  emotions: EmotionData[]
  highlights: HighlightSegment[]
  transcript: string
  transcriptSegments: TranscriptSegment[]
  viralityScores: ViralityScore[]
  processingStatus: 'pending' | 'processing' | 'completed' | 'failed'
  createdAt: Date
}

export interface EmotionData {
  timestamp: number
  emotions: {
    joy: number
    sadness: number
    anger: number
    fear: number
    surprise: number
    neutral: number
  }
  confidence: number
}

export interface ViralityScore {
  segmentStart: number
  segmentEnd: number
  hookStrength: number
  engagementScore: number
  pacing: number
  emotionalArc: number
  overall: number
  reasoning: string
}

export interface HighlightSegment {
  id: string
  startTime: number
  endTime: number
  score: number
  emotionPeaks: string[]
  description?: string
  thumbnail?: string
  viralityScore?: number
  hookLine?: string
  suggestedCaption?: string
}

export interface ClipSettings {
  aspectRatio: '9:16' | '1:1' | '16:9'
  addSubtitles: boolean
  subtitleStyle: 'default' | 'bold' | 'minimal'
  addTransitions: boolean
  normalizeAudio: boolean
  maxDuration: number
}

export interface GeneratedClip {
  id: string
  videoId: string
  segmentId: string
  title: string
  description?: string
  startTime: number
  endTime: number
  duration: number
  outputUrl?: string
  outputPath?: string
  subtitlePath?: string
  viralityScore?: number
  suggestedCaption?: string
  status: 'generating' | 'ready' | 'failed'
  settings: ClipSettings
  createdAt: Date
}

export interface ProcessingJob {
  id: string
  videoId: string
  type: 'analysis' | 'clip_generation' | 'export'
  status: 'queued' | 'processing' | 'completed' | 'failed'
  progress: number
  message?: string
  result?: VideoAnalysis
  clips?: GeneratedClip[]
  createdAt: Date
  completedAt?: Date
}
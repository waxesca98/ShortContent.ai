export interface VideoFile {
  id: string
  name: string
  size: number
  type: string
  url?: string
  file?: File
  duration?: number
  thumbnail?: string
  width?: number
  height?: number
}

export interface VideoAnalysis {
  id: string
  videoId: string
  emotions: EmotionData[]
  highlights: HighlightSegment[]
  transcript?: string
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

export interface HighlightSegment {
  id: string
  startTime: number
  endTime: number
  score: number
  emotionPeaks: string[]
  description?: string
  thumbnail?: string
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
  filePath?: string
  status: 'generating' | 'ready' | 'failed'
  platform?: string
  createdAt: Date
}

export interface ProcessingJob {
  id: string
  videoId: string
  type: 'analysis' | 'clip_generation' | 'export'
  status: 'queued' | 'processing' | 'completed' | 'failed'
  progress: number
  message?: string
  result?: any
  createdAt: Date
  completedAt?: Date
}

import { join } from 'path'

export const config = {
  uploadsDir: join(process.cwd(), 'uploads'),
  clipsDir: join(process.cwd(), 'clips'),
  tempDir: join(process.cwd(), 'temp'),
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  maxFileSizeMB: 500,
  maxClipDuration: 60,
  defaultClipDuration: 30,
  supportedFormats: ['video/mp4', 'video/mov', 'video/avi', 'video/mkv', 'video/webm'],
}

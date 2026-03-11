import { NextRequest, NextResponse } from 'next/server'
import { videoProcessor } from '@/lib/services/videoProcessor'
import { aiAnalyzer } from '@/lib/services/aiAnalyzer'
import { VideoFile, ProcessingJob, VideoAnalysis } from '@/types'

// In-memory job store (replace with Redis/DB in production)
const processingJobs = new Map<string, ProcessingJob>()

export async function POST(request: NextRequest) {
  try {
    const { videoId, videoFile } = await request.json()

    if (!videoId || !videoFile) {
      return NextResponse.json(
        { error: 'Missing required fields: videoId and videoFile' },
        { status: 400 }
      )
    }

    const jobId = `job_${Date.now()}`
    const job: ProcessingJob = {
      id: jobId,
      videoId,
      type: 'analysis',
      status: 'queued',
      progress: 0,
      createdAt: new Date(),
    }

    processingJobs.set(jobId, job)
    processVideoAsync(jobId, videoFile as VideoFile)

    return NextResponse.json({
      success: true,
      jobId,
      message: 'Video processing started',
    })
  } catch (error) {
    console.error('Processing error:', error)
    return NextResponse.json({ error: 'Failed to start processing' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const jobId = searchParams.get('jobId')

  if (!jobId) {
    return NextResponse.json({ error: 'Missing jobId parameter' }, { status: 400 })
  }

  const job = processingJobs.get(jobId)
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  return NextResponse.json({ job })
}

// Retrieve completed analysis results
export async function PUT(request: NextRequest) {
  const { jobId } = await request.json()

  if (!jobId) {
    return NextResponse.json({ error: 'Missing jobId' }, { status: 400 })
  }

  const job = processingJobs.get(jobId)
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  if (job.status !== 'completed') {
    return NextResponse.json({ error: 'Job not completed yet' }, { status: 400 })
  }

  return NextResponse.json({ success: true, job })
}

function updateJob(jobId: string, updates: Partial<ProcessingJob>) {
  const job = processingJobs.get(jobId)
  if (job) {
    Object.assign(job, updates)
    processingJobs.set(jobId, job)
  }
}

async function processVideoAsync(jobId: string, videoFile: VideoFile) {
  const job = processingJobs.get(jobId)
  if (!job) return

  try {
    const filepath = videoFile.filepath
    if (!filepath) throw new Error('No file path provided')

    // Step 1: Extract metadata
    updateJob(jobId, { status: 'processing', progress: 5, message: 'Extracting video metadata...' })
    const metadata = await videoProcessor.extractMetadata(filepath)

    // Step 2: Extract audio
    updateJob(jobId, { progress: 15, message: 'Extracting audio track...' })
    const audioPath = await videoProcessor.extractAudio(filepath)

    // Step 3: Transcribe with Whisper
    updateJob(jobId, { progress: 30, message: 'Transcribing audio with Whisper AI...' })
    const { text: transcript, segments: transcriptSegments } = await aiAnalyzer.transcribe(audioPath)

    // Step 4: AI analysis with GPT-4
    updateJob(jobId, { progress: 60, message: 'AI analyzing content for viral moments...' })
    const { highlights, viralityScores, emotions } = await aiAnalyzer.analyzeForHighlights(
      transcript,
      transcriptSegments,
      metadata.duration
    )

    // Step 5: Generate thumbnails for highlights
    updateJob(jobId, { progress: 85, message: 'Generating preview thumbnails...' })
    for (const highlight of highlights) {
      try {
        const thumbPath = await videoProcessor.generateThumbnail(
          filepath,
          highlight.startTime + 2
        )
        highlight.thumbnail = `/api/video/${thumbPath.split('/').pop()}`
      } catch {
        // Thumbnail generation is non-critical
      }
    }

    // Build the analysis result
    const analysis: VideoAnalysis = {
      id: `analysis_${Date.now()}`,
      videoId: videoFile.id,
      metadata,
      emotions,
      highlights,
      transcript,
      transcriptSegments,
      viralityScores,
      processingStatus: 'completed',
      createdAt: new Date(),
    }

    updateJob(jobId, {
      progress: 100,
      status: 'completed',
      message: `Analysis complete! Found ${highlights.length} highlight clips.`,
      result: analysis,
      completedAt: new Date(),
    })

    // Clean up temp audio file
    await videoProcessor.cleanup(audioPath)
  } catch (error) {
    console.error('Processing failed:', error)
    updateJob(jobId, {
      status: 'failed',
      message: error instanceof Error ? error.message : 'Processing failed',
    })
  }
}
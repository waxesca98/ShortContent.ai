import { NextRequest, NextResponse } from 'next/server'
import { videoProcessor } from '@/lib/services/videoProcessor'
import { VideoFile, ProcessingJob, VideoAnalysis } from '@/types'
import { prisma } from '@/lib/db'

// In-memory fallback when database is not available
const processingJobs = new Map<string, ProcessingJob & { result?: VideoAnalysis }>()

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

    // Try to create job in database
    try {
      await prisma.processingJob.create({
        data: {
          id: jobId,
          videoId,
          type: 'analysis',
          status: 'queued',
          progress: 0,
        },
      })
    } catch {
      // Fallback to in-memory
      const job: ProcessingJob = {
        id: jobId,
        videoId,
        type: 'analysis',
        status: 'queued',
        progress: 0,
        createdAt: new Date(),
      }
      processingJobs.set(jobId, job)
    }

    // Start processing asynchronously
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

  // Try database first
  try {
    const job = await prisma.processingJob.findUnique({ where: { id: jobId } })
    if (job) {
      return NextResponse.json({
        job,
        status: job.status,
        progress: job.progress,
        message: job.message,
        result: job.result,
      })
    }
  } catch {
    // Fallback to in-memory
  }

  const job = processingJobs.get(jobId)
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  return NextResponse.json({
    job,
    status: job.status,
    progress: job.progress,
    message: job.message,
    result: job.result,
  })
}

async function updateJobProgress(
  jobId: string,
  progress: number,
  message: string,
  status?: string
) {
  try {
    await prisma.processingJob.update({
      where: { id: jobId },
      data: {
        progress,
        message,
        ...(status ? { status } : {}),
      },
    })
  } catch {
    // Fallback to in-memory
    const job = processingJobs.get(jobId)
    if (job) {
      job.progress = progress
      job.message = message
      if (status) job.status = status as any
      processingJobs.set(jobId, job)
    }
  }
}

async function processVideoAsync(jobId: string, videoFile: VideoFile) {
  try {
    await updateJobProgress(jobId, 5, 'Starting video analysis...', 'processing')

    const analysis = await videoProcessor.processVideo(videoFile, (progress, message) => {
      updateJobProgress(jobId, progress, message)
    })

    // Save analysis to database
    try {
      await prisma.videoAnalysis.create({
        data: {
          videoId: videoFile.id,
          emotions: analysis.emotions as any,
          highlights: analysis.highlights as any,
          transcript: analysis.transcript,
          processingStatus: 'completed',
        },
      })

      await prisma.processingJob.update({
        where: { id: jobId },
        data: {
          status: 'completed',
          progress: 100,
          message: 'Analysis complete!',
          result: {
            id: analysis.id,
            videoId: analysis.videoId,
            highlights: analysis.highlights,
            transcript: analysis.transcript,
            emotionCount: analysis.emotions.length,
            processingStatus: 'completed',
          } as any,
          completedAt: new Date(),
        },
      })
    } catch {
      // Fallback to in-memory
      const job = processingJobs.get(jobId)
      if (job) {
        job.status = 'completed'
        job.progress = 100
        job.message = 'Analysis complete!'
        job.completedAt = new Date()
        job.result = analysis
        processingJobs.set(jobId, job)
      }
    }
  } catch (error) {
    console.error('Processing failed:', error)
    const errorMessage = error instanceof Error ? error.message : 'Processing failed'

    try {
      await prisma.processingJob.update({
        where: { id: jobId },
        data: { status: 'failed', message: errorMessage },
      })
    } catch {
      const job = processingJobs.get(jobId)
      if (job) {
        job.status = 'failed'
        job.message = errorMessage
        processingJobs.set(jobId, job)
      }
    }
  }
}

// GET results endpoint
export async function PUT(request: NextRequest) {
  const { jobId } = await request.json()

  if (!jobId) {
    return NextResponse.json({ error: 'Missing jobId' }, { status: 400 })
  }

  // Try database first
  try {
    const job = await prisma.processingJob.findUnique({ where: { id: jobId } })
    if (job) {
      if (job.status !== 'completed') {
        return NextResponse.json({ error: 'Job not completed yet' }, { status: 400 })
      }
      return NextResponse.json({ success: true, analysis: job.result, job })
    }
  } catch {
    // Fallback
  }

  const job = processingJobs.get(jobId)
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  if (job.status !== 'completed') {
    return NextResponse.json({ error: 'Job not completed yet' }, { status: 400 })
  }

  return NextResponse.json({ success: true, analysis: job.result, job })
}

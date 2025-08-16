import { NextRequest, NextResponse } from 'next/server'
import { videoProcessor } from '@/lib/services/videoProcessor'
import { VideoFile, ProcessingJob } from '@/types'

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

    // Create processing job
    const jobId = `job_${Date.now()}`
    const job: ProcessingJob = {
      id: jobId,
      videoId,
      type: 'analysis',
      status: 'queued',
      progress: 0,
      createdAt: new Date()
    }

    processingJobs.set(jobId, job)

    // Start processing asynchronously
    processVideoAsync(jobId, videoFile as VideoFile)

    return NextResponse.json({
      success: true,
      jobId,
      message: 'Video processing started',
      estimatedTime: '2-5 minutes'
    })

  } catch (error) {
    console.error('Processing error:', error)
    return NextResponse.json(
      { error: 'Failed to start processing' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const jobId = searchParams.get('jobId')
  
  if (!jobId) {
    return NextResponse.json(
      { error: 'Missing jobId parameter' },
      { status: 400 }
    )
  }

  const job = processingJobs.get(jobId)
  
  if (!job) {
    return NextResponse.json(
      { error: 'Job not found' },
      { status: 404 }
    )
  }

  return NextResponse.json({
    job,
    status: job.status,
    progress: job.progress,
    message: job.message
  })
}

async function processVideoAsync(jobId: string, videoFile: VideoFile) {
  const job = processingJobs.get(jobId)
  if (!job) return

  try {
    // Update job status
    job.status = 'processing'
    job.progress = 10
    job.message = 'Extracting video metadata...'
    processingJobs.set(jobId, job)

    // Simulate processing steps with progress updates
    await new Promise(resolve => setTimeout(resolve, 1000))
    job.progress = 25
    job.message = 'Generating transcript...'
    processingJobs.set(jobId, job)

    await new Promise(resolve => setTimeout(resolve, 2000))
    job.progress = 50
    job.message = 'Analyzing emotions and engagement...'
    processingJobs.set(jobId, job)

    await new Promise(resolve => setTimeout(resolve, 2000))
    job.progress = 75
    job.message = 'Identifying highlight segments...'
    processingJobs.set(jobId, job)

    // Actual processing
    const analysis = await videoProcessor.processVideo(videoFile)
    
    await new Promise(resolve => setTimeout(resolve, 1000))
    job.progress = 100
    job.status = 'completed'
    job.message = 'Analysis complete!'
    job.completedAt = new Date()
    processingJobs.set(jobId, job)

    // Store analysis result (in a real app, this would go to a database)
    // For now, we'll add it to the job object
    ;(job as any).result = analysis

  } catch (error) {
    console.error('Processing failed:', error)
    job.status = 'failed'
    job.message = error instanceof Error ? error.message : 'Processing failed'
    processingJobs.set(jobId, job)
  }
}

// Endpoint to get processing results
export async function PUT(request: NextRequest) {
  const { jobId } = await request.json()
  
  if (!jobId) {
    return NextResponse.json(
      { error: 'Missing jobId' },
      { status: 400 }
    )
  }

  const job = processingJobs.get(jobId)
  
  if (!job) {
    return NextResponse.json(
      { error: 'Job not found' },
      { status: 404 }
    )
  }

  if (job.status !== 'completed') {
    return NextResponse.json(
      { error: 'Job not completed yet' },
      { status: 400 }
    )
  }

  return NextResponse.json({
    success: true,
    analysis: (job as any).result,
    job
  })
}
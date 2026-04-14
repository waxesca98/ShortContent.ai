import { NextRequest, NextResponse } from 'next/server'
import { videoProcessor } from '@/lib/services/videoProcessor'
import { GeneratedClip, VideoFile, HighlightSegment } from '@/types'
import { prisma } from '@/lib/db'

// In-memory fallback
const generatedClips = new Map<string, GeneratedClip>()

export async function POST(request: NextRequest) {
  try {
    const { videoFile, segments, clipSettings } = await request.json()

    if (!videoFile || !segments || !Array.isArray(segments)) {
      return NextResponse.json(
        { error: 'Missing required fields: videoFile and segments' },
        { status: 400 }
      )
    }

    const clips: GeneratedClip[] = []

    for (const segment of segments as HighlightSegment[]) {
      const clipId = `clip_${Date.now()}_${segment.id}`

      const clip: GeneratedClip = {
        id: clipId,
        videoId: videoFile.id,
        segmentId: segment.id,
        title: segment.description || `Clip ${clips.length + 1}`,
        startTime: segment.startTime,
        endTime: segment.endTime,
        duration: segment.endTime - segment.startTime,
        status: 'generating',
        createdAt: new Date(),
      }

      clips.push(clip)

      // Try database
      try {
        await prisma.generatedClip.create({
          data: {
            id: clipId,
            videoId: videoFile.id,
            segmentId: segment.id,
            title: clip.title,
            startTime: segment.startTime,
            endTime: segment.endTime,
            duration: clip.duration,
            platform: clipSettings?.platform || 'general',
            status: 'generating',
          },
        })
      } catch {
        generatedClips.set(clipId, clip)
      }

      // Start generating clip asynchronously
      generateClipAsync(clipId, videoFile as VideoFile, segment, clipSettings)
    }

    return NextResponse.json({
      success: true,
      clips,
      message: `Started generating ${clips.length} clips`,
    })
  } catch (error) {
    console.error('Clip generation error:', error)
    return NextResponse.json({ error: 'Failed to start clip generation' }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const clipId = searchParams.get('clipId')
  const videoId = searchParams.get('videoId')

  if (clipId) {
    try {
      const clip = await prisma.generatedClip.findUnique({ where: { id: clipId } })
      if (clip) return NextResponse.json({ clip })
    } catch {
      const clip = generatedClips.get(clipId)
      if (clip) return NextResponse.json({ clip })
    }
    return NextResponse.json({ error: 'Clip not found' }, { status: 404 })
  }

  if (videoId) {
    try {
      const clips = await prisma.generatedClip.findMany({ where: { videoId } })
      return NextResponse.json({ clips })
    } catch {
      const clips = Array.from(generatedClips.values()).filter((c) => c.videoId === videoId)
      return NextResponse.json({ clips })
    }
  }

  try {
    const clips = await prisma.generatedClip.findMany({ orderBy: { createdAt: 'desc' } })
    return NextResponse.json({ clips })
  } catch {
    return NextResponse.json({ clips: Array.from(generatedClips.values()) })
  }
}

async function generateClipAsync(
  clipId: string,
  videoFile: VideoFile,
  segment: HighlightSegment,
  clipSettings: any = {}
) {
  try {
    const { filePath, outputUrl } = await videoProcessor.generateClipFile(videoFile, segment, {
      platform: clipSettings?.platform || 'general',
      addFadeIn: clipSettings?.addTransitions ?? true,
      addFadeOut: clipSettings?.addTransitions ?? true,
    })

    // Update in database
    try {
      await prisma.generatedClip.update({
        where: { id: clipId },
        data: {
          status: 'ready',
          filePath,
          outputUrl,
        },
      })
    } catch {
      const clip = generatedClips.get(clipId)
      if (clip) {
        clip.status = 'ready'
        clip.outputUrl = outputUrl
        generatedClips.set(clipId, clip)
      }
    }
  } catch (error) {
    console.error('Clip generation failed:', error)
    try {
      await prisma.generatedClip.update({
        where: { id: clipId },
        data: {
          status: 'failed',
          description: error instanceof Error ? error.message : 'Generation failed',
        },
      })
    } catch {
      const clip = generatedClips.get(clipId)
      if (clip) {
        clip.status = 'failed'
        generatedClips.set(clipId, clip)
      }
    }
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const clipId = searchParams.get('clipId')

    if (!clipId) {
      return NextResponse.json({ error: 'Missing clipId' }, { status: 400 })
    }

    try {
      await prisma.generatedClip.delete({ where: { id: clipId } })
    } catch {
      if (!generatedClips.has(clipId)) {
        return NextResponse.json({ error: 'Clip not found' }, { status: 404 })
      }
      generatedClips.delete(clipId)
    }

    return NextResponse.json({ success: true, message: 'Clip deleted successfully' })
  } catch (error) {
    console.error('Clip deletion error:', error)
    return NextResponse.json({ error: 'Failed to delete clip' }, { status: 500 })
  }
}

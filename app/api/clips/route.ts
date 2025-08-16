import { NextRequest, NextResponse } from 'next/server'
import { videoProcessor } from '@/lib/services/videoProcessor'
import { GeneratedClip, VideoFile, HighlightSegment } from '@/types'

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

    // Generate clips for each segment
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
        createdAt: new Date()
      }

      clips.push(clip)
      generatedClips.set(clipId, clip)

      // Start generating clip asynchronously
      generateClipAsync(clipId, videoFile as VideoFile, segment, clipSettings)
    }

    return NextResponse.json({
      success: true,
      clips,
      message: `Started generating ${clips.length} clips`
    })

  } catch (error) {
    console.error('Clip generation error:', error)
    return NextResponse.json(
      { error: 'Failed to start clip generation' },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const clipId = searchParams.get('clipId')
  const videoId = searchParams.get('videoId')
  
  if (clipId) {
    const clip = generatedClips.get(clipId)
    if (!clip) {
      return NextResponse.json(
        { error: 'Clip not found' },
        { status: 404 }
      )
    }
    return NextResponse.json({ clip })
  }
  
  if (videoId) {
    const clips = Array.from(generatedClips.values())
      .filter(clip => clip.videoId === videoId)
    return NextResponse.json({ clips })
  }

  return NextResponse.json({
    clips: Array.from(generatedClips.values())
  })
}

async function generateClipAsync(
  clipId: string, 
  videoFile: VideoFile, 
  segment: HighlightSegment,
  clipSettings: any = {}
) {
  const clip = generatedClips.get(clipId)
  if (!clip) return

  try {
    // Simulate clip generation (in reality, this would use FFmpeg)
    await new Promise(resolve => setTimeout(resolve, 3000))
    
    // Generate the actual clip file
    const outputPath = await videoProcessor.generateClip(videoFile, segment)
    
    // Apply any additional settings (transitions, filters, etc.)
    if (clipSettings.addTransitions) {
      // TODO: Add smooth transitions
    }
    
    if (clipSettings.enhanceAudio) {
      // TODO: Audio enhancement
    }
    
    if (clipSettings.addSubtitles) {
      // TODO: Generate and overlay subtitles
    }

    // Update clip status
    clip.status = 'ready'
    clip.outputUrl = `/api/download/${outputPath}`
    generatedClips.set(clipId, clip)

  } catch (error) {
    console.error('Clip generation failed:', error)
    clip.status = 'failed'
    generatedClips.set(clipId, clip)
  }
}

// Endpoint for updating clip settings
export async function PUT(request: NextRequest) {
  try {
    const { clipId, updates } = await request.json()
    
    if (!clipId) {
      return NextResponse.json(
        { error: 'Missing clipId' },
        { status: 400 }
      )
    }

    const clip = generatedClips.get(clipId)
    if (!clip) {
      return NextResponse.json(
        { error: 'Clip not found' },
        { status: 404 }
      )
    }

    // Update clip properties
    Object.assign(clip, updates)
    generatedClips.set(clipId, clip)

    return NextResponse.json({
      success: true,
      clip,
      message: 'Clip updated successfully'
    })

  } catch (error) {
    console.error('Clip update error:', error)
    return NextResponse.json(
      { error: 'Failed to update clip' },
      { status: 500 }
    )
  }
}

// Endpoint for deleting clips
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const clipId = searchParams.get('clipId')
    
    if (!clipId) {
      return NextResponse.json(
        { error: 'Missing clipId' },
        { status: 400 }
      )
    }

    const clip = generatedClips.get(clipId)
    if (!clip) {
      return NextResponse.json(
        { error: 'Clip not found' },
        { status: 404 }
      )
    }

    // TODO: Delete the actual file from storage
    
    generatedClips.delete(clipId)

    return NextResponse.json({
      success: true,
      message: 'Clip deleted successfully'
    })

  } catch (error) {
    console.error('Clip deletion error:', error)
    return NextResponse.json(
      { error: 'Failed to delete clip' },
      { status: 500 }
    )
  }
}
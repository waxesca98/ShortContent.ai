import { NextRequest, NextResponse } from 'next/server'
import { videoProcessor } from '@/lib/services/videoProcessor'
import { GeneratedClip, VideoFile, HighlightSegment, ClipSettings, TranscriptSegment } from '@/types'

const generatedClips = new Map<string, GeneratedClip>()

const defaultSettings: ClipSettings = {
  aspectRatio: '9:16',
  addSubtitles: true,
  subtitleStyle: 'bold',
  addTransitions: true,
  normalizeAudio: true,
  maxDuration: 60,
}

export async function POST(request: NextRequest) {
  try {
    const { videoFile, segments, clipSettings, transcriptSegments } = await request.json()

    if (!videoFile || !segments || !Array.isArray(segments)) {
      return NextResponse.json(
        { error: 'Missing required fields: videoFile and segments' },
        { status: 400 }
      )
    }

    const settings: ClipSettings = { ...defaultSettings, ...clipSettings }
    const clips: GeneratedClip[] = []

    for (const segment of segments as HighlightSegment[]) {
      const clipId = `clip_${Date.now()}_${segment.id}`

      const clip: GeneratedClip = {
        id: clipId,
        videoId: videoFile.id,
        segmentId: segment.id,
        title: segment.description || `Clip ${clips.length + 1}`,
        description: segment.hookLine,
        startTime: segment.startTime,
        endTime: segment.endTime,
        duration: segment.endTime - segment.startTime,
        viralityScore: segment.viralityScore,
        suggestedCaption: segment.suggestedCaption,
        status: 'generating',
        settings,
        createdAt: new Date(),
      }

      clips.push(clip)
      generatedClips.set(clipId, clip)

      generateClipAsync(clipId, videoFile as VideoFile, segment, settings, transcriptSegments || [])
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
    const clip = generatedClips.get(clipId)
    if (!clip) return NextResponse.json({ error: 'Clip not found' }, { status: 404 })
    return NextResponse.json({ clip })
  }

  if (videoId) {
    const clips = Array.from(generatedClips.values()).filter(c => c.videoId === videoId)
    return NextResponse.json({ clips })
  }

  return NextResponse.json({ clips: Array.from(generatedClips.values()) })
}

async function generateClipAsync(
  clipId: string,
  videoFile: VideoFile,
  segment: HighlightSegment,
  settings: ClipSettings,
  transcriptSegments: TranscriptSegment[]
) {
  const clip = generatedClips.get(clipId)
  if (!clip || !videoFile.filepath) return

  try {
    const outputFilename = `${clipId}.mp4`

    // Generate the clip with FFmpeg (crop, transitions, audio normalization)
    let outputPath = await videoProcessor.generateClip(
      videoFile.filepath,
      segment,
      settings,
      outputFilename
    )

    // Burn subtitles if requested
    if (settings.addSubtitles && transcriptSegments.length > 0) {
      try {
        const srtPath = await videoProcessor.generateSubtitleFile(
          transcriptSegments,
          segment.startTime,
          segment.endTime
        )
        const subtitledPath = await videoProcessor.burnSubtitles(
          outputPath,
          srtPath,
          settings.subtitleStyle
        )
        await videoProcessor.cleanup(outputPath)
        await videoProcessor.cleanup(srtPath)
        outputPath = subtitledPath
      } catch (e) {
        console.warn('Subtitle burn failed, using clip without subs:', e)
      }
    }

    clip.status = 'ready'
    clip.outputPath = outputPath
    clip.outputUrl = `/api/download/${outputPath.split('/').pop()}`
    generatedClips.set(clipId, clip)
  } catch (error) {
    console.error('Clip generation failed:', error)
    clip.status = 'failed'
    generatedClips.set(clipId, clip)
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { clipId, updates } = await request.json()
    if (!clipId) return NextResponse.json({ error: 'Missing clipId' }, { status: 400 })

    const clip = generatedClips.get(clipId)
    if (!clip) return NextResponse.json({ error: 'Clip not found' }, { status: 404 })

    Object.assign(clip, updates)
    generatedClips.set(clipId, clip)

    return NextResponse.json({ success: true, clip })
  } catch (error) {
    console.error('Clip update error:', error)
    return NextResponse.json({ error: 'Failed to update clip' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const clipId = searchParams.get('clipId')
    if (!clipId) return NextResponse.json({ error: 'Missing clipId' }, { status: 400 })

    const clip = generatedClips.get(clipId)
    if (!clip) return NextResponse.json({ error: 'Clip not found' }, { status: 404 })

    if (clip.outputPath) {
      await videoProcessor.cleanup(clip.outputPath)
    }

    generatedClips.delete(clipId)
    return NextResponse.json({ success: true, message: 'Clip deleted successfully' })
  } catch (error) {
    console.error('Clip deletion error:', error)
    return NextResponse.json({ error: 'Failed to delete clip' }, { status: 500 })
  }
}
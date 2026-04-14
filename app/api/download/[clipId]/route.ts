import { NextRequest, NextResponse } from 'next/server'
import { readFile, stat } from 'fs/promises'
import { join } from 'path'
import { prisma } from '@/lib/db'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clipId: string }> }
) {
  try {
    const { clipId } = await params

    // Try to find clip in database
    let clip: any = null
    try {
      clip = await prisma.generatedClip.findUnique({ where: { id: clipId } })
    } catch {
      // Database not available
    }

    if (!clip || !clip.filePath) {
      // Try to find the clip file directly in public/clips
      const clipsDir = join(process.cwd(), 'public', 'clips')
      const possibleFile = join(clipsDir, `${clipId}.mp4`)

      try {
        await stat(possibleFile)
        const fileBuffer = await readFile(possibleFile)
        return new NextResponse(new Uint8Array(fileBuffer), {
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Disposition': `attachment; filename="${clipId}.mp4"`,
            'Content-Length': fileBuffer.length.toString(),
          },
        })
      } catch {
        return NextResponse.json({ error: 'Clip not found or not ready' }, { status: 404 })
      }
    }

    if (clip.status !== 'ready') {
      return NextResponse.json(
        { error: 'Clip is not ready yet', status: clip.status },
        { status: 400 }
      )
    }

    // Read and serve the clip file
    try {
      await stat(clip.filePath)
    } catch {
      return NextResponse.json({ error: 'Clip file not found on disk' }, { status: 404 })
    }

    const fileBuffer = await readFile(clip.filePath)
    const filename = `${clip.title || clipId}.mp4`.replace(/[^a-zA-Z0-9._-]/g, '_')

    return new NextResponse(new Uint8Array(fileBuffer), {
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': fileBuffer.length.toString(),
      },
    })
  } catch (error) {
    console.error('Download error:', error)
    return NextResponse.json({ error: 'Failed to download clip' }, { status: 500 })
  }
}

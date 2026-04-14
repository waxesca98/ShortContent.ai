import { NextRequest, NextResponse } from 'next/server'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { prisma } from '@/lib/db'
import { getVideoMetadata, isFFmpegAvailable } from '@/lib/services/ffmpeg'

const MAX_FILE_SIZE = 500 * 1024 * 1024 // 500MB
const ALLOWED_TYPES = ['video/mp4', 'video/mov', 'video/avi', 'video/mkv', 'video/webm', 'video/quicktime']

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('video') as File

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: 'File too large. Maximum size is 500MB' }, { status: 400 })
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: 'Invalid file type. Supported: MP4, MOV, AVI, MKV, WebM' },
        { status: 400 }
      )
    }

    const uploadsDir = join(process.cwd(), 'uploads')
    await mkdir(uploadsDir, { recursive: true })

    const timestamp = Date.now()
    const safeName = file.name
      .replace(/[^a-zA-Z0-9._-]/g, '_')  // strip unsafe chars
      .replace(/\.{2,}/g, '_')             // collapse ".." path traversal sequences
    const filename = `${timestamp}_${safeName}`
    const filepath = join(uploadsDir, filename)

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    await writeFile(filepath, buffer)

    // Extract metadata if FFmpeg is available
    let duration: number | undefined
    let width: number | undefined
    let height: number | undefined
    let fps: number | undefined

    const hasFFmpeg = await isFFmpegAvailable()
    if (hasFFmpeg) {
      try {
        const metadata = await getVideoMetadata(filepath)
        duration = metadata.duration
        width = metadata.width
        height = metadata.height
        fps = metadata.fps
      } catch (err) {
        console.warn('Metadata extraction failed:', err)
      }
    }

    // Save to database
    let video: any
    try {
      video = await prisma.video.create({
        data: {
          name: file.name,
          size: file.size,
          type: file.type,
          filePath: filepath,
          url: `/api/video/${filename}`,
          duration,
          width,
          height,
          fps,
        },
      })
    } catch (dbError) {
      console.warn('Database not available, using in-memory:', dbError)
      video = {
        id: timestamp.toString(),
        name: file.name,
        size: file.size,
        type: file.type,
        filePath: filepath,
        url: `/api/video/${filename}`,
        duration,
        width,
        height,
        fps,
        createdAt: new Date(),
      }
    }

    return NextResponse.json({
      success: true,
      video: {
        id: video.id,
        name: video.name,
        size: video.size,
        type: video.type,
        url: `/api/video/${filename}`,
        duration: video.duration,
      },
      message: 'File uploaded successfully',
    })
  } catch (error) {
    console.error('Upload error:', error)
    return NextResponse.json({ error: 'Failed to upload file' }, { status: 500 })
  }
}

export async function GET() {
  return NextResponse.json({
    maxSize: MAX_FILE_SIZE,
    allowedTypes: ALLOWED_TYPES,
    endpoint: '/api/upload',
  })
}

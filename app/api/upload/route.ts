import { NextRequest, NextResponse } from 'next/server'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { VideoFile } from '@/types'
import { config } from '@/lib/config'

const MAX_FILE_SIZE = config.maxFileSizeMB * 1024 * 1024

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('video') as File

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `File too large. Maximum size is ${config.maxFileSizeMB}MB` },
        { status: 400 }
      )
    }

    if (!config.supportedFormats.includes(file.type)) {
      return NextResponse.json(
        { error: 'Invalid file type. Supported: MP4, MOV, AVI, MKV, WebM' },
        { status: 400 }
      )
    }

    await mkdir(config.uploadsDir, { recursive: true })

    const timestamp = Date.now()
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const filename = `${timestamp}_${safeName}`
    const filepath = join(config.uploadsDir, filename)

    const bytes = await file.arrayBuffer()
    await writeFile(filepath, Buffer.from(bytes))

    const videoFile: VideoFile = {
      id: timestamp.toString(),
      name: file.name,
      size: file.size,
      type: file.type,
      url: `/api/video/${filename}`,
      filepath,
    }

    return NextResponse.json({
      success: true,
      video: videoFile,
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
    allowedTypes: config.supportedFormats,
    endpoint: '/api/upload',
  })
}
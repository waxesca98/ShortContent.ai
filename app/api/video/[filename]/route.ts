import { NextRequest, NextResponse } from 'next/server'
import { readFile, access, stat } from 'fs/promises'
import { join } from 'path'
import { config } from '@/lib/config'

export async function GET(
  request: NextRequest,
  { params }: { params: { filename: string } }
) {
  try {
    const { filename } = params

    // Check uploads, clips, and temp directories
    const dirs = [config.uploadsDir, config.clipsDir, config.tempDir]
    let filepath = ''

    for (const dir of dirs) {
      const candidate = join(dir, filename)
      try {
        await access(candidate)
        filepath = candidate
        break
      } catch {
        continue
      }
    }

    if (!filepath) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 })
    }

    const fileStat = await stat(filepath)
    const buffer = await readFile(filepath)

    const ext = filename.split('.').pop()?.toLowerCase()
    const contentTypes: Record<string, string> = {
      mp4: 'video/mp4',
      webm: 'video/webm',
      mov: 'video/quicktime',
      avi: 'video/x-msvideo',
      mkv: 'video/x-matroska',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
    }

    return new NextResponse(buffer.buffer as ArrayBuffer, {
      headers: {
        'Content-Type': contentTypes[ext || ''] || 'application/octet-stream',
        'Content-Length': fileStat.size.toString(),
        'Accept-Ranges': 'bytes',
      },
    })
  } catch {
    return NextResponse.json({ error: 'File not found' }, { status: 404 })
  }
}

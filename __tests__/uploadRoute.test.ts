import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── mock filesystem and services before importing the route ──────────────────
vi.mock('fs/promises', () => ({
  writeFile: vi.fn().mockResolvedValue(undefined),
  mkdir: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/db', () => ({
  prisma: {
    video: {
      create: vi.fn().mockRejectedValue(new Error('DB unavailable')),
    },
  },
}))

vi.mock('@/lib/services/ffmpeg', () => ({
  isFFmpegAvailable: vi.fn().mockResolvedValue(false),
  getVideoMetadata: vi.fn(),
}))

// ── build a fake NextRequest ──────────────────────────────────────────────────
function makeRequest(
  method: string,
  url: string,
  options: { formData?: FormData } = {}
) {
  return {
    method,
    url,
    headers: new Map<string, string>(),
    async json() { return {} },
    async formData() { return options.formData ?? new FormData() },
  } as any
}

function makeVideoFile(opts: { name: string; size: number; type: string }): File {
  const blob = new Blob(['x'.repeat(Math.min(opts.size, 10))], { type: opts.type })
  return new File([blob], opts.name, { type: opts.type })
}

// ── import route after mocks ──────────────────────────────────────────────────
const { POST, GET } = await import('@/app/api/upload/route')

// ── GET returns constraints ───────────────────────────────────────────────────
describe('GET /api/upload', () => {
  it('returns maxSize, allowedTypes, and endpoint', async () => {
    const res = await GET()
    const body = await res.json()
    expect(body).toHaveProperty('maxSize')
    expect(body).toHaveProperty('allowedTypes')
    expect(body).toHaveProperty('endpoint', '/api/upload')
    expect(Array.isArray(body.allowedTypes)).toBe(true)
  })

  it('maxSize is a positive number', async () => {
    const res = await GET()
    const body = await res.json()
    expect(typeof body.maxSize).toBe('number')
    expect(body.maxSize).toBeGreaterThan(0)
  })
})

// ── POST validation ───────────────────────────────────────────────────────────
describe('POST /api/upload – validation', () => {
  it('returns 400 when no file is provided', async () => {
    const fd = new FormData()  // no "video" field
    const req = makeRequest('POST', 'http://localhost/api/upload', { formData: fd })
    const res = await POST(req)
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body).toHaveProperty('error')
  })

  it('returns 400 for an unsupported MIME type', async () => {
    const fd = new FormData()
    fd.append('video', makeVideoFile({ name: 'doc.pdf', size: 100, type: 'application/pdf' }))
    const req = makeRequest('POST', 'http://localhost/api/upload', { formData: fd })
    const res = await POST(req)
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/invalid file type/i)
  })

  it('returns 400 for a file that exceeds 500 MB', async () => {
    const bigFile = makeVideoFile({ name: 'huge.mp4', size: 500 * 1024 * 1024 + 1, type: 'video/mp4' })
    // Override size property (File.size is read-only so we mock it on the FormData side)
    Object.defineProperty(bigFile, 'size', { value: 500 * 1024 * 1024 + 1 })
    const fd = new FormData()
    fd.append('video', bigFile)
    const req = makeRequest('POST', 'http://localhost/api/upload', { formData: fd })
    const res = await POST(req)
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toMatch(/too large/i)
  })

  it('returns 200 for a valid mp4 upload', async () => {
    const fd = new FormData()
    fd.append('video', makeVideoFile({ name: 'clip.mp4', size: 1024, type: 'video/mp4' }))
    const req = makeRequest('POST', 'http://localhost/api/upload', { formData: fd })
    const res = await POST(req)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.success).toBe(true)
    expect(body.video).toHaveProperty('id')
    expect(body.video).toHaveProperty('name', 'clip.mp4')
  })

  it('accepts video/quicktime (MOV)', async () => {
    const fd = new FormData()
    fd.append('video', makeVideoFile({ name: 'clip.mov', size: 1024, type: 'video/quicktime' }))
    const req = makeRequest('POST', 'http://localhost/api/upload', { formData: fd })
    const res = await POST(req)
    expect(res.status).toBe(200)
  })

  it('sanitises dangerous characters from filename', async () => {
    const fd = new FormData()
    fd.append('video', makeVideoFile({ name: '../evil; rm -rf /.mp4', size: 100, type: 'video/mp4' }))
    const req = makeRequest('POST', 'http://localhost/api/upload', { formData: fd })
    const res = await POST(req)
    // Should not crash — either succeeds (with safe name) or returns an error
    expect([200, 400, 500]).toContain(res.status)
    if (res.status === 200) {
      const { writeFile } = await import('fs/promises')
      const call = (writeFile as any).mock.calls.at(-1)
      const savedPath: string = call[0]
      // Path must not contain the literal ".." traversal
      expect(savedPath).not.toContain('..')
    }
  })
})

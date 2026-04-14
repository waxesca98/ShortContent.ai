// Mock Next.js server-side modules not available in test environment
vi.mock('next/server', () => ({
  NextRequest: class NextRequest {
    url: string
    headers: Map<string, string>
    constructor(url: string, init?: any) {
      this.url = url
      this.headers = new Map(Object.entries(init?.headers || {}))
    }
    async json() { return {} }
    async formData() { return new FormData() }
  },
  NextResponse: {
    json: (data: any, init?: any) => ({
      status: init?.status || 200,
      body: data,
      json: async () => data,
    }),
  },
}))

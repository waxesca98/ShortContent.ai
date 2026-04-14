'use client'

import { useState, useEffect } from 'react'
import Header from '@/components/Header'
import { GeneratedClip } from '@/types'

export default function Dashboard() {
  const [clips, setClips] = useState<GeneratedClip[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchClips()
  }, [])

  const fetchClips = async () => {
    try {
      const res = await fetch('/api/clips')
      const data = await res.json()
      setClips(data.clips || [])
    } catch (err) {
      console.error('Failed to fetch clips:', err)
    } finally {
      setLoading(false)
    }
  }

  const deleteClip = async (clipId: string) => {
    try {
      await fetch(`/api/clips?clipId=${clipId}`, { method: 'DELETE' })
      setClips((prev) => prev.filter((c) => c.id !== clipId))
    } catch (err) {
      console.error('Failed to delete clip:', err)
    }
  }

  const formatTime = (seconds: number): string => {
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  return (
    <div className="min-h-screen bg-tech-dark bg-tech-grid relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-10 w-72 h-72 bg-cyan-400/5 rounded-full blur-3xl animate-pulse-slow"></div>
        <div
          className="absolute bottom-20 right-10 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl animate-pulse-slow"
          style={{ animationDelay: '1s' }}
        ></div>
      </div>

      <Header />

      <main className="container mx-auto px-4 py-12 relative z-10">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-12">
            <div>
              <h1 className="text-4xl font-bold text-white mb-2">Your Clips</h1>
              <p className="text-gray-400">View and download your generated short-form content</p>
            </div>
            <a
              href="/"
              className="px-6 py-3 bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200"
            >
              + New Video
            </a>
          </div>

          {loading ? (
            <div className="text-center py-20">
              <div className="w-12 h-12 mx-auto border-4 border-cyan-400/30 border-t-cyan-400 rounded-full animate-spin mb-4"></div>
              <p className="text-gray-400">Loading clips...</p>
            </div>
          ) : clips.length === 0 ? (
            <div className="text-center py-20">
              <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-br from-cyan-400/10 to-cyan-600/10 rounded-2xl flex items-center justify-center border border-cyan-400/20">
                <svg
                  className="w-12 h-12 text-cyan-400/50"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                  />
                </svg>
              </div>
              <h3 className="text-xl font-semibold text-white mb-2">No clips yet</h3>
              <p className="text-gray-400 mb-6">
                Upload a video to start generating short-form content
              </p>
              <a
                href="/"
                className="inline-flex items-center space-x-2 px-6 py-3 bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                  />
                </svg>
                <span>Upload Video</span>
              </a>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {clips.map((clip) => (
                <div
                  key={clip.id}
                  className="tech-card p-6 hover:shadow-2xl hover:shadow-cyan-400/10 transition-all duration-300 group relative overflow-hidden"
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/5 via-transparent to-cyan-600/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>

                  <div className="relative z-10">
                    {/* Video preview area */}
                    <div className="w-full h-40 bg-tech-darker/50 rounded-lg mb-4 flex items-center justify-center border border-cyan-400/10 overflow-hidden">
                      {clip.outputUrl && clip.status === 'ready' ? (
                        <video
                          src={clip.outputUrl}
                          className="w-full h-full object-cover"
                          controls
                          muted
                        />
                      ) : (
                        <svg
                          className="w-12 h-12 text-cyan-400/30"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"
                          />
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        </svg>
                      )}
                    </div>

                    <h3 className="text-white font-medium mb-2 truncate">{clip.title}</h3>

                    <div className="flex items-center justify-between text-sm text-gray-400 mb-4">
                      <span>
                        {formatTime(clip.startTime)} - {formatTime(clip.endTime)}
                      </span>
                      <span>{Math.round(clip.duration)}s</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span
                        className={`px-2 py-1 text-xs rounded-md ${
                          clip.status === 'ready'
                            ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                            : clip.status === 'failed'
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : 'bg-cyan-400/20 text-cyan-400 border border-cyan-400/30'
                        }`}
                      >
                        {clip.status}
                      </span>

                      <div className="flex items-center space-x-2">
                        {clip.status === 'ready' && (
                          <a
                            href={`/api/download/${clip.id}`}
                            className="p-2 text-cyan-400 hover:bg-cyan-400/10 rounded-lg transition-all"
                            title="Download"
                          >
                            <svg
                              className="w-5 h-5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                              />
                            </svg>
                          </a>
                        )}
                        <button
                          onClick={() => deleteClip(clip.id)}
                          className="p-2 text-gray-500 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all"
                          title="Delete"
                        >
                          <svg
                            className="w-5 h-5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

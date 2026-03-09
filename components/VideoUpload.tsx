'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { useDropzone } from 'react-dropzone'
import { VideoFile, VideoAnalysis, HighlightSegment, GeneratedClip } from '@/types'

type ProcessingStage = 'idle' | 'uploading' | 'processing' | 'results' | 'generating' | 'complete'

export default function VideoUpload() {
  const [uploadedVideo, setUploadedVideo] = useState<VideoFile | null>(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [stage, setStage] = useState<ProcessingStage>('idle')
  const [uploadMethod, setUploadMethod] = useState<'file' | 'url'>('file')
  const [progress, setProgress] = useState(0)
  const [statusMessage, setStatusMessage] = useState('')
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null)
  const [selectedSegments, setSelectedSegments] = useState<Set<string>>(new Set())
  const [clips, setClips] = useState<GeneratedClip[]>([])
  const [error, setError] = useState<string | null>(null)
  const [platform, setPlatform] = useState<string>('general')
  const pollingRef = useRef<NodeJS.Timeout | null>(null)

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
    }
  }, [])

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0]
    if (file) {
      const videoFile: VideoFile = {
        id: Date.now().toString(),
        name: file.name,
        size: file.size,
        type: file.type,
        file,
        url: URL.createObjectURL(file),
      }
      setUploadedVideo(videoFile)
      setError(null)
    }
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'video/*': ['.mp4', '.mov', '.avi', '.mkv', '.webm'] },
    multiple: false,
    maxSize: 500 * 1024 * 1024,
  })

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (videoUrl.trim()) {
      const videoFile: VideoFile = {
        id: Date.now().toString(),
        name: 'Video from URL',
        size: 0,
        type: 'video/url',
        url: videoUrl.trim(),
      }
      setUploadedVideo(videoFile)
      setError(null)
    }
  }

  const handleProcess = async () => {
    if (!uploadedVideo) return
    setError(null)

    try {
      // Step 1: Upload the file
      if (uploadedVideo.file) {
        setStage('uploading')
        setProgress(0)
        setStatusMessage('Uploading video...')

        const formData = new FormData()
        formData.append('video', uploadedVideo.file)

        const uploadRes = await fetch('/api/upload', { method: 'POST', body: formData })
        const uploadData = await uploadRes.json()

        if (!uploadRes.ok) {
          throw new Error(uploadData.error || 'Upload failed')
        }

        // Update video with server data
        setUploadedVideo((prev) => prev ? { ...prev, ...uploadData.video } : null)
        uploadedVideo.id = uploadData.video.id
        uploadedVideo.url = uploadData.video.url
      }

      // Step 2: Start processing
      setStage('processing')
      setProgress(10)
      setStatusMessage('Starting AI analysis...')

      const processRes = await fetch('/api/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: uploadedVideo.id,
          videoFile: {
            id: uploadedVideo.id,
            name: uploadedVideo.name,
            size: uploadedVideo.size,
            type: uploadedVideo.type,
            url: uploadedVideo.url,
            duration: uploadedVideo.duration,
          },
        }),
      })

      const processData = await processRes.json()
      if (!processRes.ok) {
        throw new Error(processData.error || 'Processing failed to start')
      }

      // Step 3: Poll for progress
      const jobId = processData.jobId
      await pollJobProgress(jobId)
    } catch (err) {
      console.error('Processing error:', err)
      setError(err instanceof Error ? err.message : 'An error occurred')
      setStage('idle')
    }
  }

  const pollJobProgress = (jobId: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      pollingRef.current = setInterval(async () => {
        try {
          const res = await fetch(`/api/process?jobId=${jobId}`)
          const data = await res.json()

          setProgress(data.progress || 0)
          setStatusMessage(data.message || 'Processing...')

          if (data.status === 'completed') {
            if (pollingRef.current) clearInterval(pollingRef.current)

            // Fetch full results
            const resultRes = await fetch('/api/process', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ jobId }),
            })
            const resultData = await resultRes.json()

            if (resultData.analysis) {
              setAnalysis(resultData.analysis)
              // Auto-select all highlights
              const highlights = resultData.analysis.highlights || []
              setSelectedSegments(new Set(highlights.map((h: HighlightSegment) => h.id)))
            }

            setStage('results')
            resolve()
          } else if (data.status === 'failed') {
            if (pollingRef.current) clearInterval(pollingRef.current)
            reject(new Error(data.message || 'Processing failed'))
          }
        } catch (err) {
          if (pollingRef.current) clearInterval(pollingRef.current)
          reject(err)
        }
      }, 1500)
    })
  }

  const toggleSegment = (id: string) => {
    setSelectedSegments((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleGenerateClips = async () => {
    if (!uploadedVideo || !analysis || selectedSegments.size === 0) return
    setError(null)

    try {
      setStage('generating')
      setStatusMessage('Generating clips...')
      setProgress(0)

      const segments = analysis.highlights.filter((h) => selectedSegments.has(h.id))

      const res = await fetch('/api/clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoFile: {
            id: uploadedVideo.id,
            name: uploadedVideo.name,
            size: uploadedVideo.size,
            type: uploadedVideo.type,
            url: uploadedVideo.url,
          },
          segments,
          clipSettings: {
            platform,
            addTransitions: true,
            enhanceAudio: false,
            addSubtitles: false,
          },
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Clip generation failed')

      setClips(data.clips)

      // Poll clip status
      await pollClipStatus(data.clips.map((c: GeneratedClip) => c.id))

      setStage('complete')
    } catch (err) {
      console.error('Clip generation error:', err)
      setError(err instanceof Error ? err.message : 'Clip generation failed')
      setStage('results')
    }
  }

  const pollClipStatus = (clipIds: string[]): Promise<void> => {
    return new Promise((resolve) => {
      let completed = 0
      const checkInterval = setInterval(async () => {
        let allDone = true
        const updatedClips: GeneratedClip[] = []

        for (const id of clipIds) {
          try {
            const res = await fetch(`/api/clips?clipId=${id}`)
            const data = await res.json()
            updatedClips.push(data.clip)
            if (data.clip.status === 'generating') allDone = false
            else completed++
          } catch {
            allDone = false
          }
        }

        setClips(updatedClips)
        setProgress(Math.round((completed / clipIds.length) * 100))

        if (allDone) {
          clearInterval(checkInterval)
          resolve()
        }
      }, 2000)
    })
  }

  const resetUpload = () => {
    setUploadedVideo(null)
    setVideoUrl('')
    setStage('idle')
    setProgress(0)
    setStatusMessage('')
    setAnalysis(null)
    setSelectedSegments(new Set())
    setClips([])
    setError(null)
    if (pollingRef.current) clearInterval(pollingRef.current)
  }

  const formatTime = (seconds: number): string => {
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="tech-card p-8 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/5 via-transparent to-cyan-600/5"></div>
        <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-400/10 rounded-full blur-2xl"></div>

        <div className="relative z-10">
          {error && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 flex items-center justify-between">
              <span>{error}</span>
              <button onClick={() => setError(null)} className="ml-4 text-red-400 hover:text-red-300">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

          {/* Upload Stage */}
          {stage === 'idle' && !uploadedVideo && (
            <div>
              <div className="flex space-x-4 mb-8">
                <button
                  onClick={() => setUploadMethod('file')}
                  className={`px-6 py-3 rounded-xl font-medium transition-all duration-200 ${
                    uploadMethod === 'file'
                      ? 'bg-gradient-to-r from-cyan-400 to-cyan-600 text-white shadow-lg shadow-cyan-400/25'
                      : 'bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 hover:border-cyan-400/40'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    <span>Upload File</span>
                  </div>
                </button>
                <button
                  onClick={() => setUploadMethod('url')}
                  className={`px-6 py-3 rounded-xl font-medium transition-all duration-200 ${
                    uploadMethod === 'url'
                      ? 'bg-gradient-to-r from-cyan-400 to-cyan-600 text-white shadow-lg shadow-cyan-400/25'
                      : 'bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 hover:border-cyan-400/40'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                    <span>From URL</span>
                  </div>
                </button>
              </div>

              {uploadMethod === 'file' ? (
                <div
                  {...getRootProps()}
                  className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all duration-300 relative overflow-hidden ${
                    isDragActive
                      ? 'border-cyan-400 bg-cyan-400/10 shadow-lg shadow-cyan-400/25'
                      : 'border-cyan-400/30 hover:border-cyan-400/60 hover:bg-cyan-400/5'
                  }`}
                >
                  <input {...getInputProps()} />
                  <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/5 via-transparent to-cyan-600/5"></div>
                  <div className="relative z-10">
                    <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-2xl flex items-center justify-center animate-glow">
                      <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                    </div>
                    <p className="text-2xl font-semibold text-white mb-3">
                      {isDragActive ? 'Drop your video here' : 'Drag & drop your video file'}
                    </p>
                    <p className="text-gray-400 mb-6">or click to browse files</p>
                    <div className="flex items-center justify-center space-x-6 text-sm text-gray-500">
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-cyan-400 rounded-full"></div>
                        <span>MP4, MOV, AVI, MKV, WebM</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-cyan-400 rounded-full"></div>
                        <span>Max 500MB</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleUrlSubmit} className="space-y-6">
                  <div>
                    <label htmlFor="videoUrl" className="block text-sm font-medium text-gray-300 mb-3">
                      Video URL (YouTube, Vimeo, or direct link)
                    </label>
                    <input
                      type="url"
                      id="videoUrl"
                      value={videoUrl}
                      onChange={(e) => setVideoUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full px-4 py-4 bg-tech-darker/50 border border-cyan-400/20 rounded-xl text-white placeholder-gray-500 focus:ring-2 focus:ring-cyan-400 focus:border-transparent transition-all duration-200"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200 disabled:opacity-50"
                    disabled={!videoUrl.trim()}
                  >
                    Load Video
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Video Preview & Start Processing */}
          {stage === 'idle' && uploadedVideo && (
            <div className="space-y-8">
              <div className="flex items-start space-x-6">
                {uploadedVideo.url && uploadedVideo.type !== 'video/url' && (
                  <div className="flex-shrink-0">
                    <video
                      src={uploadedVideo.url}
                      className="w-48 h-36 object-cover rounded-xl border border-cyan-400/20"
                      controls
                      muted
                    />
                  </div>
                )}
                <div className="flex-1">
                  <h3 className="text-xl font-semibold text-white mb-2">{uploadedVideo.name}</h3>
                  <p className="text-gray-400 mb-3">
                    {uploadedVideo.size > 0 && `${(uploadedVideo.size / (1024 * 1024)).toFixed(1)} MB`}
                    {uploadedVideo.duration && ` | ${formatTime(uploadedVideo.duration)}`}
                  </p>
                  {uploadedVideo.type === 'video/url' && (
                    <p className="text-sm text-gray-500 bg-tech-darker/50 px-3 py-2 rounded-lg truncate">{uploadedVideo.url}</p>
                  )}
                </div>
                <button
                  onClick={resetUpload}
                  className="text-gray-400 hover:text-cyan-400 transition-colors p-2 hover:bg-cyan-400/10 rounded-lg"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="bg-tech-darker/50 rounded-xl p-6 border border-cyan-400/20">
                <h4 className="font-semibold text-white mb-4 flex items-center space-x-2">
                  <div className="w-2 h-2 bg-cyan-400 rounded-full animate-ping-slow"></div>
                  <span>What happens next?</span>
                </h4>
                <ul className="text-gray-300 space-y-3">
                  <li className="flex items-start space-x-3">
                    <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full mt-2 flex-shrink-0"></div>
                    <span>AI analyzes your video for emotional peaks and engagement</span>
                  </li>
                  <li className="flex items-start space-x-3">
                    <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full mt-2 flex-shrink-0"></div>
                    <span>Identifies the most compelling moments for short-form content</span>
                  </li>
                  <li className="flex items-start space-x-3">
                    <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full mt-2 flex-shrink-0"></div>
                    <span>Generates optimized clips with smart timing and transitions</span>
                  </li>
                </ul>
              </div>

              <div className="flex space-x-4">
                <button onClick={handleProcess} className="flex-1 relative group">
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-cyan-600 rounded-xl blur-sm group-hover:blur-md transition-all duration-200"></div>
                  <div className="relative bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200">
                    <div className="flex items-center justify-center space-x-2">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <span>Generate Short Content</span>
                    </div>
                  </div>
                </button>
                <button
                  onClick={resetUpload}
                  className="px-6 py-4 bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 hover:border-cyan-400/40 rounded-xl transition-all duration-200"
                >
                  Change Video
                </button>
              </div>
            </div>
          )}

          {/* Processing Stage */}
          {(stage === 'uploading' || stage === 'processing') && (
            <div className="space-y-8 py-8">
              <div className="text-center">
                <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-full flex items-center justify-center animate-spin-slow">
                  <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-white mb-2">
                  {stage === 'uploading' ? 'Uploading Video' : 'Analyzing Video'}
                </h3>
                <p className="text-gray-400 mb-8">{statusMessage}</p>
              </div>

              <div className="relative">
                <div className="w-full bg-tech-darker/50 rounded-full h-4 border border-cyan-400/20">
                  <div
                    className="bg-gradient-to-r from-cyan-400 to-cyan-600 h-full rounded-full transition-all duration-500 relative overflow-hidden"
                    style={{ width: `${progress}%` }}
                  >
                    <div className="absolute inset-0 bg-white/20 animate-pulse"></div>
                  </div>
                </div>
                <div className="flex justify-between mt-2 text-sm text-gray-500">
                  <span>{progress}%</span>
                  <span>{statusMessage}</span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-4 text-center">
                {['Metadata', 'Transcript', 'Emotions', 'Highlights'].map((step, i) => {
                  const stepProgress = [10, 25, 50, 75]
                  const isActive = progress >= stepProgress[i]
                  const isComplete = progress > stepProgress[i] + 20
                  return (
                    <div key={step} className={`p-3 rounded-xl border transition-all duration-300 ${
                      isComplete ? 'border-cyan-400/40 bg-cyan-400/10' :
                      isActive ? 'border-cyan-400/30 bg-cyan-400/5 animate-pulse' :
                      'border-cyan-400/10 bg-tech-darker/30'
                    }`}>
                      <div className={`text-sm font-medium ${isActive ? 'text-cyan-400' : 'text-gray-500'}`}>
                        {isComplete ? '✓' : isActive ? '...' : ''} {step}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Results Stage - Show highlights and let user select */}
          {stage === 'results' && analysis && (
            <div className="space-y-8">
              <div className="text-center mb-6">
                <h3 className="text-2xl font-bold text-white mb-2">Analysis Complete</h3>
                <p className="text-gray-400">
                  Found {analysis.highlights.length} highlight moments. Select which ones to generate as clips.
                </p>
              </div>

              {/* Transcript preview */}
              {analysis.transcript && (
                <div className="bg-tech-darker/50 rounded-xl p-4 border border-cyan-400/10">
                  <h4 className="text-sm font-medium text-cyan-400 mb-2">Transcript Preview</h4>
                  <p className="text-gray-400 text-sm line-clamp-3">{analysis.transcript}</p>
                </div>
              )}

              {/* Highlights */}
              <div className="space-y-3">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="text-lg font-semibold text-white">Highlight Segments</h4>
                  <button
                    onClick={() => {
                      if (selectedSegments.size === analysis.highlights.length) {
                        setSelectedSegments(new Set())
                      } else {
                        setSelectedSegments(new Set(analysis.highlights.map(h => h.id)))
                      }
                    }}
                    className="text-sm text-cyan-400 hover:text-cyan-300"
                  >
                    {selectedSegments.size === analysis.highlights.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>

                {analysis.highlights.map((highlight, index) => (
                  <div
                    key={highlight.id}
                    onClick={() => toggleSegment(highlight.id)}
                    className={`p-4 rounded-xl border cursor-pointer transition-all duration-200 ${
                      selectedSegments.has(highlight.id)
                        ? 'border-cyan-400/50 bg-cyan-400/10 shadow-lg shadow-cyan-400/10'
                        : 'border-cyan-400/10 bg-tech-darker/30 hover:border-cyan-400/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-4">
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold ${
                          selectedSegments.has(highlight.id)
                            ? 'bg-cyan-400 text-white'
                            : 'bg-tech-darker text-gray-500 border border-cyan-400/20'
                        }`}>
                          {selectedSegments.has(highlight.id) ? '✓' : index + 1}
                        </div>
                        <div>
                          <p className="text-white font-medium">{highlight.description}</p>
                          <p className="text-gray-400 text-sm">
                            {formatTime(highlight.startTime)} - {formatTime(highlight.endTime)} ({Math.round(highlight.endTime - highlight.startTime)}s)
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center space-x-3">
                        <div className="flex space-x-1">
                          {highlight.emotionPeaks.map((emotion) => (
                            <span key={emotion} className="px-2 py-1 text-xs bg-cyan-400/10 text-cyan-400 rounded-md border border-cyan-400/20">
                              {emotion}
                            </span>
                          ))}
                        </div>
                        <div className="text-right">
                          <div className="text-cyan-400 font-bold">{(highlight.score * 100).toFixed(0)}%</div>
                          <div className="text-gray-500 text-xs">score</div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Platform selection */}
              <div className="bg-tech-darker/50 rounded-xl p-4 border border-cyan-400/10">
                <h4 className="text-sm font-medium text-cyan-400 mb-3">Export Format</h4>
                <div className="flex flex-wrap gap-3">
                  {[
                    { id: 'general', label: 'General (16:9)', icon: '🎬' },
                    { id: 'tiktok', label: 'TikTok (9:16)', icon: '📱' },
                    { id: 'instagram', label: 'Reels (9:16)', icon: '📸' },
                    { id: 'youtube', label: 'Shorts (16:9)', icon: '▶️' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setPlatform(p.id)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        platform === p.id
                          ? 'bg-cyan-400/20 text-cyan-400 border border-cyan-400/40'
                          : 'bg-tech-darker text-gray-400 border border-cyan-400/10 hover:border-cyan-400/30'
                      }`}
                    >
                      {p.icon} {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Generate clips button */}
              <div className="flex space-x-4">
                <button
                  onClick={handleGenerateClips}
                  disabled={selectedSegments.size === 0}
                  className="flex-1 relative group"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-cyan-600 rounded-xl blur-sm group-hover:blur-md transition-all duration-200"></div>
                  <div className="relative bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200 disabled:opacity-50">
                    Generate {selectedSegments.size} Clip{selectedSegments.size !== 1 ? 's' : ''}
                  </div>
                </button>
                <button
                  onClick={resetUpload}
                  className="px-6 py-4 bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 hover:border-cyan-400/40 rounded-xl transition-all duration-200"
                >
                  Start Over
                </button>
              </div>
            </div>
          )}

          {/* Generating Clips Stage */}
          {stage === 'generating' && (
            <div className="space-y-8 py-8">
              <div className="text-center">
                <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-full flex items-center justify-center animate-spin-slow">
                  <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-white mb-2">Generating Clips</h3>
                <p className="text-gray-400">{statusMessage}</p>
              </div>

              <div className="w-full bg-tech-darker/50 rounded-full h-4 border border-cyan-400/20">
                <div
                  className="bg-gradient-to-r from-cyan-400 to-cyan-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div className="space-y-3">
                {clips.map((clip) => (
                  <div key={clip.id} className="flex items-center justify-between p-3 rounded-lg bg-tech-darker/30 border border-cyan-400/10">
                    <span className="text-gray-300 text-sm">{clip.title}</span>
                    <span className={`text-xs px-2 py-1 rounded-md ${
                      clip.status === 'ready' ? 'bg-green-500/20 text-green-400' :
                      clip.status === 'failed' ? 'bg-red-500/20 text-red-400' :
                      'bg-cyan-400/20 text-cyan-400 animate-pulse'
                    }`}>
                      {clip.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Complete Stage - Show clips and download */}
          {stage === 'complete' && (
            <div className="space-y-8">
              <div className="text-center mb-6">
                <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-green-400 to-cyan-600 rounded-full flex items-center justify-center">
                  <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold text-white mb-2">Clips Ready!</h3>
                <p className="text-gray-400">
                  {clips.filter(c => c.status === 'ready').length} of {clips.length} clips generated successfully
                </p>
              </div>

              <div className="space-y-4">
                {clips.map((clip) => (
                  <div key={clip.id} className="p-5 rounded-xl border border-cyan-400/20 bg-tech-darker/30">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-white font-medium">{clip.title}</h4>
                        <p className="text-gray-400 text-sm">
                          {formatTime(clip.startTime)} - {formatTime(clip.endTime)} ({Math.round(clip.duration)}s)
                        </p>
                      </div>
                      <div className="flex items-center space-x-3">
                        {clip.status === 'ready' && clip.outputUrl && (
                          <>
                            <a
                              href={clip.outputUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-4 py-2 bg-tech-darker text-cyan-400 border border-cyan-400/30 rounded-lg text-sm hover:bg-cyan-400/10 transition-all"
                            >
                              Preview
                            </a>
                            <a
                              href={`/api/download/${clip.id}`}
                              className="px-4 py-2 bg-gradient-to-r from-cyan-400 to-cyan-600 text-white rounded-lg text-sm hover:shadow-lg hover:shadow-cyan-400/25 transition-all"
                            >
                              Download
                            </a>
                          </>
                        )}
                        {clip.status === 'failed' && (
                          <span className="px-3 py-1 bg-red-500/10 text-red-400 rounded-lg text-sm">
                            Failed - FFmpeg required
                          </span>
                        )}
                        {clip.status === 'generating' && (
                          <span className="px-3 py-1 bg-cyan-400/10 text-cyan-400 rounded-lg text-sm animate-pulse">
                            Generating...
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex space-x-4">
                <button
                  onClick={resetUpload}
                  className="flex-1 relative group"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-cyan-600 rounded-xl blur-sm group-hover:blur-md transition-all duration-200"></div>
                  <div className="relative bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200">
                    Process Another Video
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

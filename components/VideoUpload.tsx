'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { useDropzone } from 'react-dropzone'
import { VideoFile, ProcessingJob, VideoAnalysis, HighlightSegment, ClipSettings, GeneratedClip } from '@/types'

type Stage = 'upload' | 'preview' | 'processing' | 'results' | 'clips'

export default function VideoUpload() {
  const [stage, setStage] = useState<Stage>('upload')
  const [uploadedVideo, setUploadedVideo] = useState<VideoFile | null>(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [uploadMethod, setUploadMethod] = useState<'file' | 'url'>('file')
  const [jobId, setJobId] = useState<string | null>(null)
  const [job, setJob] = useState<ProcessingJob | null>(null)
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null)
  const [selectedHighlights, setSelectedHighlights] = useState<Set<string>>(new Set())
  const [clipSettings, setClipSettings] = useState<ClipSettings>({
    aspectRatio: '9:16',
    addSubtitles: true,
    subtitleStyle: 'bold',
    addTransitions: true,
    normalizeAudio: true,
    maxDuration: 60,
  })
  const [clips, setClips] = useState<GeneratedClip[]>([])
  const [error, setError] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const fileRef = useRef<File | null>(null)

  // Poll for job status during processing
  useEffect(() => {
    if (!jobId || stage !== 'processing') return
    const poll = async () => {
      try {
        const res = await fetch(`/api/process?jobId=${jobId}`)
        const data = await res.json()
        setJob(data.job)
        if (data.job.status === 'completed') {
          setAnalysis(data.job.result)
          const ids = new Set<string>((data.job.result.highlights as HighlightSegment[]).map(h => h.id))
          setSelectedHighlights(ids)
          setStage('results')
        } else if (data.job.status === 'failed') {
          setError(data.job.message || 'Processing failed')
          setStage('preview')
        }
      } catch { /* non-fatal */ }
    }
    pollRef.current = setInterval(poll, 2000)
    poll()
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [jobId, stage])

  // Poll for clip generation status
  useEffect(() => {
    if (stage !== 'clips' || !uploadedVideo) return
    const poll = async () => {
      try {
        const res = await fetch(`/api/clips?videoId=${uploadedVideo.id}`)
        const data = await res.json()
        setClips(data.clips || [])
        const allDone = data.clips?.every((c: GeneratedClip) => c.status !== 'generating')
        if (allDone && pollRef.current) clearInterval(pollRef.current)
      } catch { /* non-fatal */ }
    }
    pollRef.current = setInterval(poll, 2000)
    poll()
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [stage, uploadedVideo])

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0]
    if (file) {
      fileRef.current = file
      const videoFile: VideoFile = {
        id: Date.now().toString(),
        name: file.name,
        size: file.size,
        type: file.type,
        file,
        url: URL.createObjectURL(file),
      }
      setUploadedVideo(videoFile)
      setStage('preview')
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
      setStage('preview')
    }
  }

  const handleProcess = async () => {
    if (!uploadedVideo) return
    setError(null)
    setStage('processing')
    try {
      let serverVideo = uploadedVideo
      if (fileRef.current) {
        const formData = new FormData()
        formData.append('video', fileRef.current)
        const uploadRes = await fetch('/api/upload', { method: 'POST', body: formData })
        if (!uploadRes.ok) { const e = await uploadRes.json(); throw new Error(e.error || 'Upload failed') }
        const uploadData = await uploadRes.json()
        serverVideo = uploadData.video
        setUploadedVideo(serverVideo)
      }
      const processRes = await fetch('/api/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: serverVideo.id, videoFile: serverVideo }),
      })
      if (!processRes.ok) { const e = await processRes.json(); throw new Error(e.error || 'Failed to start processing') }
      const processData = await processRes.json()
      setJobId(processData.jobId)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Processing failed')
      setStage('preview')
    }
  }

  const handleGenerateClips = async () => {
    if (!uploadedVideo || !analysis) return
    const selected = analysis.highlights.filter(h => selectedHighlights.has(h.id))
    if (selected.length === 0) return
    try {
      const res = await fetch('/api/clips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoFile: uploadedVideo,
          segments: selected,
          clipSettings,
          transcriptSegments: analysis.transcriptSegments,
        }),
      })
      if (!res.ok) throw new Error('Clip generation failed')
      const data = await res.json()
      setClips(data.clips)
      setStage('clips')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Clip generation failed')
    }
  }

  const toggleHighlight = (id: string) => {
    setSelectedHighlights(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const resetAll = () => {
    setStage('upload')
    setUploadedVideo(null)
    setVideoUrl('')
    setJobId(null)
    setJob(null)
    setAnalysis(null)
    setClips([])
    setError(null)
    setSelectedHighlights(new Set())
    fileRef.current = null
    if (pollRef.current) clearInterval(pollRef.current)
  }

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = Math.floor(s % 60)
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  return (
    <div className="max-w-5xl mx-auto">
      <div className="tech-card p-8 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/5 via-transparent to-cyan-600/5"></div>
        <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-400/10 rounded-full blur-2xl"></div>
        <div className="relative z-10">

          {error && (
            <div className="mb-6 p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 flex items-center justify-between">
              <span>{error}</span>
              <button onClick={() => setError(null)} className="ml-4 text-red-400 hover:text-red-300">✕</button>
            </div>
          )}

          {/* Upload Stage */}
          {stage === 'upload' && (
            <div>
              <div className="flex space-x-4 mb-8">
                {(['file', 'url'] as const).map(m => (
                  <button key={m} onClick={() => setUploadMethod(m)}
                    className={`px-6 py-3 rounded-xl font-medium transition-all duration-200 ${uploadMethod === m ? 'bg-gradient-to-r from-cyan-400 to-cyan-600 text-white shadow-lg shadow-cyan-400/25' : 'bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 hover:border-cyan-400/40'}`}>
                    {m === 'file' ? 'Upload File' : 'From URL'}
                  </button>
                ))}
              </div>
              {uploadMethod === 'file' ? (
                <div {...getRootProps()} className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all duration-300 relative overflow-hidden ${isDragActive ? 'border-cyan-400 bg-cyan-400/10 shadow-lg shadow-cyan-400/25' : 'border-cyan-400/30 hover:border-cyan-400/60 hover:bg-cyan-400/5'}`}>
                  <input {...getInputProps()} />
                  <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/5 via-transparent to-cyan-600/5"></div>
                  <div className="relative z-10">
                    <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-2xl flex items-center justify-center animate-glow">
                      <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                    </div>
                    <p className="text-2xl font-semibold text-white mb-3">{isDragActive ? 'Drop your video here' : 'Drag & drop your video file'}</p>
                    <p className="text-gray-400 mb-6">or click to browse files</p>
                    <div className="flex items-center justify-center space-x-6 text-sm text-gray-500">
                      <span className="flex items-center space-x-2"><span className="w-2 h-2 bg-cyan-400 rounded-full inline-block"></span><span>MP4, MOV, AVI, MKV, WebM</span></span>
                      <span className="flex items-center space-x-2"><span className="w-2 h-2 bg-cyan-400 rounded-full inline-block"></span><span>Max 500MB</span></span>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleUrlSubmit} className="space-y-6">
                  <div>
                    <label htmlFor="videoUrl" className="block text-sm font-medium text-gray-300 mb-3">Video URL (YouTube, Vimeo, or direct link)</label>
                    <input type="url" id="videoUrl" value={videoUrl} onChange={e => setVideoUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=..."
                      className="w-full px-4 py-4 bg-tech-darker/50 border border-cyan-400/20 rounded-xl text-white placeholder-gray-500 focus:ring-2 focus:ring-cyan-400 focus:border-transparent transition-all duration-200" required />
                  </div>
                  <button type="submit" disabled={!videoUrl.trim()}
                    className="w-full bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200 disabled:opacity-50">
                    Load Video
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Preview Stage */}
          {stage === 'preview' && uploadedVideo && (
            <div className="space-y-8">
              <div className="flex items-start space-x-6">
                {uploadedVideo.url && uploadedVideo.type !== 'video/url' && (
                  <video src={uploadedVideo.url} className="w-48 h-36 object-cover rounded-xl border border-cyan-400/20 flex-shrink-0" controls />
                )}
                <div className="flex-1">
                  <h3 className="text-xl font-semibold text-white mb-2">{uploadedVideo.name}</h3>
                  {uploadedVideo.size > 0 && <p className="text-gray-400">{(uploadedVideo.size / (1024 * 1024)).toFixed(1)} MB</p>}
                </div>
                <button onClick={resetAll} className="text-gray-400 hover:text-cyan-400 p-2 hover:bg-cyan-400/10 rounded-lg">✕</button>
              </div>
              <div className="bg-tech-darker/50 rounded-xl p-6 border border-cyan-400/20">
                <h4 className="font-semibold text-white mb-4 flex items-center space-x-2">
                  <div className="w-2 h-2 bg-cyan-400 rounded-full animate-ping-slow"></div>
                  <span>AI Processing Pipeline</span>
                </h4>
                <ul className="text-gray-300 space-y-2 text-sm">
                  {['Extract audio → transcribe with OpenAI Whisper', 'GPT-4o analyzes transcript for viral moments', 'Score each segment (hook strength, pacing, emotion arc)', 'FFmpeg generates clips with reframe + subtitles + transitions'].map(s => (
                    <li key={s} className="flex items-start space-x-2">
                      <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full mt-1.5 flex-shrink-0 inline-block"></span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex space-x-4">
                <button onClick={handleProcess} className="flex-1 relative group">
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-cyan-600 rounded-xl blur-sm group-hover:blur-md transition-all"></div>
                  <div className="relative bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all flex items-center justify-center space-x-2">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                    <span>Analyze with AI</span>
                  </div>
                </button>
                <button onClick={resetAll} className="px-6 py-4 bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 hover:border-cyan-400/40 rounded-xl transition-all">New Video</button>
              </div>
            </div>
          )}

          {/* Processing Stage */}
          {stage === 'processing' && (
            <div className="text-center space-y-8 py-8">
              <div className="w-24 h-24 mx-auto bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-2xl flex items-center justify-center animate-glow">
                <svg className="animate-spin h-10 w-10 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              </div>
              <div>
                <h3 className="text-2xl font-bold text-white mb-2">AI is analyzing your video</h3>
                <p className="text-gray-400">{job?.message || 'Starting...'}</p>
              </div>
              <div className="max-w-md mx-auto">
                <div className="flex justify-between text-sm text-gray-400 mb-2"><span>Progress</span><span>{job?.progress || 0}%</span></div>
                <div className="w-full bg-tech-darker/80 rounded-full h-3 border border-cyan-400/20">
                  <div className="bg-gradient-to-r from-cyan-400 to-cyan-600 h-full rounded-full transition-all duration-500" style={{ width: `${job?.progress || 0}%` }}></div>
                </div>
              </div>
              <div className="max-w-md mx-auto text-left space-y-3">
                {['Extracting metadata', 'Extracting audio', 'Transcribing with Whisper', 'AI analyzing for viral moments', 'Generating thumbnails'].map((step, i) => {
                  const p = job?.progress || 0
                  const thresholds = [5, 15, 30, 60, 85]
                  const done = p > thresholds[i]
                  const current = p >= (thresholds[i - 1] || 0) && p <= thresholds[i]
                  return (
                    <div key={i} className="flex items-center space-x-3">
                      {done ? (
                        <div className="w-5 h-5 bg-cyan-400 rounded-full flex items-center justify-center flex-shrink-0">
                          <svg className="w-3 h-3 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                        </div>
                      ) : current ? (
                        <div className="w-5 h-5 border-2 border-cyan-400 rounded-full animate-pulse flex-shrink-0"></div>
                      ) : (
                        <div className="w-5 h-5 border border-gray-600 rounded-full flex-shrink-0"></div>
                      )}
                      <span className={done ? 'text-cyan-400' : current ? 'text-white' : 'text-gray-500'}>{step}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Results Stage */}
          {stage === 'results' && analysis && (
            <div className="space-y-8">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-2xl font-bold text-white">AI Found {analysis.highlights.length} Viral Moments</h3>
                  <p className="text-gray-400 mt-1">Select clips to generate</p>
                </div>
                <button onClick={resetAll} className="text-gray-400 hover:text-cyan-400 p-2 hover:bg-cyan-400/10 rounded-lg">✕</button>
              </div>
              <div className="grid grid-cols-4 gap-4">
                {[
                  { label: 'Duration', value: formatTime(analysis.metadata.duration) },
                  { label: 'Resolution', value: `${analysis.metadata.width}×${analysis.metadata.height}` },
                  { label: 'FPS', value: Math.round(analysis.metadata.fps).toString() },
                  { label: 'Highlights', value: analysis.highlights.length.toString() },
                ].map(s => (
                  <div key={s.label} className="bg-tech-darker/50 rounded-xl p-4 border border-cyan-400/10 text-center">
                    <div className="text-xl font-bold text-cyan-400">{s.value}</div>
                    <div className="text-xs text-gray-500 mt-1">{s.label}</div>
                  </div>
                ))}
              </div>
              <div className="space-y-4">
                {[...analysis.highlights].sort((a, b) => (b.viralityScore || 0) - (a.viralityScore || 0)).map(h => (
                  <div key={h.id} onClick={() => toggleHighlight(h.id)}
                    className={`p-5 rounded-xl border cursor-pointer transition-all duration-200 ${selectedHighlights.has(h.id) ? 'border-cyan-400/60 bg-cyan-400/10 shadow-lg shadow-cyan-400/10' : 'border-cyan-400/20 bg-tech-darker/30 hover:border-cyan-400/40'}`}>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center space-x-3 mb-2">
                          <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${selectedHighlights.has(h.id) ? 'bg-cyan-400 border-cyan-400' : 'border-gray-500'}`}>
                            {selectedHighlights.has(h.id) && <svg className="w-3 h-3 text-black" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                          </div>
                          <span className="text-white font-medium">{h.description}</span>
                        </div>
                        {h.hookLine && <p className="text-gray-400 text-sm ml-8 mb-2">Hook: &ldquo;{h.hookLine}&rdquo;</p>}
                        <div className="flex items-center space-x-4 ml-8 text-xs text-gray-500">
                          <span>{formatTime(h.startTime)} – {formatTime(h.endTime)}</span>
                          <span>{Math.round(h.endTime - h.startTime)}s</span>
                          {h.emotionPeaks.map((e, i) => <span key={i} className="px-2 py-0.5 bg-cyan-400/10 text-cyan-400 rounded-full">{e}</span>)}
                        </div>
                      </div>
                      <div className="text-center ml-4 flex-shrink-0">
                        <div className={`text-2xl font-bold ${(h.viralityScore || 0) >= 0.7 ? 'text-green-400' : (h.viralityScore || 0) >= 0.4 ? 'text-yellow-400' : 'text-red-400'}`}>
                          {Math.round((h.viralityScore || 0) * 100)}
                        </div>
                        <div className="text-xs text-gray-500">Virality</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="bg-tech-darker/50 rounded-xl p-6 border border-cyan-400/20">
                <h4 className="font-semibold text-white mb-4">Clip Settings</h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-4">
                  <div>
                    <label className="text-sm text-gray-400 block mb-2">Aspect Ratio</label>
                    <select value={clipSettings.aspectRatio} onChange={e => setClipSettings(s => ({ ...s, aspectRatio: e.target.value as ClipSettings['aspectRatio'] }))}
                      className="w-full px-3 py-2 bg-tech-dark border border-cyan-400/20 rounded-lg text-white text-sm focus:ring-1 focus:ring-cyan-400">
                      <option value="9:16">9:16 (TikTok/Reels)</option>
                      <option value="1:1">1:1 (Square)</option>
                      <option value="16:9">16:9 (YouTube)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400 block mb-2">Subtitle Style</label>
                    <select value={clipSettings.subtitleStyle} onChange={e => setClipSettings(s => ({ ...s, subtitleStyle: e.target.value as ClipSettings['subtitleStyle'] }))}
                      className="w-full px-3 py-2 bg-tech-dark border border-cyan-400/20 rounded-lg text-white text-sm focus:ring-1 focus:ring-cyan-400">
                      <option value="bold">Bold (Impact)</option>
                      <option value="default">Default (Arial)</option>
                      <option value="minimal">Minimal</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400 block mb-2">Max Duration</label>
                    <select value={clipSettings.maxDuration} onChange={e => setClipSettings(s => ({ ...s, maxDuration: parseInt(e.target.value) }))}
                      className="w-full px-3 py-2 bg-tech-dark border border-cyan-400/20 rounded-lg text-white text-sm focus:ring-1 focus:ring-cyan-400">
                      <option value="15">15 seconds</option>
                      <option value="30">30 seconds</option>
                      <option value="60">60 seconds</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-4">
                  {(['addSubtitles', 'addTransitions', 'normalizeAudio'] as const).map(key => (
                    <label key={key} className="flex items-center space-x-2 cursor-pointer">
                      <input type="checkbox" checked={clipSettings[key]} onChange={e => setClipSettings(s => ({ ...s, [key]: e.target.checked }))}
                        className="w-4 h-4 rounded border-cyan-400/30 bg-tech-dark text-cyan-400 focus:ring-cyan-400" />
                      <span className="text-sm text-gray-300">{{ addSubtitles: 'Subtitles', addTransitions: 'Transitions', normalizeAudio: 'Audio Normalization' }[key]}</span>
                    </label>
                  ))}
                </div>
              </div>
              <button onClick={handleGenerateClips} disabled={selectedHighlights.size === 0} className="w-full relative group disabled:opacity-40">
                <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-cyan-600 rounded-xl blur-sm group-hover:blur-md transition-all"></div>
                <div className="relative bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all">
                  Generate {selectedHighlights.size} Clip{selectedHighlights.size !== 1 ? 's' : ''} with FFmpeg
                </div>
              </button>
            </div>
          )}

          {/* Clips Stage */}
          {stage === 'clips' && (
            <div className="space-y-8">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-2xl font-bold text-white">Your Clips</h3>
                  <p className="text-gray-400 mt-1">{clips.filter(c => c.status === 'ready').length} of {clips.length} ready</p>
                </div>
                <button onClick={resetAll} className="px-4 py-2 bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 rounded-lg text-sm">New Video</button>
              </div>
              <div className="grid md:grid-cols-2 gap-6">
                {clips.map(clip => (
                  <div key={clip.id} className="bg-tech-darker/50 rounded-xl border border-cyan-400/20 overflow-hidden">
                    {clip.status === 'ready' && clip.outputUrl ? (
                      <video src={clip.outputUrl} controls className="w-full aspect-video bg-black" />
                    ) : clip.status === 'generating' ? (
                      <div className="w-full aspect-video bg-tech-dark flex items-center justify-center">
                        <div className="text-center">
                          <svg className="animate-spin h-8 w-8 text-cyan-400 mx-auto mb-2" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          <p className="text-gray-400 text-sm">Generating clip...</p>
                        </div>
                      </div>
                    ) : (
                      <div className="w-full aspect-video bg-red-500/10 flex items-center justify-center">
                        <p className="text-red-400 text-sm">Generation failed</p>
                      </div>
                    )}
                    <div className="p-4 space-y-3">
                      <div className="flex items-start justify-between">
                        <h4 className="text-white font-medium text-sm leading-tight flex-1">{clip.title}</h4>
                        {clip.viralityScore !== undefined && (
                          <span className={`text-xs font-bold px-2 py-1 rounded-full ml-2 ${clip.viralityScore >= 0.7 ? 'bg-green-400/20 text-green-400' : clip.viralityScore >= 0.4 ? 'bg-yellow-400/20 text-yellow-400' : 'bg-red-400/20 text-red-400'}`}>
                            {Math.round(clip.viralityScore * 100)}% viral
                          </span>
                        )}
                      </div>
                      <div className="flex items-center space-x-3 text-xs text-gray-500">
                        <span>{formatTime(clip.startTime)} – {formatTime(clip.endTime)}</span>
                        <span>{Math.round(clip.duration)}s</span>
                        <span className="px-2 py-0.5 bg-cyan-400/10 text-cyan-400 rounded-full">{clip.settings.aspectRatio}</span>
                      </div>
                      {clip.suggestedCaption && <p className="text-gray-400 text-xs italic">{clip.suggestedCaption}</p>}
                      {clip.status === 'ready' && clip.outputUrl && (
                        <a href={clip.outputUrl} download className="inline-flex items-center space-x-2 px-4 py-2 bg-gradient-to-r from-cyan-400 to-cyan-600 text-white text-sm font-medium rounded-lg hover:shadow-lg hover:shadow-cyan-400/25 transition-all">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                          <span>Download</span>
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {analysis?.transcript && (
                <details className="bg-tech-darker/50 rounded-xl border border-cyan-400/20 p-6">
                  <summary className="text-white font-semibold cursor-pointer">Full Transcript</summary>
                  <p className="text-gray-300 text-sm mt-4 whitespace-pre-wrap leading-relaxed">{analysis.transcript}</p>
                </details>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
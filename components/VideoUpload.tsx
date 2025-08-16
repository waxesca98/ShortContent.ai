'use client'

import { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import { VideoFile } from '@/types'

export default function VideoUpload() {
  const [uploadedVideo, setUploadedVideo] = useState<VideoFile | null>(null)
  const [videoUrl, setVideoUrl] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [uploadMethod, setUploadMethod] = useState<'file' | 'url'>('file')

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0]
    if (file) {
      const videoFile: VideoFile = {
        id: Date.now().toString(),
        name: file.name,
        size: file.size,
        type: file.type,
        file,
        url: URL.createObjectURL(file)
      }
      setUploadedVideo(videoFile)
    }
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'video/*': ['.mp4', '.mov', '.avi', '.mkv', '.webm']
    },
    multiple: false,
    maxSize: 500 * 1024 * 1024 // 500MB
  })

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (videoUrl.trim()) {
      const videoFile: VideoFile = {
        id: Date.now().toString(),
        name: 'Video from URL',
        size: 0,
        type: 'video/url',
        url: videoUrl.trim()
      }
      setUploadedVideo(videoFile)
    }
  }

  const handleProcess = async () => {
    if (!uploadedVideo) return
    
    setIsProcessing(true)
    // TODO: Implement actual processing logic
    setTimeout(() => {
      setIsProcessing(false)
      // Redirect to processing page or show results
    }, 3000)
  }

  const resetUpload = () => {
    setUploadedVideo(null)
    setVideoUrl('')
    setIsProcessing(false)
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="tech-card p-8 relative overflow-hidden">
        {/* Background glow effect */}
        <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/5 via-transparent to-cyan-600/5"></div>
        <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-400/10 rounded-full blur-2xl"></div>
        
        <div className="relative z-10">
          {!uploadedVideo ? (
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
                  
                  {/* Animated background */}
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
                    className="w-full bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={!videoUrl.trim()}
                  >
                    <div className="flex items-center justify-center space-x-2">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                      <span>Load Video</span>
                    </div>
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-8">
              <div className="flex items-start space-x-6">
                {uploadedVideo.url && uploadedVideo.type !== 'video/url' && (
                  <div className="flex-shrink-0">
                    <video
                      src={uploadedVideo.url}
                      className="w-40 h-32 object-cover rounded-xl border border-cyan-400/20"
                      controls={false}
                    />
                  </div>
                )}
                <div className="flex-1">
                  <h3 className="text-xl font-semibold text-white mb-2">{uploadedVideo.name}</h3>
                  <p className="text-gray-400 mb-3">
                    {uploadedVideo.size > 0 && `${(uploadedVideo.size / (1024 * 1024)).toFixed(1)} MB`}
                  </p>
                  {uploadedVideo.type === 'video/url' && (
                    <p className="text-sm text-gray-500 bg-tech-darker/50 px-3 py-2 rounded-lg">{uploadedVideo.url}</p>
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
                  <li className="flex items-start space-x-3">
                    <div className="w-1.5 h-1.5 bg-cyan-400 rounded-full mt-2 flex-shrink-0"></div>
                    <span>Provides export options for different social platforms</span>
                  </li>
                </ul>
              </div>

              <div className="flex space-x-4">
                <button
                  onClick={handleProcess}
                  disabled={isProcessing}
                  className="flex-1 relative group"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-cyan-600 rounded-xl blur-sm group-hover:blur-md transition-all duration-200"></div>
                  <div className="relative bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-4 px-6 rounded-xl hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200 disabled:opacity-50">
                    {isProcessing ? (
                      <div className="flex items-center justify-center space-x-3">
                        <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        <span>Processing...</span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center space-x-2">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                        <span>Generate Short Content</span>
                      </div>
                    )}
                  </div>
                </button>
                <button
                  onClick={resetUpload}
                  className="px-6 py-4 bg-tech-darker/50 text-gray-300 hover:text-cyan-400 border border-cyan-400/20 hover:border-cyan-400/40 rounded-xl transition-all duration-200 disabled:opacity-50"
                  disabled={isProcessing}
                >
                  Choose Different Video
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
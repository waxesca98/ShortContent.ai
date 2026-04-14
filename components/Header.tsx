'use client'

import { useState } from 'react'

export default function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  return (
    <header className="bg-tech-dark/80 backdrop-blur-md border-b border-cyan-400/20 sticky top-0 z-50">
      <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <a href="/" className="flex items-center space-x-3">
            <div className="relative">
              <div className="w-10 h-10 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-xl flex items-center justify-center animate-glow">
                <span className="text-white font-bold text-sm">SC</span>
              </div>
              <div className="absolute inset-0 bg-cyan-400/20 rounded-xl blur-sm"></div>
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">ShortContent.ai</h1>
              <div className="flex items-center space-x-1">
                <div className="w-1 h-1 bg-cyan-400 rounded-full animate-ping-slow"></div>
                <span className="text-xs text-cyan-400">AI-Powered</span>
              </div>
            </div>
          </a>
          
          <nav className="hidden md:flex space-x-8">
            <a href="#features" className="text-gray-300 hover:text-cyan-400 transition-all duration-200 hover:scale-105 relative group">
              Features
              <div className="absolute bottom-0 left-0 w-0 h-0.5 bg-cyan-400 transition-all duration-200 group-hover:w-full"></div>
            </a>
            <a href="/dashboard" className="text-gray-300 hover:text-cyan-400 transition-all duration-200 hover:scale-105 relative group">
              Dashboard
              <div className="absolute bottom-0 left-0 w-0 h-0.5 bg-cyan-400 transition-all duration-200 group-hover:w-full"></div>
            </a>
            <a href="#about" className="text-gray-300 hover:text-cyan-400 transition-all duration-200 hover:scale-105 relative group">
              About
              <div className="absolute bottom-0 left-0 w-0 h-0.5 bg-cyan-400 transition-all duration-200 group-hover:w-full"></div>
            </a>
          </nav>
          
          <div className="flex items-center space-x-4">
            <button className="text-gray-300 hover:text-cyan-400 transition-all duration-200 hover:scale-105">
              Sign In
            </button>
            <button className="relative group">
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-cyan-600 rounded-lg blur-sm group-hover:blur-md transition-all duration-200"></div>
              <div className="relative bg-gradient-to-r from-cyan-400 to-cyan-600 text-white font-medium py-2 px-6 rounded-lg hover:shadow-lg hover:shadow-cyan-400/25 transition-all duration-200">
                Get Started
              </div>
            </button>
            
            {/* Mobile menu button */}
            <button 
              className="md:hidden text-gray-300 hover:text-cyan-400 transition-colors"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {isMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>
        </div>
        
        {/* Mobile menu */}
        {isMenuOpen && (
          <div className="md:hidden mt-4 pb-4 border-t border-cyan-400/20">
            <nav className="flex flex-col space-y-4 pt-4">
              <a href="#features" className="text-gray-300 hover:text-cyan-400 transition-colors">Features</a>
              <a href="/dashboard" className="text-gray-300 hover:text-cyan-400 transition-colors">Dashboard</a>
              <a href="#about" className="text-gray-300 hover:text-cyan-400 transition-colors">About</a>
            </nav>
          </div>
        )}
      </div>
    </header>
  )
}
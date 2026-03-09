# ShortContent.ai

AI-powered platform that transforms long-form videos into engaging short-form content for social media.

## Features

- **Smart Video Analysis**: AI analyzes emotions, engagement patterns, and key moments using OpenAI GPT-4o Vision
- **Speech-to-Text**: Automatic transcription via OpenAI Whisper
- **Automatic Clip Generation**: FFmpeg-powered clip extraction with platform-specific formatting
- **Multi-Platform Export**: Optimized formats for TikTok (9:16), Instagram Reels (9:16), YouTube Shorts (16:9)
- **Real-time Processing**: Progress tracking with live status updates
- **Dashboard**: View and manage all generated clips
- **Database Persistence**: PostgreSQL via Prisma (with in-memory fallback)

## Tech Stack

- **Frontend**: Next.js 14 + TypeScript + Tailwind CSS
- **Backend**: Next.js API Routes
- **AI/ML**: OpenAI GPT-4o Vision (frame analysis), GPT-4o-mini (engagement analysis), Whisper (transcription)
- **Video Processing**: FFmpeg (metadata, frames, clip generation, format conversion)
- **Database**: PostgreSQL + Prisma ORM
- **Storage**: Local filesystem (development) / AWS S3 (production-ready)

## Prerequisites

- Node.js 18+
- FFmpeg installed locally (for video processing features)
- OpenAI API key (for AI-powered analysis)
- PostgreSQL database (optional - app works with in-memory storage)

## Quick Start

1. **Install dependencies**:
```bash
npm install
```

2. **Set up environment variables**:
```bash
cp .env.example .env
# Edit .env with your API keys
```

3. **Generate Prisma client**:
```bash
npx prisma generate
```

4. **Set up database** (optional):
```bash
npx prisma db push
```

5. **Run the development server**:
```bash
npm run dev
```

6. **Open in browser**:
```
http://localhost:3000
```

## Project Structure

```
├── app/                        # Next.js App Router
│   ├── api/
│   │   ├── upload/            # File upload with validation + metadata extraction
│   │   ├── process/           # Video analysis (AI + FFmpeg pipeline)
│   │   ├── clips/             # Clip generation and management
│   │   ├── video/[filename]/  # Video file serving with range requests
│   │   └── download/[clipId]/ # Clip download endpoint
│   ├── dashboard/             # Clips dashboard page
│   └── page.tsx               # Home page with upload interface
├── components/
│   ├── Header.tsx             # Navigation with dashboard link
│   ├── VideoUpload.tsx        # Full upload → analyze → generate flow
│   └── Features.tsx           # Feature showcase section
├── lib/
│   ├── db.ts                  # Prisma client singleton
│   └── services/
│       ├── ffmpeg.ts          # FFmpeg wrapper (metadata, frames, clips)
│       ├── videoProcessor.ts  # Orchestrates the processing pipeline
│       └── aiAnalyzer.ts      # OpenAI Vision + Whisper + GPT analysis
├── prisma/
│   └── schema.prisma          # Database schema
├── types/                     # TypeScript interfaces
└── public/clips/              # Generated clip output directory
```

## How It Works

1. **Upload**: User uploads a video file (up to 500MB) or provides a URL
2. **Metadata**: FFmpeg extracts video duration, resolution, FPS, codecs
3. **Audio**: FFmpeg extracts audio track for transcription
4. **Transcription**: OpenAI Whisper converts speech to text
5. **Frame Analysis**: FFmpeg extracts frames → GPT-4o Vision analyzes emotions per frame
6. **Highlights**: Algorithm finds emotional peaks using smoothed intensity scores + dynamic thresholds
7. **Selection**: User reviews highlights, selects segments, picks target platform
8. **Clip Generation**: FFmpeg cuts clips with fade effects and platform-specific aspect ratios
9. **Download**: Clips served via download endpoint

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/upload` | Upload video file |
| GET | `/api/upload` | Get upload constraints |
| POST | `/api/process` | Start video analysis |
| GET | `/api/process?jobId=` | Check processing status |
| PUT | `/api/process` | Get analysis results |
| POST | `/api/clips` | Generate clips from segments |
| GET | `/api/clips?videoId=` | List clips for a video |
| GET | `/api/clips?clipId=` | Get single clip status |
| DELETE | `/api/clips?clipId=` | Delete a clip |
| GET | `/api/video/[filename]` | Stream video file (supports range requests) |
| GET | `/api/download/[clipId]` | Download generated clip |

## Environment Variables

```bash
# Required for AI features
OPENAI_API_KEY="sk-..."

# Required for database persistence (optional - falls back to in-memory)
DATABASE_URL="postgresql://user:pass@localhost:5432/shortcontent_ai"

# FFmpeg path (auto-detected if on PATH)
FFMPEG_PATH="/usr/local/bin/ffmpeg"
```

See `.env.example` for all available configuration options.

## Graceful Degradation

The app works at multiple capability levels:

| FFmpeg | OpenAI Key | Capability |
|--------|------------|------------|
| Yes | Yes | Full pipeline: real metadata, transcription, vision analysis, clip generation |
| Yes | No | FFmpeg metadata + default emotion arc analysis + clip generation |
| No | Yes | AI-only analysis from transcript, no clip generation |
| No | No | Default emotion arc analysis, highlight identification, no clip generation |

## License

MIT License

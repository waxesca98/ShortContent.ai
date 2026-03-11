# ShortContent.ai — Project Plan

## Overview

ShortContent.ai is an AI-powered SaaS that converts long-form videos into short-form clips for TikTok, Instagram Reels, and YouTube Shorts. The UI/UX is complete; the backend needs real implementations.

---

## Phase 1 — Core Video Processing (Foundation)

### 1.1 FFmpeg Integration
- **File:** `lib/services/videoProcessor.ts`
- Install and configure `fluent-ffmpeg` (+ `ffmpeg-static` for bundled binary)
- Implement `extractMetadata()`: duration, resolution, fps, codec info
- Implement actual video clipping: trim by start/end timestamp → output file
- Add thumbnail extraction for clip previews

### 1.2 File Management
- **File:** `app/api/clips/route.ts`
- Implement DELETE to remove actual files from disk (not just in-memory record)
- Add upload directory cleanup for orphaned files

### 1.3 Frontend ↔ Backend Wiring
- **File:** `components/VideoUpload.tsx`
- Connect upload form to `/api/upload` → `/api/process` → poll for progress → show clips
- Replace mock state updates with real API calls and job status polling

---

## Phase 2 — AI Analysis

### 2.1 Speech-to-Text (Transcription)
- **File:** `lib/services/aiAnalyzer.ts`
- Integrate OpenAI Whisper API (`openai.audio.transcriptions.create`)
- Extract transcript with word-level timestamps
- Store transcript alongside job data for downstream analysis

### 2.2 Emotion & Engagement Analysis
- Use GPT-4 with transcript + frame timestamps to score segments
- Implement `analyzeEngagementPatterns()`: identify peaks (laughter, applause, high-energy moments)
- Replace mock `emotionData` and `engagementScore` with real results

### 2.3 Highlight Identification
- **File:** `lib/services/videoProcessor.ts`
- Score each segment using transcript sentiment + engagement data
- Rank and select top N clips by combined score
- Add configurable clip duration (15s / 30s / 60s)

---

## Phase 3 — Clip Enhancement

### 3.1 Subtitles
- **File:** `app/api/clips/route.ts`
- Generate SRT/VTT from Whisper word timestamps
- Burn subtitles into video via FFmpeg `subtitles` filter
- Support style presets (font, color, position)

### 3.2 Audio Enhancement
- Normalize audio levels with FFmpeg `loudnorm` filter
- Add optional background music track (fade in/out)

### 3.3 Transitions & Output Formats
- Add fade-in / fade-out transitions between clip segments
- Export at platform-specific aspect ratios: 9:16 (vertical), 1:1 (square), 16:9 (landscape)

---

## Phase 4 — Infrastructure

### 4.1 Persistent Job Queue
- Replace in-memory `Map` in `app/api/process/route.ts` with Redis (`ioredis`)
- Use BullMQ for job scheduling, retries, and concurrency control

### 4.2 Database
- Add Prisma + PostgreSQL
- Models: `User`, `Project`, `Job`, `Clip`
- Persist job history and clip metadata

### 4.3 File Storage
- Wire AWS S3 upload (credentials already in config)
- Store original uploads and output clips in S3
- Generate pre-signed URLs for download

---

## Phase 5 — Authentication & User Management

- Add NextAuth.js with Google + GitHub OAuth providers
- Protect API routes with session middleware
- Associate jobs/clips with authenticated users
- Add usage limits per plan tier (free / pro)

---

## Recommended Implementation Order

| Priority | Phase | Rationale |
|----------|-------|-----------|
| 1 | 1.1 FFmpeg + 1.3 Wiring | Unblocks end-to-end demo |
| 2 | 2.1 Whisper | Enables real transcript data |
| 3 | 2.2–2.3 AI Analysis | Core value proposition |
| 4 | 3.1 Subtitles | High user demand feature |
| 5 | 4.1 Redis Queue | Required before scaling |
| 6 | 4.2–4.3 DB + S3 | Production readiness |
| 7 | 5 Auth | Multi-user support |

---

## Key Dependencies to Add

```bash
npm install fluent-ffmpeg ffmpeg-static openai ioredis bullmq prisma @prisma/client next-auth aws-sdk
npm install -D @types/fluent-ffmpeg
```

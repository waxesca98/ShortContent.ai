# ShortContent.ai

AI-powered platform that transforms long-form videos into engaging short-form content for social media.

## Features

- **Smart Video Analysis**: AI analyzes emotions, engagement patterns, and key moments
- **Automatic Clip Generation**: Creates optimized short clips from long videos
- **Multi-Platform Export**: Formats for TikTok, Instagram Reels, YouTube Shorts
- **Real-time Processing**: Fast cloud-powered video processing
- **Customizable Output**: Manual editing tools and branding options

## Tech Stack

- **Frontend**: Next.js 14 + TypeScript + Tailwind CSS
- **Backend**: Node.js + Express APIs
- **AI/ML**: OpenAI GPT-4 Vision, Whisper for transcription
- **Video Processing**: FFmpeg for video manipulation
- **Database**: PostgreSQL (future implementation)
- **Storage**: Local storage (development) / AWS S3 (production)

## Prerequisites

- Node.js 18+ 
- FFmpeg installed locally
- OpenAI API key (for AI analysis)

## Quick Start

1. **Clone and install dependencies**:
```bash
npm install
```

2. **Set up environment variables**:
```bash
cp .env.example .env.local
# Edit .env.local with your API keys
```

3. **Run the development server**:
```bash
npm run dev
```

4. **Open in browser**:
```
http://localhost:3000
```

## Project Structure

```
├── app/                    # Next.js 13+ app directory
│   ├── api/               # API routes
│   │   ├── upload/        # File upload endpoint
│   │   ├── process/       # Video processing
│   │   └── clips/         # Clip generation
│   ├── globals.css        # Global styles
│   ├── layout.tsx         # Root layout
│   └── page.tsx          # Home page
├── components/            # React components
│   ├── Header.tsx         # Navigation header
│   ├── VideoUpload.tsx    # Upload interface
│   └── Features.tsx       # Feature showcase
├── lib/                   # Utility libraries
│   └── services/          # Core services
│       ├── videoProcessor.ts  # Video processing logic
│       └── aiAnalyzer.ts     # AI analysis services
├── types/                 # TypeScript type definitions
└── public/               # Static assets
```

## Environment Variables

```bash
# AI Services
OPENAI_API_KEY=your_openai_api_key
GOOGLE_CLOUD_API_KEY=your_google_cloud_api_key
AZURE_COGNITIVE_SERVICES_KEY=your_azure_key

# File Storage
AWS_ACCESS_KEY_ID=your_aws_access_key
AWS_SECRET_ACCESS_KEY=your_aws_secret_key
AWS_S3_BUCKET=your_s3_bucket

# Database (future)
DATABASE_URL=postgresql://username:password@localhost:5432/shortcontent_ai
```

## Development Workflow

1. **Upload Video**: Users can upload files or provide YouTube/Vimeo URLs
2. **AI Analysis**: System analyzes video for emotions and engagement patterns
3. **Highlight Detection**: AI identifies the most compelling moments
4. **Clip Generation**: Automatically creates short clips from highlights
5. **Customization**: Users can edit clips, add transitions, and customize output
6. **Export**: Download clips optimized for different social platforms

## API Endpoints

- `POST /api/upload` - Upload video files
- `POST /api/process` - Start video analysis
- `GET /api/process?jobId=...` - Check processing status
- `POST /api/clips` - Generate clips from analysis
- `GET /api/clips?videoId=...` - Get clips for a video

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes and test
4. Submit a pull request

## Roadmap

- [ ] Implement actual FFmpeg video processing
- [ ] Add user authentication and accounts
- [ ] Database integration for storing projects
- [ ] Advanced AI models for better emotion detection
- [ ] Real-time collaboration features
- [ ] Mobile app development
- [ ] Social media platform integrations
- [ ] Advanced editing tools and effects

## License

MIT License - see LICENSE file for details.
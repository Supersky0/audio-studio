# Audio Studio — Local Edition

A browser-based audio converter using FFmpeg.wasm. Audio files are processed locally in the browser and are not uploaded to an Audio Studio backend. The FFmpeg WebAssembly engine is downloaded from unpkg on first use, so an internet connection is required to initialize it.

## Features
- Multi-file queue and batch conversion
- Output formats: MP3, WAV, M4A, AAC, FLAC, OGG, OPUS, WMA, AIFF, AMR, AC3, M4R, MP2, OGA, CAF
- Bitrate, sample rate, mono/stereo, loudness normalization and optional trim
- Individual downloads and ZIP export
- Dark responsive interface

## Requirements
- Node.js 20+
- Modern browser (Chrome or Edge recommended)

## Run locally
```bash
npm install
npm run dev
```
Open the local URL shown by Vite.

## Production build
```bash
npm run build
npm run preview
```
The static production site is generated in `dist/`.

## Deploy to Vercel
1. Push this folder to a GitHub repository.
2. Import the repository at https://vercel.com/new.
3. Framework preset: Vite; Build command: `npm run build`; Output directory: `dist`.
4. Deploy.

The app uses the single-thread FFmpeg core and does not require cross-origin isolation headers. No server worker, Docker service, environment variable or API key is needed.

## Important codec notes
FFmpeg.wasm capabilities depend on the compiled core. Some output codecs (notably AMR, WMA, AC3, and some container/codec combinations) may not be present in the selected core build. The UI exposes common targets, but actual availability must be tested in the browser. If a format is unsupported, the conversion will show an error rather than silently uploading the file elsewhere. Browser memory limits also make very large files unsuitable; use smaller files for best results.

## Privacy
Source files are read by the browser and written to the FFmpeg WebAssembly virtual filesystem. No upload endpoint exists in this project. The FFmpeg engine itself is fetched from unpkg when first initialized.

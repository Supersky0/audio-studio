# Audio Studio

Dark-mode, personal audio converter with a hybrid processing strategy:

- **Local browser conversion:** FFmpeg.wasm for smaller files (default threshold: 50 MB). Files stay in the browser.
- **Your own server worker:** optional Dockerized FFmpeg service for larger files. Set its URL in the UI; files are sent only to that URL.
- Batch queue, common audio formats, bitrate/sample-rate/channel settings, loudness normalization, trim start/end, and ZIP export and automatic individual downloads.

## Formats

MP3, WAV, M4A, AAC, FLAC, OGG, OPUS, AIFF, WMA, AMR, AC3, MP2, CAF, WEBM, MKA.

Codec support differs between the FFmpeg.wasm core bundled from the public core build and the full FFmpeg binary in the Docker worker. If a format fails locally, use the worker URL.

## Run locally

Requirements: Node.js 20+

```bash
npm install
npm run dev
```

Open the URL printed by Vite. The first local conversion downloads the FFmpeg WebAssembly core from unpkg and can take a little while. An internet connection is required for that first load unless you self-host the FFmpeg core assets.

## Deploy the frontend to Vercel

1. Push this project to a GitHub repository.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Framework preset: **Vite**. Build command: `npm run build`. Output directory: `dist`.
4. Deploy. No environment variables are required for local/browser conversion.
5. Open the deployed site. Small files are processed in the browser.

`vercel.json` includes SPA fallback rewrites. The optional worker is deliberately separate: Vercel serverless functions are not a good place to run long FFmpeg jobs or accept very large uploads.

## Enable hybrid server conversion

Deploy the worker on a container host that supports Docker (for example, a VPS or a container platform):

```bash
cd worker
docker build -t audio-studio-worker .
docker run -d --name audio-studio-worker -p 8080:8080 \
  -e PORT=8080 \
  -e MAX_FILE_MB=1024 \
  -e ALLOWED_ORIGIN=https://YOUR-VERCEL-DOMAIN.vercel.app \
  --restart unless-stopped audio-studio-worker
```

Put the worker behind HTTPS using your host's domain/reverse proxy. Test `https://YOUR-WORKER-DOMAIN/health`, then paste `https://YOUR-WORKER-DOMAIN` into **Your Audio Worker URL** in the website. Do not expose an HTTP worker to a public HTTPS website; browsers will block mixed content.

For multiple allowed frontend origins, set `ALLOWED_ORIGIN` to a comma-separated list. Do not leave `*` for a public production deployment. Add authentication/rate limiting before exposing a worker to the public internet. Set `MAX_FILE_MB` conservatively to match available RAM and disk.

## Notes / limitations

- Browser FFmpeg needs significant RAM; large files may fail on phones or low-memory devices. The app attempts server conversion for files over 50 MB only when a worker URL is configured.
- A worker URL is optional. If no worker is configured, larger files are still attempted locally and may run out of memory.
- The worker runs full FFmpeg, but some encoders (notably AMR) may not be compiled into every FFmpeg distribution. Check `ffmpeg -encoders` on your host if a format fails.
- This is a personal-use starter project, not a hardened public multi-tenant conversion service. Before public use, add authentication, rate limiting, request timeouts, job quotas, and abuse controls.
- Successful files download individually when conversion completes; use the ZIP button to package all completed results.
- The UI stores a small conversion history (filenames, output format, file size, timestamp) in localStorage. It does not store the audio content.

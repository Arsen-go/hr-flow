# CV text extraction worker

Run `npm run worker` alongside Next.js, PostgreSQL, and Redis. The worker consumes the BullMQ `cv-text-extraction` queue, reads private CV files from `CV_STORAGE_DIR`, and writes extracted text and status to PostgreSQL. It scans pending resumes every 30 seconds to recover queue submission failures. It does not run in route handlers.

Set `CV_WORKER_CONCURRENCY`, `CV_PROCESSING_TIMEOUT_MS`, and `AI_WORKER_CONCURRENCY` in `.env`. The same standalone process consumes document text extraction and AI extraction/analysis jobs. Next.js and the worker must use the same private storage directory. `AI_PROVIDER=mock` is the default; Gemini requires both server configuration and company authorization in Settings. OCR does not run here.

Restart this process after changing `AI_PROVIDER`, `GEMINI_MODEL`, or `GEMINI_API_KEY`. Startup logs show the active provider and model but never the key. If its provider or model differs from the queued request, the job fails with a configuration error; it never switches providers silently.

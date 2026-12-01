import asyncio
import logging
import os
import tempfile
import threading
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import torch
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from pipelines.pipeline import InferencePipeline


ROOT = Path(__file__).resolve().parent
MAX_UPLOAD_BYTES = 100 * 1024 * 1024
ALLOWED_EXTENSIONS = {".mp4", ".webm", ".mov", ".mkv", ".avi"}
inference_lock = threading.Lock()
progress_lock = threading.Lock()
progress_jobs = {}
logger = logging.getLogger("lipread.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    config_path = ROOT / "configs" / "LRS3_V_WER19.1.ini"
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    print(f"Loading English visual speech model on {device}...", flush=True)
    app.state.pipeline = await asyncio.to_thread(
        InferencePipeline,
        str(config_path),
        detector="mediapipe",
        face_track=True,
        device=device,
    )
    print("English model ready.", flush=True)
    yield


app = FastAPI(title="English Lip Reading API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def update_progress(job_id: str, stage: str, step: int, message: str):
    now = time.time()
    with progress_lock:
        expired = [key for key, value in progress_jobs.items() if now - value["updated_at"] > 3600]
        for key in expired:
            progress_jobs.pop(key, None)
        progress_jobs[job_id] = {
            "stage": stage,
            "step": step,
            "message": message,
            "updated_at": now,
        }


@app.get("/api/health")
async def health():
    return {"status": "ready", "model": "LRS3 English visual-only"}


@app.get("/api/progress/{job_id}")
async def get_progress(job_id: str):
    with progress_lock:
        state = progress_jobs.get(job_id)
    if state is None:
        raise HTTPException(status_code=404, detail="No active transcription was found for this ID.")
    return state


def run_inference(video_path: str, job_id: str) -> str:
    with inference_lock:
        return app.state.pipeline(
            video_path,
            progress_callback=lambda stage, step, message: update_progress(job_id, stage, step, message),
        )


@app.post("/api/transcribe")
async def transcribe(request: Request, file: UploadFile = File(...)):
    job_id = request.headers.get("X-Job-ID") or uuid.uuid4().hex
    if len(job_id) > 128:
        raise HTTPException(status_code=400, detail="Job ID is too long.")

    extension = Path(file.filename or "recording.webm").suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Upload a video in MP4, WebM, MOV, MKV, or AVI format.")

    temp_path = None
    total_bytes = 0
    update_progress(job_id, "uploading", 0, "Saving the clip for local processing")
    try:
        with tempfile.NamedTemporaryFile(suffix=extension, delete=False) as temp_file:
            temp_path = temp_file.name
            while chunk := await file.read(1024 * 1024):
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Video is too large. Keep recordings under 100 MB.")
                temp_file.write(chunk)

        if total_bytes == 0:
            raise HTTPException(status_code=400, detail="The uploaded video is empty.")

        transcript = await asyncio.to_thread(run_inference, temp_path, job_id)
        return {"transcript": transcript, "job_id": job_id}
    except HTTPException as error:
        update_progress(job_id, "error", 0, error.detail)
        raise
    except Exception as error:
        update_progress(job_id, "error", 0, "The clip could not be processed")
        logger.exception("Video inference failed")
        raise HTTPException(status_code=500, detail=f"Could not process this clip: {error}") from error
    finally:
        await file.close()
        if temp_path and os.path.exists(temp_path):
            os.unlink(temp_path)


app.mount("/", StaticFiles(directory=ROOT / "frontend" / "dist", html=True), name="ui")

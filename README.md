# LipReading

**By:**

- Advaita Amrit (1SI23IS002)
- Piyush Kumar (1SI23IS061)
- S D Purvi Raj (1SI23IS083)
- Sharath S Kirasur (1SI23IS097)

**Under the guidance of Dr. Kavitha H., Associate Professor, Department of ISE, SIT, Tumakuru.**

LipReading is a local English visual-speech app. Record a clip with your camera or upload a video, then read the transcript returned by the English model.

The **Creators** tab shows the project guide above the four student profiles, with animated profile illustrations and gender labels.

## Clone and run on Windows

Install Git and Python, open PowerShell, then clone the repository and create the Python environment:

```powershell
git clone https://github.com/Advaita-Amrit/LipReading.git
cd LipReading
python -m venv .venv
\.venv\Scripts\python.exe -m pip install --upgrade pip
\.venv\Scripts\python.exe -m pip install -r requirements.txt
\.venv\Scripts\python.exe -m pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cpu
\.venv\Scripts\python.exe -m pip install mediapipe
```

The model and detector files listed under [Required model assets](#required-model-assets) are large and are not included in Git. Obtain them separately and place them at those paths before starting the app.

From the project folder, run:

```powershell
.\run_ui.ps1
```

The API loads the model the first time it starts. When the console prints **English model ready** and a local URL, open that URL in your browser. The launcher chooses an available port automatically.

Node.js is not required to use the app. The Python server hosts the built React interface and the API from the same local address.

## Use the UI

1. Choose **Enable camera** to record a clip, or **Upload a video** to select an existing file.
2. Preview the clip. Uploads may be MP4, WebM, MOV, MKV, or AVI and must be no larger than 100 MB.
3. Choose **Transcribe clip** and watch the looping processing animation.
4. Copy the transcript or record/select another clip.

The capture records video only. Uploaded audio is not used. The app processes clips on this computer and removes each temporary upload after inference. For best results, use a short, well-lit clip with one face looking toward the camera.

## How the UI works

The React source lives in `frontend/src`. The compiled UI is in `frontend/dist` and is served by the Python app, so the browser and API share one local address.

`api.py` exposes three routes:

- `GET /api/health` reports when the model is ready.
- `POST /api/transcribe` accepts a multipart field named `file` and returns `{"transcript":"..."}`.
- `GET /api/progress/{job_id}` returns the current inference phase for a transcription.

The processing illustration loops while transcription runs. The UI also polls the progress route; API clients can read the backend’s current phase there.

## Edit the React UI

To work on the UI in Vite development mode, install Node.js and npm, then run:

```powershell
cd frontend
npm install
npm run dev
```

The development server proxies `/api` to the Python API on port 8000. To update the UI served by the Python app, build it from `frontend`:

```powershell
npm run build
```

## Required model assets

Large model files are kept outside Git. The app expects these local assets:

- `benchmarks/LRS3/models/LRS3_V_WER19.1/model.pth` and `model.json`
- `benchmarks/LRS3/language_models/lm_en_subword/model.pth` and `model.json`
- `pipelines/detectors/mediapipe/blaze_face_full_range.tflite`
- `pipelines/detectors/mediapipe/blaze_face_short_range.tflite`

The Python environment also needs the packages listed in `requirements.txt`, plus compatible PyTorch, TorchAudio, TorchVision, and MediaPipe installations.

## License

See [LICENSE](LICENSE) for the project license. Model assets and third-party components may carry separate terms.

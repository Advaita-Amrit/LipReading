import { useEffect, useRef, useState } from 'react'

const pipelineStages = [
  { title: 'Video input', detail: 'Clip received', kind: 'video' },
  { title: 'Frame sequence', detail: 'Video split over time', kind: 'frames' },
  { title: 'Mouth landmarks', detail: 'Locate lip movement', kind: 'landmarks' },
  { title: 'Align & crop', detail: 'Normalize mouth frames', kind: 'crops' },
  { title: 'Visual encoder', detail: 'Convolution features', kind: 'encoder' },
  { title: 'Feature vectors', detail: 'Represent each frame', kind: 'vectors' },
  { title: 'Transformer decode', detail: 'Read context over time', kind: 'transformer' },
  { title: 'Transcript', detail: 'Return recognized words', kind: 'transcript' },
]

const creators = [
  { name: 'Advaita Amrit', id: '1SI23IS002', gender: 'male' },
  { name: 'Piyush Kumar', id: '1SI23IS061', gender: 'male' },
  { name: 'S D Purvi Raj', id: '1SI23IS083', gender: 'female' },
  { name: 'Sharath S Kirasur', id: '1SI23IS097', gender: 'male' },
]

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remainder = (seconds % 60).toString().padStart(2, '0')
  return `${minutes}:${remainder}`
}

function App() {
  const [activeTab, setActiveTab] = useState('transcribe')
  const [stream, setStream] = useState(null)
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [clip, setClip] = useState(null)
  const [clipUrl, setClipUrl] = useState('')
  const [transcript, setTranscript] = useState('')
  const [processing, setProcessing] = useState(false)
  const [progress, setProgress] = useState({ stage: 'idle', step: 0, message: '' })
  const [animationStage, setAnimationStage] = useState(0)
  const [apiReady, setApiReady] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const liveVideoRef = useRef(null)
  const fileInputRef = useRef(null)
  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const startedAtRef = useRef(0)

  useEffect(() => {
    if (liveVideoRef.current && stream) liveVideoRef.current.srcObject = stream
  }, [stream])

  useEffect(() => {
    if (!recording) return undefined
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000))
    }, 250)
    return () => window.clearInterval(timer)
  }, [recording])

  useEffect(() => {
    let active = true
    const checkApi = async () => {
      try {
        const response = await fetch('/api/health', { cache: 'no-store' })
        if (active) setApiReady(response.ok)
      } catch {
        if (active) setApiReady(false)
      }
    }
    checkApi()
    const timer = window.setInterval(checkApi, 3000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => () => {
    stream?.getTracks().forEach((track) => track.stop())
    if (clipUrl) URL.revokeObjectURL(clipUrl)
  }, [stream, clipUrl])

  useEffect(() => {
    if (!processing) return undefined
    const stagesByPhase = {
      uploading: [0],
      detecting: [1, 2],
      preparing: [3],
      decoding: [4, 5, 6],
      complete: [7],
    }
    const sequence = stagesByPhase[progress.stage] || [0]
    let position = 0
    setAnimationStage(sequence[position])
    if (sequence.length === 1) return undefined
    const timer = window.setInterval(() => {
      if (position >= sequence.length - 1) {
        window.clearInterval(timer)
        return
      }
      position += 1
      setAnimationStage(sequence[position])
    }, 1100)
    return () => window.clearInterval(timer)
  }, [processing, progress.stage])

  async function enableCamera() {
    setError('')
    setTranscript('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is unavailable. Open this page on localhost in a modern browser.')
      }
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      setStream(camera)
    } catch (cameraError) {
      setError(cameraError.name === 'NotAllowedError'
        ? 'Camera permission was blocked. Allow camera access in your browser and try again.'
        : cameraError.message || 'Could not open the camera.')
    }
  }

  function startRecording() {
    if (!stream) return
    setError('')
    setTranscript('')
    setSeconds(0)
    chunksRef.current = []

    const formats = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
    const mimeType = formats.find((format) => MediaRecorder.isTypeSupported(format))
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
    recorderRef.current = recorder
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data)
    }
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'video/webm' })
      const extension = blob.type.includes('mp4') ? 'mp4' : 'webm'
      setClip({ blob, filename: `recording.${extension}` })
      setClipUrl(URL.createObjectURL(blob))
      setStream((current) => {
        current?.getTracks().forEach((track) => track.stop())
        return null
      })
      setRecording(false)
    }
    recorder.start(250)
    startedAtRef.current = Date.now()
    setRecording(true)
  }

  function stopRecording() {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  function handleVideoUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const extension = file.name.split('.').pop()?.toLowerCase()
    const supportedExtensions = ['mp4', 'webm', 'mov', 'mkv', 'avi']
    if (!supportedExtensions.includes(extension)) {
      setError('Choose an MP4, WebM, MOV, MKV, or AVI video.')
      return
    }
    if (file.size > 100 * 1024 * 1024) {
      setError('This video is over 100 MB. Choose a smaller clip.')
      return
    }

    if (clipUrl) URL.revokeObjectURL(clipUrl)
    setStream((current) => {
      current?.getTracks().forEach((track) => track.stop())
      return null
    })
    setClip({ blob: file, filename: file.name })
    setClipUrl(URL.createObjectURL(file))
    setTranscript('')
    setError('')
    setSeconds(0)
  }

  function discardClip() {
    if (clipUrl) URL.revokeObjectURL(clipUrl)
    setClip(null)
    setClipUrl('')
    setTranscript('')
    setError('')
    setSeconds(0)
  }

  async function processClip() {
    if (!clip) return
    setProcessing(true)
    setError('')
    setTranscript('')
    const jobId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
    let stopPolling = false
    setProgress({ stage: 'uploading', step: 0, message: 'Sending the clip to the local model' })

    const pollProgress = async () => {
      while (!stopPolling) {
        try {
          const statusResponse = await fetch(`/api/progress/${encodeURIComponent(jobId)}`, { cache: 'no-store' })
          if (statusResponse.ok) {
            const status = await statusResponse.json()
            setProgress(status)
            if (status.stage === 'complete' || status.stage === 'error') break
          }
        } catch {
          // The transcription response remains the source of truth if progress polling is unavailable.
        }
        await new Promise((resolve) => window.setTimeout(resolve, 500))
      }
    }
    const progressRequest = pollProgress()
    try {
      const body = new FormData()
      body.append('file', clip.blob, clip.filename)
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'X-Job-ID': jobId },
        body,
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.detail || `The server returned ${response.status}.`)
      setProgress({ stage: 'complete', step: 4, message: 'Transcript is ready' })
      setTranscript(result.transcript || '')
    } catch (requestError) {
      setProgress({ stage: 'error', step: progress.step, message: 'The clip could not be processed' })
      setError(requestError.message || 'Could not reach the speech service. Make sure the API is running.')
    } finally {
      stopPolling = true
      await progressRequest
      setProcessing(false)
    }
  }

  async function copyTranscript() {
    try {
      await navigator.clipboard.writeText(transcript)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('Could not copy text. Select the transcript and copy it manually.')
    }
  }

  const readyForRecord = Boolean(stream) && !recording && !clip
  const activePipelineStage = pipelineStages[animationStage]

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="LipReading home">
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>
          <span>LipReading</span>
        </a>
        <nav className="main-tabs" aria-label="Main navigation" role="tablist">
          <button className={`main-tab ${activeTab === 'transcribe' ? 'active' : ''}`} role="tab" aria-selected={activeTab === 'transcribe'} onClick={() => setActiveTab('transcribe')}>Transcribe</button>
          <button className={`main-tab ${activeTab === 'creators' ? 'active' : ''}`} role="tab" aria-selected={activeTab === 'creators'} onClick={() => setActiveTab('creators')}>Creators</button>
        </nav>
        <div className="topbar-meta"><span className={`status-dot ${apiReady ? '' : 'waiting'}`} /> {apiReady ? 'MODEL READY' : 'STARTING MODEL'} <span className="meta-divider">/</span> English only</div>
      </header>

      {activeTab === 'transcribe' ? <>
      <section className="intro" id="top">
        <div className="eyebrow"><span className="eyebrow-line" /> SPEECH, MADE VISIBLE</div>
        <h1>Turn a face into <span>words.</span></h1>
        <p className="intro-copy">Record or upload a short, clear clip. The English lip-reading model will turn visible speech into text.</p>
      </section>

      <section className="workspace" aria-label="Record and transcribe a video">
        <div className="record-column">
          <div className={`video-card ${recording ? 'is-recording' : ''}`}>
            <div className="video-topline">
              <div className="video-label"><span className="camera-icon" aria-hidden="true">◉</span> CAMERA STUDIO</div>
              <div className={`capture-status ${recording ? 'live' : ''}`}>
                <span className="capture-dot" />
                {recording ? 'RECORDING' : clip ? 'CLIP READY' : stream ? 'CAMERA READY' : 'CAMERA OFF'}
              </div>
            </div>

            <div className="viewfinder">
              {stream && !clip && <video ref={liveVideoRef} autoPlay muted playsInline className="video-feed" />}
              {clipUrl && <video key={clipUrl} src={clipUrl} controls playsInline className="video-feed" />}
              {!stream && !clipUrl && (
                <div className="viewfinder-empty">
                  <div className="face-frame" aria-hidden="true"><span className="frame-corner tl" /><span className="frame-corner tr" /><span className="frame-corner bl" /><span className="frame-corner br" /><span className="face-symbol">◡</span><span className="face-eyes">••</span></div>
                  <strong>Your frame, in focus.</strong>
                  <span>Position your face in the center of the frame.</span>
                </div>
              )}
              {recording && <div className="recording-timer"><span className="capture-dot" /> {formatTime(seconds)}</div>}
              {stream && !recording && <div className="viewfinder-hint">Look toward the camera</div>}
            </div>

            <div className="record-controls">
              {!stream && !clip && <button className="button button-primary" onClick={enableCamera}><span aria-hidden="true">◎</span> Enable camera</button>}
              {readyForRecord && <button className="button button-record" onClick={startRecording}><span className="record-icon" /> Start recording</button>}
              {recording && <button className="button button-stop" onClick={stopRecording}><span className="stop-icon" /> Stop recording <span className="button-time">{formatTime(seconds)}</span></button>}
              {clip && !recording && <>
                <button className="button button-secondary" onClick={discardClip} disabled={processing}>Record again</button>
                <button className="button button-primary" onClick={processClip} disabled={processing || !apiReady}>
                  {processing ? <><span className="spinner" /> Reading lips…</> : !apiReady ? 'Waiting for model service…' : <><span aria-hidden="true">✦</span> Transcribe clip</>}
                </button>
              </>}
              {!recording && <button className="button button-secondary button-upload" onClick={() => fileInputRef.current?.click()} disabled={processing}>
                <span aria-hidden="true">↑</span> {clip ? 'Replace with upload' : 'Upload a video'}
              </button>}
              <input
                ref={fileInputRef}
                className="file-input"
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/x-matroska,video/x-msvideo,.mp4,.webm,.mov,.mkv,.avi"
                onChange={handleVideoUpload}
                tabIndex={-1}
                aria-label="Choose a video to upload"
              />
              {!clip && !recording && <span className="record-tip">Visual only · Audio is not processed</span>}
            </div>
          </div>

          {error && <div className="alert" role="alert"><span className="alert-icon">!</span><span>{error}</span></div>}

          {(processing || transcript) && <section className="result-card" aria-live="polite">
            <div className="result-header"><div><div className="eyebrow result-eyebrow">MODEL OUTPUT</div><h2>{processing ? 'Listening with vision' : 'Your transcript'}</h2></div>{transcript && <button className="copy-button" onClick={copyTranscript}>{copied ? 'Copied' : 'Copy text'}</button>}</div>
            {processing ? <div className="backend-flow">
              <div className="pipeline-heading"><span className="pipeline-live"><i /> LIVE PIPELINE</span><span className="pipeline-phase">{progress.stage === 'decoding' ? 'VISUAL ENCODER + TRANSFORMER' : progress.stage.replace('_', ' ').toUpperCase()}</span></div>
              <div className={`morph-stage morph-${activePipelineStage.kind}`} key={activePipelineStage.kind} aria-live="polite">
                <div className={`process-art art-${activePipelineStage.kind}`} aria-hidden="true">
                  {activePipelineStage.kind === 'video' && <><span className="art-screen"><i className="art-head" /><i className="art-bust" /><i className="art-play" /></span><span className="art-caption-line" /></>}
                  {activePipelineStage.kind === 'frames' && <span className="film-stack"><i /><i /><i /><i /></span>}
                  {activePipelineStage.kind === 'landmarks' && <><span className="landmark-face" /><i className="landmark-dot d1" /><i className="landmark-dot d2" /><i className="landmark-dot d3" /><i className="landmark-dot d4" /><i className="landmark-dot d5" /></>}
                  {activePipelineStage.kind === 'crops' && <span className="crop-strip"><i /><i /><i /><i /></span>}
                  {activePipelineStage.kind === 'encoder' && <span className="encoder-stack"><i /><i /><i /><i /></span>}
                  {activePipelineStage.kind === 'vectors' && <span className="vector-bars">{Array.from({ length: 9 }, (_, bar) => <i key={bar} />)}</span>}
                  {activePipelineStage.kind === 'transformer' && <span className="transformer-network"><i /><i /><i /><i /><i /><i /><i /><i /><i /></span>}
                  {activePipelineStage.kind === 'transcript' && <span className="transcript-bubble"><i /><i /><i /></span>}
                </div>
                <div className="morph-copy"><strong>{activePipelineStage.title}</strong><span>{activePipelineStage.detail}</span></div>
              </div>
              <ol className="pipeline-progress" aria-label="Processing sequence">
                {pipelineStages.map((stage, index) => <li className={index === animationStage ? 'active' : index < animationStage ? 'complete' : ''} key={stage.kind} aria-label={stage.title} />)}
              </ol>
              <div className="flow-message"><span className="flow-step-count">{progress.message || 'Starting the visual pipeline'}</span><span>This can take a little while on CPU.</span></div>
            </div> : <p className="transcript-text">{transcript || 'No speech was recognized in this clip.'}</p>}
          </section>}
        </div>

        <aside className="guide-column">
          <div className="guide-card">
            <div className="guide-top"><span className="guide-index">01</span><span className="guide-tag">QUICK GUIDE</span></div>
            <h2>Get a clearer read.</h2>
            <p className="guide-intro">A few small things help the model understand what it sees.</p>
            <ol className="tips-list">
              <li><span className="tip-number">1</span><div><strong>Face the camera</strong><p>Keep your full face visible and centered.</p></div></li>
              <li><span className="tip-number">2</span><div><strong>Use good light</strong><p>Choose a bright spot; avoid strong backlight.</p></div></li>
              <li><span className="tip-number">3</span><div><strong>Speak naturally</strong><p>Short clips with clear mouth movement work best.</p></div></li>
            </ol>
            <div className="guide-foot"><span className="privacy-icon" aria-hidden="true">⌂</span><span>Processed locally on this computer. Video is removed after transcription.</span></div>
          </div>

          <div className="model-card">
            <div className="model-orbit" aria-hidden="true"><span /><span /><span /><b>EN</b></div>
            <div><span className="model-label">CURRENT MODEL</span><strong>English · LRS3</strong><span className="model-detail">Visual speech recognition</span></div>
            <span className="model-badge">VSR</span>
          </div>
        </aside>
      </section>
      </> : <section className="creators-page" aria-labelledby="creators-title">
        <div className="intro creators-intro">
          <div className="eyebrow"><span className="eyebrow-line" /> THE PEOPLE BEHIND THE PROJECT</div>
          <h1 id="creators-title">Meet the <span>creators.</span></h1>
          <p className="intro-copy">The team behind LipReading and the work that brings visible speech to text.</p>
        </div>
        <div className="advisor-profile-row">
          <article className="creator-card advisor-creator-card">
            <div className="profile-avatar avatar-female" role="img" aria-label="Animated female profile illustration">
              <span className="avatar-orbit orbit-a" /><span className="avatar-orbit orbit-b" />
              <span className="avatar-silhouette"><i className="avatar-head" /><i className="avatar-shoulders" /></span>
            </div>
            <div className="creator-info">
              <div className="creator-label-row"><span className="creator-role">PROJECT GUIDE</span></div>
              <h2>Dr. Kavitha H.</h2>
              <p>Associate Professor, Department of ISE<br />SIT, Tumakuru</p>
            </div>
          </article>
        </div>
        <div className="creator-grid">
          {creators.map((creator) => <article className="creator-card" key={creator.id}>
            <div className={`profile-avatar avatar-${creator.gender}`} role="img" aria-label={`Animated ${creator.gender} profile illustration`}>
              <span className="avatar-orbit orbit-a" /><span className="avatar-orbit orbit-b" />
              <span className="avatar-silhouette"><i className="avatar-head" /><i className="avatar-shoulders" /></span>
            </div>
            <div className="creator-info">
              <div className="creator-label-row"><span className="creator-role">MEMBER</span></div>
              <h2>{creator.name}</h2>
              <p>{creator.id}</p>
            </div>
          </article>)}
        </div>
      </section>}

      <footer className="page-footer">
        <span>LipReading <span className="footer-dot">·</span> English visual speech</span>
        <span>Team and guide credits in the Creators tab</span>
      </footer>
    </main>
  )
}

export default App

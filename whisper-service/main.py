
from fastapi import FastAPI, UploadFile, File, HTTPException
from faster_whisper import WhisperModel
import tempfile
import os

app = FastAPI(title="SpeechSync Faster-Whisper API")

model = None

@app.on_event("startup")
def load_model():
    global model
    model = WhisperModel(
        "base",
        device="cpu",
        compute_type="int8"
    )

@app.get("/")
def home():
    return {"message": "SpeechSync Whisper API is running"}

@app.get("/health")
def health():
    return {
        "status": "healthy" if model else "loading",
        "service": "faster-whisper"
    }

@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):

    if not file.filename:
        raise HTTPException(400, "Audio filename required")

    suffix = os.path.splitext(file.filename)[1] or ".wav"
    path = None

    try:
        with tempfile.NamedTemporaryFile(
            suffix=suffix, delete=False
        ) as temp:
            temp.write(await file.read())
            path = temp.name

        segments, info = model.transcribe(
            path,
            beam_size=5
        )

        results = [
            {
                "start": s.start,
                "end": s.end,
                "text": s.text
            }
            for s in segments
        ]

        return {
            "language": info.language,
            "segments": results,
            "text": " ".join(
                s["text"] for s in results
            )
        }

    except Exception as e:
        raise HTTPException(500, str(e))

    finally:
        if path and os.path.exists(path):
            os.remove(path)

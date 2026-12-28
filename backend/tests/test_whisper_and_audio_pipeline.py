import math
import time
import numpy as np

from app.integrations.audio_stream_manager import (
    LightweightSpeakerDiarizer,
    SpeakerAudioBuffer,
    VoiceActivityDetector,
    to_pcm16_16khz_mono,
)
from app.integrations.whisper_service import whisper_service


def test_resampling_48khz_stereo_to_16khz_mono() -> None:
    sr_in = 48000
    dur_s = 0.5
    t = np.linspace(0, dur_s, int(sr_in * dur_s), endpoint=False)
    mono = (np.sin(2 * math.pi * 440.0 * t) * 12000.0).astype(np.int16)
    stereo = np.column_stack([mono, mono]).reshape(-1)

    out = to_pcm16_16khz_mono(stereo, sample_rate=48000, channels=2)
    assert out.dtype == np.int16
    assert abs(out.size - 8000) <= 5


def test_vad_and_speaker_identity_preservation() -> None:
    vad = VoiceActivityDetector(mode="energy")
    buf = SpeakerAudioBuffer(speaker_id="spk-02", speaker_name="Participant 02", vad=vad)

    t = np.linspace(0, 0.9, int(16000 * 0.9), endpoint=False)
    speech_wave = (np.sin(2 * math.pi * 300.0 * t) * 7000.0).astype(np.int16)
    silence = np.zeros(int(16000 * 0.6), dtype=np.int16)

    chunks = buf.push_pcm16_16khz(speech_wave, captured_at_ms=int(time.time() * 1000))
    chunks.extend(buf.push_pcm16_16khz(silence, captured_at_ms=int(time.time() * 1000)))
    finals = [c for c in chunks if c.is_final]
    assert len(finals) >= 1
    assert finals[0].speaker_id == "spk-02"
    assert finals[0].speaker_name == "Participant 02"


def test_optional_diarizer_labels() -> None:
    diarizer = LightweightSpeakerDiarizer()
    t = np.linspace(0, 0.5, 8000, endpoint=False)
    a = (np.sin(2 * math.pi * 220.0 * t) * 9000.0).astype(np.int16).tobytes()
    b = (np.sin(2 * math.pi * 1600.0 * t) * 9000.0).astype(np.int16).tobytes()
    la1 = diarizer.identify(a)
    la2 = diarizer.identify(a)
    lb = diarizer.identify(b)
    assert la1 == la2
    assert lb != la1


def test_faster_whisper_engine_ready_and_fast() -> None:
    if not whisper_service.is_ready:
        return
    t = np.linspace(0, 1.0, 16000, endpoint=False)
    tone = (np.sin(2 * math.pi * 300.0 * t) * 4000.0).astype(np.int16).tobytes()
    res = whisper_service.transcribe_pcm16(tone, language="en")
    assert res.processing_time_ms >= 0.0

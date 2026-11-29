"""
Generates the narration clips for the 60-second cut (demo/video/vo/*.wav) with Kokoro-82M (Apache-2.0),
ONNX build (fastrtc/kokoro-onnx, MIT). Voice: af_heart (the highest-graded Kokoro voice).

    python -m venv .tts && . .tts/bin/activate && pip install kokoro-onnx==0.4.9 soundfile huggingface_hub
    python demo/video/tts.py            # downloads the model from Hugging Face on first run (~350 MB)

To use your own voice instead, record each line below as vo/<key>.wav (same keys) and re-run build60.sh.
If a line's length changes a lot, adjust the start times in build60.sh and the timeline T in scene60.html.
"""
import json, os
import soundfile as sf
from huggingface_hub import hf_hub_download
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
LINES = [
    ("intro", "This is Compintel."),
    ("problem", "Every AI feature you ship runs on a model you rent. The bill keeps growing, the model changes without asking, and your data trains a model you'll never keep."),
    ("solution", "Compintel turns your AI traffic into a model you own."),
    ("code", "Change one line. Keep your SDK."),
    ("d1", "Every request becomes a trace, redacted at the gateway."),
    ("d2", "Your traffic becomes an eval."),
    ("d3", "We fine-tune a small open model on it,"),
    ("d4", "route production to it, with a safe fallback,"),
    ("d5", "turn every failure into a correction,"),
    ("d6", "and ship a new version only when it beats the last one."),
    ("d7", "The weights are yours."),
    ("results", "On real models, our fine-tuned four billion parameter model scored ninety-nine percent. A hosted API model scored forty-nine. Synthetic data, so a best case."),
    ("close", "Compintel. Own your intelligence."),
]

if __name__ == "__main__":
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    model = hf_hub_download("fastrtc/kokoro-onnx", "kokoro-v1.0.onnx")
    voices = hf_hub_download("fastrtc/kokoro-onnx", "voices-v1.0.bin")
    k = Kokoro(model, voices)
    out = {}
    os.makedirs(os.path.join(HERE, "vo"), exist_ok=True)
    for key, text in LINES:
        samples, sr = k.create(text, voice="af_heart", speed=1.08, lang="en-us")
        sf.write(os.path.join(HERE, "vo", f"{key}.wav"), samples, sr)
        out[key] = round(len(samples) / sr, 3)
        print(key, out[key])
    json.dump(out, open(os.path.join(HERE, "vo", "durations.json"), "w"), indent=1)

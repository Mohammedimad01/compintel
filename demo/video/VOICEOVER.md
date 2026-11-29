# Compintel pitch videos

| File | Length | Audio | Built by |
|---|---|---|---|
| `compintel-pitch-60s.mp4` | **0:54** | Narration (Kokoro-82M, voice `af_heart`, synthetic) + subtle transition sounds | `bash demo/video/build60.sh` (scene60.html) |
| `compintel-pitch.mp4` | 1:50 | None (record your own, script below) | `node demo/video/render.cjs` (scene.html) |

The 54-second cut's narration is a synthetic voice (open-source Kokoro, Apache-2.0). To swap in your own voice,
record the 13 lines in `tts.py` as `vo/<key>.wav` and re-run `build60.sh`.

---

## Long version (1:50): voice-over script

Video: `compintel-pitch.mp4`, 1920×1080, 30 fps, 1:50, no audio track. Record this in your own voice: a founder
talking reads as genuine; synthetic narration reads as AI. Speak at a relaxed pace (about 2.5 words per second).
Each block below fits its time window.

| Time | On screen | Say |
|---|---|---|
| 0:00 to 0:07 | Logo reveal, "Own your intelligence." | "This is Compintel. We help companies own their intelligence." |
| 0:07 to 0:19 | "Every AI feature you ship runs on a model you rent." | "Every AI feature you ship runs on a model you rent. Your bill grows with every request, the model changes when your provider decides, and your data improves a model you'll never keep." |
| 0:19 to 0:31 | The loop diagram | "Compintel turns your AI traffic into a model you own. One loop: capture, evaluate, train, gate, route and improve, running on your own traffic." |
| 0:31 to 0:39 | Code: base_url highlighted | "Adoption is one line. Keep your OpenAI SDK, change the base URL, and your users notice nothing." |
| 0:39 to 0:48 | Demo: Run, traces, redacted trace | "Every request becomes a trace. Emails and phone numbers are redacted at the gateway, before anything is stored." |
| 0:48 to 0:57 | Eval set, frontier vs base | "From that traffic we build an eval: three hundred real tickets, with the frontier model and a small open model scored side by side." |
| 0:57 to 1:06 | Scoreboard, dashboard | "Then we fine-tune the small model on your data, with every eval item held out. Version one goes into production, with automatic fallback to the frontier model." |
| 1:06 to 1:16 | Failure inbox, eval gate, Export click | "When it gets something wrong, your team's corrections become training data. Version two ships only because it beat version one on the same eval, and the weights are yours to export." |
| 1:16 to 1:26 | Carry forward, savings | "When a better base model arrives, you rerun the same data and the same eval. And you always see the cost, the quality and the break-even point." |
| 1:26 to 1:39 | Results bars | "We tested this on real models. A four-billion-parameter model we fine-tuned scored ninety-nine percent on held-out tickets. A hosted API model scored forty-nine. The data is synthetic, so that's a best case. Real customer traffic is next." |
| 1:39 to 1:50 | Logo, URL | "Compintel. Own your intelligence. We're looking for design partners with one high-volume AI workflow." |

## Add the narration to the video

Record one take (phone voice memo is fine, in a quiet room), export as `voiceover.m4a`, then:

```bash
ffmpeg -i demo/video/compintel-pitch.mp4 -i voiceover.m4a -c:v copy -c:a aac -b:a 192k -shortest compintel-pitch-voiced.mp4
```

Any editor (iMovie, CapCut, DaVinci Resolve) also works: drop the MP4 and your recording on the timeline and
line them up with the times above.

## Honesty notes (keep these true when editing)

- Product footage is the real app, recorded from the demo workspace. The demo's scores are from simulated
  models, and the video labels them on screen ("Demo workspace: synthetic tickets, simulated models").
- The 99.0% / 49.3% / 19.3% results are real model runs (docs/M0_RESULTS.md) on synthetic data. Say "best case".

## Re-rendering

```bash
node demo/video/capture.cjs demo/video/shots      # needs the app running on :3210 (npm run build && npx next start -p 3210)
node demo/video/render.cjs                         # writes demo/video/compintel-pitch.mp4
node demo/video/render.cjs out.mp4 --stills 4,30   # preview frames
```

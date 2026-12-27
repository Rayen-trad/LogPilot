# LogPilot demo video

`out/logpilot-demo-v2.mp4` is the film (5:01): a 56 s promo (`Promo`), then the full demo (`Full`). Edited in code with [Remotion](https://www.remotion.dev).

- **Change the text, zooms or cuts:** `src/Promo.tsx`, `src/Full.tsx`. Live preview: `npm run studio`.
- **Voice:** ElevenLabs "George", text and acting directions in `voice.py`. `python voice.py` shows the cost, `python voice.py go` records only what changed (needs `ELEVENLABS_API_KEY`), shortens the pauses and writes the timing to `src/voice.json`. The cuts follow that timing, so render again afterwards.
- **Render:** `sh render.sh` (whole film), `sh render.sh Promo` (promo only).
- **Film again:** `docker compose up -d`, wait 15 minutes, then `node record/takes.mjs normal outage copilot summary clear` (also `kibana`, `fault`), then `node record/lib.mjs <take...>` to encode.
- **Music:** made by `record/music.py`, no samples, no licence needed.

The footage is the real platform on Dec 27, 2026. Speeded-up parts carry a label. The numbers come from `evaluation/results/`.
Recordings, audio and renders are git-ignored; they stay on this PC only.

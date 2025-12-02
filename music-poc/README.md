# Music Insights POC

A lightweight browser POC built on Essentia.js and the existing demos in this repo. It estimates:

- Genre (via MusiCNN autotagging)
- Tempo & BPM (Percival BPM Estimator)
- Energy (soft/medium/loud heuristic from RMS)
- Mood (happy/sad/relaxed/aggressive using binary MusiCNN models)
- Gender/vocals (male/female/instrumental from autotagging vocal tags)
- Ballad (heuristic: BPM ≤ 85 and mood ∈ {sad, relaxed})
- Language (placeholder: unknown; hook available for server-side LID)

## Quick Start

This POC is now self‑contained. You can serve either the repo root or the `music-poc/` folder directly.

Option A: Serve the repo root (works):

```bash
# macOS zsh — run from the repo root (contains autotagging-rt/, mood-classifiers/, music-poc/)
cd "/Users/barttynior/Desktop/PERSONAL/WORK/essentia.js tool"
python3 -m http.server 8080

# then open the POC
open "http://localhost:8080/music-poc/"
```

Option B: Serve just the `music-poc/` folder (also works):

```bash
cd "/Users/barttynior/Desktop/PERSONAL/WORK/essentia.js tool/music-poc"
python3 -m http.server 8080
open "http://localhost:8080/"
```

VS Code Live Server also works from either root.

## How It Works

- Uses `autotagging-rt/src/lib/essentia-wasm.module.js` and TF.js `3.5.0`.
- Feature extraction via `EssentiaTFInputExtractor`:
  - MusiCNN features for autotagging and mood models.
- Models:
  - Autotagging: `autotagging-rt/data/msd-musicnn-1/model.json` (50 tags)
  - Mood: `mood-classifiers/models/mood_*-musicnn-msd-2/model.json`
- Tempo: `PercivalBpmEstimator` at 16 kHz mono.
- Energy: mean RMS → soft/medium/loud.

## Language Detection (Optional)

This POC doesn’t do on-device language detection. To add it:

- Add a small server that transcribes a short snippet (e.g., Whisper/Vosk), then run language-ID on the transcript. Return a language code to the page.
- Wire the page to call your endpoint and display the language.

## Caveats

- Genre/mood/gender are model-based estimates and can be noisy for short clips.
- Tempo may be unstable on highly rhythmic or very sparse material.
- Energy thresholds are heuristic and not loudness-normalized.

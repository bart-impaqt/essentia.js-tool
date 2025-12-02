// -------------------------------------------------------------
// Imports / Globals
// -------------------------------------------------------------
let EssentiaWASM;
let EssentiaTFInputExtractor;
let TensorflowMusiCNN;

import { LanguageDetector } from "./languageDetector.js";
let languageDetector = new LanguageDetector();

// -------------------------------------------------------------
// Tag / Model Metadata
// -------------------------------------------------------------
const TAGS = [
  "rock",
  "pop",
  "alternative",
  "indie",
  "electronic",
  "female vocalists",
  "dance",
  "2000s",
  "alternative rock",
  "jazz",
  "beautiful",
  "metal",
  "chillout",
  "male vocalists",
  "classic rock",
  "soul",
  "indie rock",
  "mellow",
  "electronica",
  "80s",
  "folk",
  "90s",
  "chill",
  "instrumental",
  "punk",
  "oldies",
  "blues",
  "hard rock",
  "ambient",
  "acoustic",
  "experimental",
  "female vocalist",
  "guitar",
  "hip-hop",
  "70s",
  "party",
  "country",
  "easy listening",
  "sexy",
  "catchy",
  "funk",
  "electro",
  "heavy metal",
  "progressive rock",
  "60s",
  "rnb",
  "indie pop",
  "sad",
  "house",
  "happy",
];

const MUSICNN_MODEL_URL = "./models/autotagging/msd-musicnn-1/model.json";

const MOOD_MODELS = {
  mood_happy: "./models/mood/mood_happy-musicnn-msd-2/model.json",
  mood_sad: "./models/mood/mood_sad-musicnn-msd-2/model.json",
  mood_relaxed: "./models/mood/mood_relaxed-musicnn-msd-2/model.json",
  mood_aggressive: "./models/mood/mood_aggressive-musicnn-msd-2/model.json",
};

const GENRE_SET = new Set([
  "rock",
  "pop",
  "electronic",
  "jazz",
  "metal",
  "folk",
  "punk",
  "blues",
  "hip-hop",
  "country",
  "house",
  "electro",
  "funk",
  "rnb",
  "indie pop",
  "ambient",
]);

// -------------------------------------------------------------
// DOM Helpers
// -------------------------------------------------------------
const el = (sel) => document.querySelector(sel);
const resultsList = () => el("#results-list");
const setStatus = (txt) => (el("#status").textContent = txt);

let wasmModule = null;
let essentia = null;

function addResult(label, value, muted = false) {
  const li = document.createElement("li");

  const l = document.createElement("span");
  l.className = "label";
  l.textContent = label;

  const v = document.createElement("span");
  v.className = "value" + (muted ? " muted" : "");
  v.textContent = value;

  li.appendChild(l);
  li.appendChild(v);
  resultsList().appendChild(li);
}

// -------------------------------------------------------------
// Initialisation
// -------------------------------------------------------------
async function init() {
  const drop = el("#drop-area");
  const input = el("#file-input");

  // Allow MULTIPLE files:
  input.setAttribute("multiple", "multiple");

  ["click"].forEach((evt) => drop.addEventListener(evt, () => input.click()));

  drop.addEventListener("dragover", (e) => e.preventDefault());

  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    handleFiles(e.dataTransfer.files);
  });

  input.addEventListener("change", () => handleFiles(input.files));

  // Load Essentia
  setStatus("Loading Essentia…");

  const [wasmMod, modelMod] = await Promise.all([
    import("../vendor/essentia-wasm.module.js"),
    import("../vendor/essentia.js-model.es.js"),
  ]);

  EssentiaWASM = wasmMod.default || wasmMod.EssentiaWASM;
  EssentiaTFInputExtractor = modelMod.EssentiaTFInputExtractor;
  TensorflowMusiCNN = modelMod.TensorflowMusiCNN;

  wasmModule =
    typeof EssentiaWASM === "function" ? await EssentiaWASM() : EssentiaWASM;

  essentia = new wasmModule.EssentiaJS(false);
  essentia.arrayToVector = wasmModule.arrayToVector;

  // Load Whisper model
  setStatus("Loading Whisper model (for language detection)…");

  await languageDetector.load((p) => {
    const pct = Math.round(p.progress);
    setStatus(`Loading Whisper model… ${pct}%`);
  });

  setStatus("Ready. Drop audio files.");
}

function clearResults() {
  resultsList().innerHTML = "";
}

// -------------------------------------------------------------
// MusicMaster Mappings
// -------------------------------------------------------------
function mapGenreToMM(genre) {
  if (!genre) return "";

  switch (genre) {
    case "electronic":
    case "house":
    case "electro":
      return "D";
    case "funk":
      return "F";
    case "jazz":
      return "J";
    case "latin":
    case "reggaeton":
    case "salsa":
      return "L";
    case "pop":
    case "indie pop":
      return "P";
    case "rock":
    case "alternative":
      return "R";
    case "soul":
    case "rnb":
      return "S";
    case "hip-hop":
      return "r";
    case "ambient":
    case "chill":
    case "chillout":
    case "mellow":
      return "l";
    case "disco":
      return "d";
    case "kids":
      return "K";
    case "country":
    case "blues":
    case "folk":
      return "P";
    default:
      return "";
  }
}

function mapTempoToMM(bpm) {
  if (!bpm) return "MM";
  if (bpm <= 60) return "SS";
  if (bpm <= 119) return "MM";
  return "FF";
}

function mapGenderToMM(g) {
  switch (g) {
    case "male":
      return "M";
    case "female":
      return "F";
    case "instrumental":
      return "I";
    case "mixed":
    case "male|female":
      return "D";
    default:
      return "";
  }
}

function mapMoodToMM(mood) {
  switch (mood) {
    case "sad":
      return 1;
    case "relaxed":
      return 2;
    case "aggressive":
      return 3;
    case "happy":
      return 5;
    default:
      return 3;
  }
}

function mapEnergyToMM(e) {
  switch (e) {
    case "soft":
      return "S";
    case "medium":
      return "M";
    case "loud":
      return "L";
    default:
      return "M";
  }
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0");
  const m = Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");

  return { long: `${h}:${m}:${s}`, short: `${m}:${s}` };
}

// -------------------------------------------------------------
// Filename Parsing
// -------------------------------------------------------------
function extractArtist(name) {
  return name.split(" - ")[0] ?? "";
}
function extractTitle(name) {
  return name.split(" - ")[1]?.replace(/\.[^/.]+$/, "") ?? "";
}

// -------------------------------------------------------------
// Batch Handler
// -------------------------------------------------------------
async function handleFiles(files) {
  if (!files || !files.length) return;

  clearResults();
  setStatus(`Processing ${files.length} track(s)…`);

  const results = [];

  for (const file of files) {
    const r = await analyzeOne(file);
    results.push(r);
  }

  // Download JSON
  downloadJSON(results);

  setStatus("Done.");
}

// -------------------------------------------------------------
// JSON Export
// -------------------------------------------------------------
function downloadJSON(data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "music_metadata.json";
  a.click();
  URL.revokeObjectURL(url);
}

// -------------------------------------------------------------
// Single Track Analyzer
// -------------------------------------------------------------
async function analyzeOne(file) {
  setStatus(`Decoding: ${file.name}`);

  const arrayBuffer = await file.arrayBuffer();
  const ctx = new AudioContext();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
  const durationSec = audioBuffer.duration;

  const artist = extractArtist(file.name);
  const title = extractTitle(file.name);

  try {
    // Downsample
    setStatus("Preprocessing…");
    const extractorForDS = new EssentiaTFInputExtractor(wasmModule, "musicnn");
    const samples = await extractorForDS.downsampleAudioBuffer(audioBuffer);
    extractorForDS.delete();

    // Tempo / Energy
    const tempo = estimateTempo(samples);
    const energy = estimateEnergy(samples);

    // Features
    setStatus("Extracting features…");
    const musicnnExtractor = new EssentiaTFInputExtractor(
      wasmModule,
      "musicnn"
    );
    const musicnnFeat = musicnnExtractor.computeFrameWise(samples);

    // Predict tags
    setStatus("Running MusiCNN…");
    const musicnn = new TensorflowMusiCNN(tf, MUSICNN_MODEL_URL);
    await musicnn.initialize();
    const tagPreds = await musicnn.predict(musicnnFeat, true);
    const tagScores = averageAcrossBatches(tagPreds);

    const { genre, moodTag, gender } = deriveFromTags(tagScores);

    // Dedicated mood models
    const moods = await inferMoods(samples);
    const mood = pickMood(moods, moodTag);

    const isBallad =
      tempo && tempo <= 85 && (mood === "sad" || mood === "relaxed");

    // Language
    setStatus("Detecting language…");
    const lang = await languageDetector.detect(samples, 16000);

    // Show UI results (last processed track)
    clearResults();
    addResult("File", file.name);
    addResult("Artist", artist);
    addResult("Title", title);
    addResult("Genre", genre || "unknown");
    addResult("BPM", tempo ? Math.round(tempo) : "unknown");
    addResult("MM Tempo", mapTempoToMM(tempo));
    addResult("Energy", energy);
    addResult("MM Energy", mapEnergyToMM(energy));
    addResult("Mood", mood || "unknown");
    addResult("MM Mood", mapMoodToMM(mood));
    addResult("Gender", gender);
    addResult("MM Gender", mapGenderToMM(gender));
    addResult("Ballad", isBallad ? "yes" : "no");
    addResult("Language", lang);

    musicnn.dispose();
    musicnnExtractor.delete();

    return {
      id: file.name,
      artist,
      title,
      duration: formatDuration(durationSec),
      bpm: tempo,
      tempoMM: mapTempoToMM(tempo),
      energy,
      energyMM: mapEnergyToMM(energy),
      genre,
      genreMM: mapGenreToMM(genre),
      mood,
      moodMM: mapMoodToMM(mood),
      gender,
      genderMM: mapGenderToMM(gender),
      ballad: isBallad,
      language: lang,
    };
  } catch (err) {
    console.error(err);
    return {
      id: file.name,
      error: err.message,
    };
  }
}

// -------------------------------------------------------------
// Audio Feature Functions
// -------------------------------------------------------------
function estimateTempo(samples) {
  try {
    const vec = essentia.arrayToVector(samples);
    const out = essentia.PercivalBpmEstimator(
      vec,
      1024,
      2048,
      128,
      128,
      210,
      50,
      16000
    );
    return out.bpm;
  } catch (e) {
    return null;
  }
}

function estimateEnergy(samples) {
  const hop = 1024;
  const frame = 2048;
  const frames = essentia.FrameGenerator(samples, frame, hop);

  let rmsVals = [];
  for (let i = 0; i < frames.size(); i++) {
    const r = essentia.RMS(frames.get(i));
    rmsVals.push(r.rms);
  }

  frames.delete();

  const meanRms = rmsVals.reduce((a, b) => a + b, 0) / (rmsVals.length || 1);

  if (meanRms < 0.03) return "soft";
  if (meanRms < 0.1) return "medium";
  return "loud";
}

function averageAcrossBatches(batched) {
  const batch = batched.length;
  const classes = batched[0].length;
  const sums = new Array(classes).fill(0);

  for (let i = 0; i < batch; i++) {
    for (let j = 0; j < classes; j++) sums[j] += batched[i][j];
  }

  const avg = sums.map((v) => v / batch);
  const scores = {};
  for (let i = 0; i < TAGS.length; i++) scores[TAGS[i]] = avg[i] || 0;
  return scores;
}

function deriveFromTags(scores) {
  let topGenre = null;
  let topVal = -1;

  for (const tag of GENRE_SET) {
    const v = scores[tag] ?? -1;
    if (v > topVal) {
      topVal = v;
      topGenre = tag;
    }
  }

  let moodTag = null;
  const moodMap = {
    happy: "happy",
    sad: "sad",
    chill: "relaxed",
    mellow: "relaxed",
  };

  let maxMood = -1;
  for (const t of Object.keys(moodMap)) {
    const v = scores[t] ?? -1;
    if (v > maxMood) {
      maxMood = v;
      moodTag = moodMap[t];
    }
  }

  const gender = detectVocalGender(scores);

  return { genre: topGenre, moodTag, gender };
}

function detectVocalGender(scores) {
  const maleScore = scores["male vocalists"] || 0;
  const femaleScore = Math.max(
    scores["female vocalists"] || 0,
    scores["female vocalist"] || 0
  );
  const instrumentalScore = scores["instrumental"] || 0;

  const maxTag = Math.max(maleScore, femaleScore, instrumentalScore);

  if (maxTag < 0.03) return "unknown";

  if (
    instrumentalScore === maxTag &&
    instrumentalScore > 0.04 &&
    instrumentalScore > maleScore * 1.5 &&
    instrumentalScore > femaleScore * 1.5
  ) {
    return "instrumental";
  }

  const hasMale = maleScore > 0.03;
  const hasFemale = femaleScore > 0.03;

  if (!hasMale && !hasFemale) {
    if (instrumentalScore > 0.03) return "instrumental";
    return "unknown";
  }

  if (hasMale && !hasFemale) return "male";
  if (hasFemale && !hasMale) return "female";

  const ratio = 1.15;
  if (maleScore >= femaleScore * ratio) return "male";
  if (femaleScore >= maleScore * ratio) return "female";

  return "mixed";
}

// -------------------------------------------------------------
function average2AcrossBatches(batched) {
  const batch = batched.length;
  const sums = [0, 0];
  for (let i = 0; i < batch; i++) {
    sums[0] += batched[i][0];
    sums[1] += batched[i][1];
  }
  return [sums[0] / batch, sums[1] / batch];
}

async function inferMoods(samples) {
  const extractor = new EssentiaTFInputExtractor(wasmModule, "musicnn");
  const feat = extractor.computeFrameWise(samples);
  const res = {};

  for (const [name, url] of Object.entries(MOOD_MODELS)) {
    const model = new TensorflowMusiCNN(tf, url);
    await model.initialize();

    const preds = await model.predict(feat, true);
    const avg = average2AcrossBatches(preds);

    const positiveIndex =
      name === "mood_sad" || name === "mood_relaxed" ? 1 : 0;

    res[name.replace("mood_", "")] = avg[positiveIndex];

    model.dispose();
  }

  extractor.delete();
  return res;
}

function pickMood(moods, tagHint) {
  let best = null;
  let val = -1;

  for (const [k, v] of Object.entries(moods)) {
    if (v > val) {
      val = v;
      best = k;
    }
  }

  return best || tagHint || null;
}

// -------------------------------------------------------------
window.addEventListener("load", init);
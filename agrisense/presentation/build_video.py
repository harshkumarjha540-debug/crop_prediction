"""Generate a narrated AgriSense interview explainer video.

Output:
  presentation/AgriSense_Interview_Explainer.mp4
  presentation/script.txt

Requirements already available in the project venv:
  Pillow, imageio-ffmpeg (bundled FFmpeg), Windows System.Speech voices
"""

from __future__ import annotations

import json
import subprocess
import wave
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "presentation"
SLIDES_DIR = OUT / "slides"
AUDIO_DIR = OUT / "audio"
VIDEO = OUT / "AgriSense_Interview_Explainer.mp4"
SCRIPT_TXT = OUT / "script.txt"

WIDTH, HEIGHT = 1920, 1080
FONT_REG = Path("C:/Windows/Fonts/segoeui.ttf")
FONT_BOLD = Path("C:/Windows/Fonts/segoeuib.ttf")
FONT_INDIC = Path("C:/Windows/Fonts/Nirmala.ttc")

CREAM = "#F7F4EC"
FOREST = "#173F31"
FOREST_2 = "#245C46"
CLAY = "#C96F4A"
TEXT = "#183A2E"
MUTED = "#60756C"
WHITE = "#FFFDF7"
PALE = "#E7EDE5"

SLIDES = [
    {
        "style": "cover",
        "kicker": "HACKATHON INTERVIEW EXPLAINER",
        "title": "AgriSense",
        "subtitle": "Evidence-first crop decision support",
        "chips": ["Real trained model", "8 routes", "6 languages", "Local + cited guidance"],
        "narration": (
            "Good morning. I am presenting AgriSense, an evidence-first crop decision support website "
            "built for farmers and for technical evaluation. It combines a real trained machine learning "
            "classifier with location-based crop information, cited fertilizer guidance, and full "
            "six-language support. The key idea is simple: the system should not just give an answer; "
            "it should show what evidence supports that answer, and it should refuse to give a confident "
            "answer when the evidence is weak."
        ),
    },
    {
        "kicker": "01 · THE PROBLEM",
        "title": "Why we built it",
        "bullets": [
            "Generic tools return one crop without context or uncertainty.",
            "Farmers need local, seasonal and language-aware information.",
            "A model probability must not be presented as field proof.",
            "Fertilizer advice needs units, sources and clear limits.",
        ],
        "narration": (
            "Most generic crop recommendation tools take a few numbers and return one crop name. That is not "
            "enough for a real farmer or for a serious project review. A farmer also needs to know what is "
            "commonly grown in the district, which season it applies to, whether the soil report units are "
            "correct, and what published source supports a fertilizer dose. AgriSense separates these three "
            "things clearly: a model prediction, official local crop statistics, and published agronomy guidance."
        ),
    },
    {
        "kicker": "02 · WHAT WAS BUILT",
        "title": "A complete, working system",
        "bullets": [
            "8 user-facing routes, including 3 new farmer tools.",
            "11 read-only API endpoints with typed request schemas.",
            "React + TypeScript frontend and FastAPI backend.",
            "Reproducible training pipeline with saved artifacts.",
        ],
        "narration": (
            "The website has eight user-facing routes. The original five evidence pages are preserved: "
            "dashboard, classifier, importance, robustness and guidance. Around them we added location "
            "search, fertilizer guidance and a plain-language help page. The backend exposes eleven read-only "
            "endpoints, including health, metadata, metrics, prediction, explanations, robustness, location "
            "search, district crops, weather and fertilizer guidance. Nothing is generated on the fly for show; "
            "every number comes from a saved artifact, a documented rule, or a cited data source."
        ),
    },
    {
        "kicker": "03 · DATA AND MODEL",
        "title": "Real data, real evaluation",
        "bullets": [
            "2,200 rows · 22 balanced crops · 7 input features.",
            "60/20/20 stratified split with quality checks.",
            "7-model comparison, GridSearchCV and sigmoid calibration.",
            "Held-out test macro F1: 0.9931.",
        ],
        "chips": ["2,200 rows", "22 crops", "7 inputs", "0.9931 macro F1"],
        "narration": (
            "The dataset contains two thousand two hundred balanced rows covering twenty-two crops and seven "
            "inputs: nitrogen, phosphorus, potassium, temperature, humidity, pH and rainfall. We verified "
            "missing values, duplicates and conflicting labels before splitting the data into training, "
            "validation and held-out test sets. Seven classifiers were compared using cross-validation, the "
            "best configuration was tuned, and probabilities were sigmoid-calibrated. The final held-out test "
            "macro F1 is zero point nine nine three one. These are dataset results, not field trial proof."
        ),
    },
    {
        "kicker": "04 · TRUST",
        "title": "Confidence with clear limits",
        "bullets": [
            "Probability gate: minimum 0.30.",
            "Top-two margin gate: minimum 0.05.",
            "Support gate: at least 2 neighbours, conflict at most 0.70.",
            "Stability gate: minimum 0.60 retention under small changes.",
        ],
        "narration": (
            "A high probability alone is never enough. A recommendation is shown only when five validation-selected "
            "gates pass: calibrated probability at least zero point three, top-two margin at least zero point zero "
            "five, at least two similar training neighbours, neighbour conflict no higher than zero point seven, "
            "and small-change stability at least zero point six. If any severe gate fails, the site says, "
            "Insufficient evidence for a confident recommendation. The crop name and confidence are withheld, and "
            "ranked outputs are marked as untrusted model signals."
        ),
    },
    {
        "kicker": "05 · ACCESSIBILITY",
        "title": "Six languages, entered values kept",
        "bullets": [
            "English, हिन्दी, बंगाला, मराठी, తెలుగు, தமிழ்.",
            "Each language shown in its own script.",
            "Selection persists after refresh.",
            "Desktop header and mobile compact selector + drawer.",
        ],
        "chips": ["English", "हिन्दी", "বাংলা", "मराठी", "తెలుగు", "தமிழ்"],
        "indic_chips": True,
        "narration": (
            "The language selector supports English, Hindi, Bengali, Marathi, Telugu and Tamil. Each language is "
            "shown in its own script, so a user can recognise it immediately. The selection is stored locally and "
            "survives a refresh. When the language changes, all entered values remain in the form; only the words "
            "change. On desktop the selector sits in the header with full navigation. On mobile it becomes a compact "
            "selector beside a slide-out menu, so the same tools remain usable on a phone."
        ),
    },
    {
        "kicker": "06 · LOCATION TOOL",
        "title": "Find crops by area",
        "bullets": [
            "Search by 6-digit PIN, village, town, district or state.",
            "Ambiguous matches are listed for confirmation.",
            "Choose Kharif, Rabi or Summer before viewing crops.",
            "Results labelled “Commonly grown here”, with source and area share.",
        ],
        "narration": (
            "On the location page, a farmer can type a six-digit P-I-N code, a village, town, district or state. "
            "The app resolves it using an offline postal index containing more than thirteen thousand places and "
            "eighteen thousand P-I-N records. If a name matches several districts, all candidates are shown for "
            "confirmation rather than silently choosing one. After selecting a district and season, the page shows "
            "crops that are commonly grown there, with the reported area share and the official source. These "
            "results are explicitly labelled as local statistics, not classifier predictions."
        ),
    },
    {
        "kicker": "07 · DATA INTEGRITY",
        "title": "The correct district, every time",
        "bullets": [
            "Postal LGD code is the API key.",
            "Official crop dataset uses a different district numbering system.",
            "Joined by normalized state + district name.",
            "652 districts have crop rows; the rest report missing data honestly.",
        ],
        "narration": (
            "One important engineering fix was the district join. The official crop dataset uses a district code "
            "that is different from the postal Local Government Directory code. Using the wrong code would return "
            "another district's crops. We now join the two datasets by normalized state and district name, then key "
            "the API by the true L-G-D code. Six hundred fifty-two districts have crop rows. For a valid P-I-N with "
            "no crop row, the site still shows the matched district and state, then clearly reports that crop data "
            "is unavailable."
        ),
    },
    {
        "kicker": "08 · FERTILIZER TOOL",
        "title": "Cited fertilizer guidance",
        "bullets": [
            "Inputs: crop, stage, location, soil N/P/K, pH and weather timing.",
            "Soil nutrients must use explicit kg/ha lab units.",
            "TNAU and ICAR sources shown beside each recommendation.",
            "Rate only when crop, region, units and inputs are supported.",
        ],
        "narration": (
            "The fertilizer page combines crop, growth stage, location, soil-test nitrogen, phosphorus and potassium "
            "in kilograms per hectare, pH, and weather timing. Soil values must carry explicit lab units; the model's "
            "nutrient-scale inputs are not accepted here. Recommendations come from curated TNAU and ICAR rules, and "
            "every note carries publisher, title, URL and what it was used for. A numeric dose appears only when the "
            "published guidance covers that crop, region and unit. Otherwise the tool withholds the rate and lists "
            "exactly what the user should check next."
        ),
    },
    {
        "kicker": "09 · WEATHER BOUNDARY",
        "title": "Weather is timing context only",
        "bullets": [
            "Keyless Open-Meteo geocoding and forecast.",
            "Source and observation date always displayed.",
            "30-minute cache to respect rate limits.",
            "Never inserted into the model's rainfall field.",
        ],
        "narration": (
            "Weather is used carefully. The optional lookup uses keyless Open-Meteo geocoding and forecast data, shows "
            "the source and observation date, and is cached for thirty minutes to respect rate limits. It is used "
            "only to time fertilizer application. It is never passed into the classifier's rainfall field, because "
            "the source dataset does not document the rainfall measurement period. If geocoding is ambiguous or the "
            "service is unavailable, the form asks the user to enter weather manually."
        ),
    },
    {
        "kicker": "10 · EVIDENCE PAGES",
        "title": "Evidence, not decoration",
        "bullets": [
            "Dashboard combines result, gates and validation context.",
            "Importance uses a saved repeated permutation ranking.",
            "Robustness runs bounded perturbation and boundary checks.",
            "Guidance explains abstention rules in plain language.",
        ],
        "narration": (
            "The evidence pages are not decorative charts. The dashboard combines the current prediction, input "
            "ranges, decision gates and held-out validation context. The importance page uses a saved repeated "
            "permutation ranking from the validation partition, and a separate local sensitivity control for one "
            "entered row. The robustness page runs bounded perturbations, boundary values and missing-input checks, "
            "and labels retention as hypothetical sensitivity, not accuracy. The guidance page explains every "
            "abstention rule in plain language."
        ),
    },
    {
        "kicker": "11 · HELP AND DEMO",
        "title": "One guided user flow",
        "bullets": [
            "Help linked in main navigation and beside forms.",
            "Translated into all six languages.",
            "Covers language, PIN search, soil report, results and fertilizer.",
            "Explains the labelled example and low-confidence behavior.",
        ],
        "narration": (
            "The help page is linked in the main navigation and beside the forms. It is translated into all six "
            "languages and covers language switching, P-I-N search, reading a soil report, interpreting a crop result, "
            "using fertilizer guidance, one labelled example, and what happens when confidence is low. For a live "
            "demo, I would switch language, classify a dataset example, search P-I-N 517001 for Chittoor crops, enter "
            "a rice soil test in kilograms per hectare, then show an unsupported crop where the rate is withheld."
        ),
    },
    {
        "kicker": "12 · LIMITATIONS",
        "title": "Honest about boundaries",
        "bullets": [
            "Dataset labels are not field trials, yield or profit.",
            "Commonly grown crops describe reported area, not field suitability.",
            "Weather is short-range context, not a seasonal forecast.",
            "Fertilizer rates are published blanket doses, not prescriptions.",
        ],
        "narration": (
            "We are also explicit about limits. The classifier learns historical dataset labels, not field trials, "
            "yield or profit. Commonly grown crops describe reported area, not suitability for a specific field. "
            "Weather is short-range timing context, not a seasonal forecast. Fertilizer rates are published blanket "
            "doses, not soil-test-adjusted prescriptions. These boundaries are written into the interface and the "
            "documentation, rather than hidden in a disclaimer."
        ),
    },
    {
        "style": "closing",
        "kicker": "13 · CLOSING",
        "title": "Why AgriSense is different",
        "bullets": [
            "Prediction, local statistics and agronomy guidance stay separate.",
            "Unsupported answers are withheld with exact next steps.",
            "Six languages, mobile-ready, offline data and no API keys.",
            "69 backend tests, 30 frontend tests, passing production build.",
        ],
        "narration": (
            "What makes AgriSense different is not a single algorithm. It is the discipline around the answer. Model "
            "predictions, official local crop statistics and published fertilizer rules are kept separate and "
            "labelled. Unsupported answers are withheld with clear next steps instead of guessing. Six Indian "
            "languages, mobile layouts, offline data and keyless weather make it practical to demonstrate. The project "
            "is reproducible, tested and documented, with sixty-nine backend tests, thirty frontend tests and a "
            "passing production build. Thank you."
        ),
    },
]


def font(path: Path, size: int, indic: bool = False):
    if indic:
        return ImageFont.truetype(str(path), size, index=0)
    return ImageFont.truetype(str(path), size)


def wrap(draw: ImageDraw.ImageDraw, text: str, fnt, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        trial = f"{current} {word}".strip()
        if draw.textbbox((0, 0), trial, font=fnt)[2] <= max_width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def rounded(draw, box, radius, fill, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def draw_logo(draw, x: int, y: int, dark: bool = False):
    bg = FOREST if dark else FOREST
    leaf = PALE if dark else WHITE
    rounded(draw, (x, y, x + 58, y + 58), 16, bg)
    draw.ellipse((x + 15, y + 13, x + 45, y + 39), fill=leaf)
    draw.line((x + 18, y + 36, x + 40, y + 19), fill=bg, width=3)


def make_slide(slide: dict, index: int) -> Path:
    style = slide.get("style", "light")
    dark = style in {"cover", "closing"}
    bg = FOREST if dark else CREAM
    fg = WHITE if dark else TEXT
    muted = "#B9D0C4" if dark else MUTED
    img = Image.new("RGB", (WIDTH, HEIGHT), bg)
    d = ImageDraw.Draw(img)

    # Decorative background shapes
    if dark:
        d.ellipse((WIDTH - 420, -220, WIDTH + 170, 370), fill=FOREST_2)
        d.ellipse((WIDTH - 300, 690, WIDTH + 220, 1210), fill="#1B4D3A")
    else:
        d.ellipse((WIDTH - 300, -220, WIDTH + 140, 220), fill="#E9EDE3")
        d.rectangle((0, 0, 18, HEIGHT), fill=FOREST)

    draw_logo(d, 82, 70, dark=dark)
    d.text((156, 80), "AgriSense", font=font(FONT_BOLD, 26), fill=fg)
    d.text((156, 112), "Evidence-first crop decision support", font=font(FONT_REG, 18), fill=muted)

    if style == "cover":
        d.text((120, 300), "AgriSense", font=font(FONT_BOLD, 116), fill=WHITE)
        d.text((126, 430), "Evidence-first crop decision support", font=font(FONT_REG, 48), fill="#D7E7DE")
        d.text((126, 510), "Real ML · Local crops · Cited fertilizer guidance · Six languages", font=font(FONT_REG, 26), fill="#B9D0C4")
        x = 126
        for chip in slide["chips"]:
            w = int(d.textbbox((0, 0), chip, font=font(FONT_REG, 22))[2]) + 54
            rounded(d, (x, 610, x + w, 668), 28, "#245C46", outline="#3D745E", width=2)
            d.text((x + 27, 624), chip, font=font(FONT_REG, 22), fill=WHITE)
            x += w + 18
        d.text((126, 930), "Hackathon interview walkthrough", font=font(FONT_BOLD, 24), fill="#D7E7DE")
    elif style == "closing":
        d.text((120, 260), slide["kicker"], font=font(FONT_BOLD, 24), fill="#D7A17F")
        d.text((120, 320), slide["title"], font=font(FONT_BOLD, 78), fill=WHITE)
        y = 470
        for bullet in slide["bullets"]:
            d.ellipse((124, y + 12, 142, y + 30), fill=CLAY)
            lines = wrap(d, bullet, font(FONT_REG, 34), 1450)
            for line in lines:
                d.text((174, y), line, font=font(FONT_REG, 34), fill=WHITE)
                y += 50
            y += 26
        rounded(d, (120, 850, 1150, 910), 30, "#245C46", outline="#3D745E", width=2)
        d.text((150, 865), "Thank you · Questions welcome", font=font(FONT_BOLD, 26), fill=WHITE)
    else:
        d.text((120, 205), slide["kicker"], font=font(FONT_BOLD, 24), fill=CLAY)
        d.text((120, 250), slide["title"], font=font(FONT_BOLD, 64), fill=fg)
        d.line((120, 350, 1800, 350), fill="#C7D4CC" if not dark else "#3D745E", width=2)

        y = 400
        for bullet in slide["bullets"]:
            d.ellipse((124, y + 12, 142, y + 30), fill=CLAY)
            fnt = font(FONT_REG, 36)
            lines = wrap(d, bullet, fnt, 1500)
            for line in lines:
                d.text((174, y), line, font=fnt, fill=fg)
                y += 52
            y += 28

        if "chips" in slide:
            x = 124
            for chip in slide["chips"]:
                fnt = font(FONT_INDIC, 24, indic=True) if slide.get("indic_chips") else font(FONT_REG, 22)
                w = int(d.textbbox((0, 0), chip, font=fnt)[2]) + 48
                rounded(d, (x, max(y + 10, 820), x + w, max(y + 66, 876)), 28, WHITE, outline="#C7D4CC", width=2)
                d.text((x + 24, max(y + 22, 832)), chip, font=fnt, fill=FOREST)
                x += w + 14

    d.text((120, HEIGHT - 66), f"AgriSense · {index:02d} / {len(SLIDES)}", font=font(FONT_REG, 20), fill=muted)

    path = SLIDES_DIR / f"slide_{index:02d}.png"
    img.save(path, "PNG")
    return path


def synthesize_wav(index: int, text: str) -> Path:
    text_path = AUDIO_DIR / f"narration_{index:02d}.txt"
    wav_path = AUDIO_DIR / f"narration_{index:02d}.wav"
    text_path.write_text(text, encoding="utf-8")
    escaped_text = str(text_path).replace("'", "''")
    escaped_wav = str(wav_path).replace("'", "''")
    ps = f"""
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Zira Desktop')
$s.Rate = 3
$s.Volume = 100
$s.SetOutputToWaveFile('{escaped_wav}')
$s.Speak((Get-Content -Raw '{escaped_text}'))
$s.Dispose()
"""
    subprocess.run(["powershell.exe", "-NoProfile", "-Command", ps], check=True)
    return wav_path


def combine_audio(wavs: list[Path], durations: list[float], padding: float = 0.5) -> tuple[Path, int]:
    params = None
    chunks: list[bytes] = []
    for wav_path, duration in zip(wavs, durations):
        with wave.open(str(wav_path), "rb") as w:
            if params is None:
                params = (w.getnchannels(), w.getsampwidth(), w.getframerate())
            else:
                assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == params
            frames = w.readframes(w.getnframes())
            chunks.append(frames)
            silence_frames = int(w.getframerate() * max(0.0, duration - w.getnframes() / w.getframerate()))
            chunks.append(b"\x00" * (silence_frames * params[0] * params[1]))
    assert params is not None
    combined = AUDIO_DIR / "narration_full.wav"
    with wave.open(str(combined), "wb") as out:
        out.setnchannels(params[0])
        out.setsampwidth(params[1])
        out.setframerate(params[2])
        out.writeframes(b"".join(chunks))
    return combined, params[2]


def main() -> None:
    OUT.mkdir(exist_ok=True)
    SLIDES_DIR.mkdir(exist_ok=True)
    AUDIO_DIR.mkdir(exist_ok=True)

    SCRIPT_TXT.write_text(
        "\n\n".join(f"Slide {i:02d} — {s.get('title', s['kicker'])}\n\n{s['narration']}" for i, s in enumerate(SLIDES, 1)),
        encoding="utf-8",
    )

    slide_paths: list[Path] = []
    wav_paths: list[Path] = []
    durations: list[float] = []
    for i, slide in enumerate(SLIDES, 1):
        slide_paths.append(make_slide(slide, i))
        wav = synthesize_wav(i, slide["narration"])
        wav_paths.append(wav)
        with wave.open(str(wav), "rb") as w:
            durations.append(w.getnframes() / w.getframerate() + 0.5)

    audio, _ = combine_audio(wav_paths, durations)

    concat_path = OUT / "slides.txt"
    lines: list[str] = []
    for path, duration in zip(slide_paths, durations):
        lines.append(f"file '{path}'")
        lines.append(f"duration {duration:.3f}")
    lines.append(f"file '{slide_paths[-1]}'")
    concat_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    import imageio_ffmpeg

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    silent = OUT / "video_only.mp4"
    subprocess.run(
        [
            ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", str(concat_path),
            "-fps_mode", "vfr", "-pix_fmt", "yuv420p", "-c:v", "libx264",
            "-preset", "medium", "-crf", "20", str(silent),
        ],
        check=True,
    )
    subprocess.run(
        [
            ffmpeg, "-y", "-i", str(silent), "-i", str(audio),
            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", str(VIDEO),
        ],
        check=True,
    )

    manifest = {
        "video": str(VIDEO),
        "script": str(SCRIPT_TXT),
        "slides": len(SLIDES),
        "duration_seconds": round(sum(durations), 1),
        "slide_durations": [round(d, 2) for d in durations],
    }
    (OUT / "video_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()

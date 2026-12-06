"""Generate a two-voice AgriSense mock-interview video.

Interviewer voice: Microsoft David Desktop
Candidate voice: Microsoft Zira Desktop
Both voices use a slower-than-normal System.Speech rate so the answers are easier
to follow during interview preparation.

Output:
  presentation/AgriSense_Mock_Interview.mp4
  presentation/interview_script.txt
  presentation/interview_manifest.json
"""

from __future__ import annotations

import json
import subprocess
import wave
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "presentation"
SLIDES_DIR = OUT / "interview_slides"
AUDIO_DIR = OUT / "interview_audio"
VIDEO = OUT / "AgriSense_Mock_Interview.mp4"
TRANSCRIPT = OUT / "interview_script.txt"
MANIFEST = OUT / "interview_manifest.json"

WIDTH, HEIGHT = 1920, 1080
FONT_REG = Path("C:/Windows/Fonts/segoeui.ttf")
FONT_BOLD = Path("C:/Windows/Fonts/segoeuib.ttf")
FONT_CODE = Path("C:/Windows/Fonts/consola.ttf")

CREAM = "#F7F4EC"
FOREST = "#173F31"
FOREST_2 = "#245C46"
CLAY = "#C96F4A"
TEXT = "#183A2E"
MUTED = "#60756C"
WHITE = "#FFFDF7"
PALE = "#E7EDE5"
LIGHT_CLAY = "#F6E7DE"

INTERVIEWER_VOICE = "Microsoft David Desktop"
CANDIDATE_VOICE = "Microsoft Zira Desktop"
SPEECH_RATE = -1
QUESTION_GAP = 0.55
ANSWER_GAP = 0.85

SEGMENTS = [
    {
        "style": "cover",
        "voice": "interviewer",
        "question": """Welcome to this mock interview for the AgriSense project. I will play the interviewer and ask questions a hackathon judging panel could realistically ask, including follow-ups designed to test whether the answers are backed by evidence. After each question, the candidate answer is given in a different voice. The pace is deliberately slower than the previous video so every point is easy to follow.""",
        "answer": "",
        "bullets": [],
    },
    {
        "style": "qa",
        "tag": "OPENING",
        "question": """Start with the sixty second version. What exactly did you build, and why should a judge care about it?""",
        "answer": """We built AgriSense, an evidence-first crop decision support website. It has eight user-facing routes and eleven backend endpoints. A trained classifier suggests a crop from seven numerical inputs, but that answer is accepted only after probability, margin, neighbor support, conflict and stability gates pass. Around that model we added PIN-based local crop search, cited fertilizer guidance, weather timing, six-language support and a Help page. A judge should care because the project does not stop at a prediction. It separates model output, official local crop statistics and published agronomy guidance, then labels each one and withholds unsupported answers.""",
        "bullets": [
            "Eight routes, eleven APIs and a real trained classifier.",
            "Model output, local statistics and agronomy guidance stay separate.",
            "Unsupported answers are withheld instead of guessed.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Every team claims they used real machine learning. Prove this is real. Why should I believe a macro F one score of zero point nine nine three on only two thousand two hundred rows is not just data leakage?""",
        "answer": """The model is a calibrated classifier saved in an inference bundle, and runtime metadata is read from that bundle rather than from a decorative metadata file. The dataset has two thousand two hundred rows, twenty-two balanced crops and seven features. Before modelling we checked missing values, duplicates and conflicting labels. We used a stratified sixty twenty twenty split, compared seven classifiers with cross-validation, tuned the best configuration with GridSearchCV and applied sigmoid calibration. The held-out test macro F one is zero point nine nine three one four three, and test accuracy is zero point nine nine three one eight two. Preprocessing and tuning were fit on training or validation partitions; the held-out test set was used for final reporting. Global importance comes from validation-time repeated permutation, not the test set. I would still call this a dataset result, not field-proof performance.""",
        "bullets": [
            "2,200 rows, 22 balanced crops, seven documented input fields.",
            "Stratified 60/20/20 split; held-out test used only for final metrics.",
            "Macro F1 0.993143, accuracy 0.993182, with dataset-level caveat.",
        ],
    },
    {
        "style": "qa",
        "tag": "TECHNICAL",
        "question": """Why did you calibrate probabilities? Why was predicting with a raw classifier probability not good enough?""",
        "answer": """A raw classifier score is not always a true confidence. Tree ensembles can be overconfident or underconfident, and our downstream logic depends on a probability threshold. Sigmoid calibration maps the score closer to an observed frequency, so a probability of zero point eight is more meaningful as a confidence signal. Calibration does not change the model's labels; it changes how scores are interpreted. Because we also use margin, neighbor support and stability gates, calibration makes the first gate interpretable rather than arbitrary. In a safety-sensitive farm tool, a confidence number that is not calibrated could make an unsupported answer look trustworthy.""",
        "bullets": [
            "Calibration aligns scores with observed confidence.",
            "The probability gate becomes interpretable.",
            "It does not replace the other four safety gates.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """You have five gates. Is that not over-engineering? How do I know those thresholds were not tuned until they looked good?""",
        "answer": """Each gate covers a different failure mode, so one score cannot replace them. Probability asks whether the classifier is confident. Margin asks whether the top crop is clearly ahead of the second. Neighbor support asks whether the input resembles known training cases. Neighbor conflict asks whether similar cases disagree. Stability asks whether a small change flips the answer. The thresholds were selected using validation evidence and then frozen in the application; they were not tuned on the held-out test set. The result is a deliberate trade-off: coverage is zero point nine five six eight, and accepted error is about zero point zero zero four seven five. We prefer slightly lower coverage to a confident but unsupported recommendation.""",
        "bullets": [
            "Probability, margin, support, conflict and stability cover different risks.",
            "Thresholds: 0.30, 0.05, 2 neighbors, 0.70 conflict, 0.60 stability.",
            "Coverage 0.9568; accepted error about 0.00475.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Give me a concrete failure case. Suppose the probability is zero point nine eight, but neighbor conflict is zero point nine. Would you still show the crop?""",
        "answer": """No. A high probability by itself is not sufficient. The maximum allowed neighbor conflict is zero point seven, so a conflict of zero point nine fails a severe gate. The interface says there is insufficient evidence for a confident recommendation. The crop name and confidence value are withheld, and any ranked outputs are clearly marked as untrusted model signals. That behavior is important because a model can be confident on a point that is unlike its training data or surrounded by contradictory examples. The safe answer is to ask the user to check the input values rather than display a misleading crop name.""",
        "bullets": [
            "0.98 probability cannot override a 0.90 conflict value.",
            "Crop name and confidence are withheld.",
            "Ranked outputs are labelled untrusted model signals.",
        ],
    },
    {
        "style": "qa",
        "tag": "SAFETY",
        "question": """Your classifier takes N, P and K. Are those the same as the N, P and K values on a real soil laboratory report?""",
        "answer": """No, and we are explicit about that. The classifier's N, P and K fields use the scale of the source dataset, whose units are not documented in that dataset. They are model inputs, not verified laboratory soil-test values. The fertilizer tool uses a different contract: soil N, P and K must be entered with explicit kilograms per hectare units. We do not silently convert between the two and we do not accept the model's nutrient scale as a fertilizer soil test. This separation prevents a dangerous category error where a dataset-scale number is mistaken for an agronomic dose input.""",
        "bullets": [
            "Model N/P/K: dataset nutrient scale, undocumented units.",
            "Fertilizer N/P/K: explicit kilograms per hectare lab values.",
            "No silent conversion between the two scales.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Where do fertilizer rates come from, and why do you support only a few crop and region combinations? Would a language model not be easier?""",
        "answer": """The rates come from curated TNAU and ICAR published guidance. Each recommendation note carries publisher, title, URL and what the source was used for. We support rice in Tamil Nadu, ragi in Tamil Nadu, wheat at national level and maize at national level because those are the combinations with units and rules we could defend from the cited sources. A generic language model could produce fluent but unverifiable doses, which is unsafe. We would rather withhold a dose for an unsupported crop or region and list exact next steps than invent a number that looks authoritative. The tool is decision support, not a prescription.""",
        "bullets": [
            "Curated TNAU and ICAR rules, with citations shown in the UI.",
            "Supported: rice and ragi in Tamil Nadu; wheat and maize nationally.",
            "Unsupported cases withhold numeric doses and list next steps.",
        ],
    },
    {
        "style": "qa",
        "tag": "PRODUCT",
        "question": """If a user asks for fertilizer guidance for an unsupported crop or region, what exactly do they see?""",
        "answer": """They do not see a numeric dose. The page states that published guidance is not available for that crop, region and input set. It then lists practical next steps: confirm the crop and region, obtain a soil test in kilograms per hectare, confirm the growth stage, check the cited source list and consult a local extension officer if needed. Weather timing may still be shown where available, but it is not converted into a fertilizer rate. That behavior is intentional because a blank or withheld dose is more honest than a made-up recommendation.""",
        "bullets": [
            "No numeric dose for unsupported combinations.",
            "Exact next steps are listed instead.",
            "Weather timing stays separate from the dose decision.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """You use Open-Meteo weather data. Why not feed forecast rainfall directly into the model's rainfall field and make the prediction more current?""",
        "answer": """Because that would be a silent domain shift. The training dataset does not document the rainfall measurement period or scale, while Open-Meteo gives a short-range forecast. Combining them could make the model more current in appearance but less valid in meaning. We use weather only to time fertilizer application, and we display the source and observation date every time. The endpoint is keyless, cached for thirty minutes to respect rate limits, and the data is free for non-commercial use under Creative Commons Attribution 4.0. If geocoding is ambiguous or the service is unavailable, the form asks the user to enter weather manually.""",
        "bullets": [
            "Dataset rainfall period and scale are undocumented.",
            "Forecast weather is used only for fertilizer timing.",
            "Source, date and fallback behavior are displayed.",
        ],
    },
    {
        "style": "qa",
        "tag": "LOCATION",
        "question": """Walk me through the location search pipeline from a six digit P-I-N code to crop names.""",
        "answer": """A user can enter a six digit P-I-N code, village, town, district or state. We resolve it against an offline postal index containing more than thirteen thousand places and eighteen thousand P-I-N records. If a name matches multiple districts, all candidates are shown for confirmation. The matched postal place gives us a Local Government Directory district code. We then join to official DES and UPAG district-season crop area statistics by normalized state and district name. After the user selects Kharif, Rabi or Summer, the page shows crops commonly grown in that district with reported area share and source. These are labelled local statistics, not classifier predictions.""",
        "bullets": [
            "Offline postal lookup: 13,653 places and 18,839 P-I-Ns.",
            "Ambiguous names require user confirmation.",
            "Crops are labelled 'Commonly grown here', not model predictions.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """The UPAG district code is not the postal L-G-D code. How do you prove you did not return another district's crops?""",
        "answer": """We fixed that by not joining on the UPAG district code at all. The API is keyed by the postal L-G-D code from the matched address. The crop data is joined on normalized state plus district name. Six hundred fifty-two crop districts matched successfully, and ninety-nine unmatched UPAG names were excluded rather than force-fitted. We added a regression test using P-I-N 517001, which resolves to Chittoor and returns Chittoor crop rows. If a valid P-I-N has no crop row, the site shows the district and state and reports that crop data is unavailable. We prefer an explicit gap to a wrong-district guess.""",
        "bullets": [
            "Join by normalized state + district name, not mismatched codes.",
            "652 crop districts matched; 99 unmatched names excluded.",
            "Regression test: P-I-N 517001 resolves to Chittoor crops.",
        ],
    },
    {
        "style": "qa",
        "tag": "EDGE CASE",
        "question": """If I enter P-I-N 110001, what should the application show, and why is that case important?""",
        "answer": """P-I-N 110001 resolves to New Delhi. There is no matching UPAG crop-area row for that district in our joined dataset. The application still shows the matched district and state, then clearly states that commonly grown crop data is unavailable. It does not invent crops and it does not fall back to a neighboring district. That case is important because it proves the system can be honest about missing data. A weaker implementation might show a plausible but unsupported list, which would damage trust.""",
        "bullets": [
            "110001 resolves to New Delhi.",
            "No crop row is reported explicitly.",
            "No invented or neighboring-district fallback.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Suppose the classifier recommends crop A, but local statistics say crop B is commonly grown there. Which one should the farmer trust?""",
        "answer": """They answer different questions, so we do not collapse one into the other. The classifier uses the entered numerical inputs and learned historical dataset labels. Commonly grown crops describe reported area in a district and season. Neither one proves suitability for a specific field. The interface keeps both visible with their labels and sources. The farmer should verify the soil report, season, irrigation, market access and local advice. Our responsibility is to prevent category mistakes, not to silently override an official statistic with a model output or the other way around.""",
        "bullets": [
            "Model prediction and local crop area answer different questions.",
            "Both are shown with labels and sources.",
            "Neither is a field-suitability guarantee.",
        ],
    },
    {
        "style": "qa",
        "tag": "UX AND I18N",
        "question": """Why six languages, and how do you ensure translations do not drift away from the code?""",
        "answer": """The UI supports English, Hindi, Bengali, Marathi, Telugu and Tamil. Each language is shown in its own script, the selection persists after refresh, and entered values stay in the form when the language changes. On mobile, a compact selector and drawer keep every tool reachable. For translation coverage we audited literal keys, code keys and dynamic strings, and all three audits reported zero missing entries. Numbers, units and source names are kept unchanged across languages so that switching language changes words, not the meaning of the data.""",
        "bullets": [
            "Six languages with native-script labels and persisted selection.",
            "Language change preserves all entered values.",
            "Audits: zero missing literal, code and dynamic strings.",
        ],
    },
    {
        "style": "qa",
        "tag": "FARMER ADOPTION",
        "question": """Why should a farmer use this website? Most farmers do not know how to use a phone or websites. How will you tackle that reality?""",
        "answer": """I would first accept the constraint. Many farmers are not comfortable with websites, and pretending otherwise would be a weak answer. The direct user can be the farmer, but it can also be a family member, a rural youth, a farmer producer organisation, an input dealer or an extension worker at a Krishi Vigyan Kendra. The reason any of them would use it is that it turns scattered information into one structured answer: what is commonly grown in this district, what a soil test means in kilograms per hectare, which published fertilizer rule applies, what the evidence is and when the system refuses to answer. For low digital literacy we designed six Indian languages in native script, step-by-step Help, a familiar six digit P-I-N search, no login and mobile layouts. Entered values are preserved when the language changes. But I would not stop there. In the next phase I would pilot this in assisted mode at a kiosk or with an extension worker, add audio prompts and printable or shareable summaries, and measure task completion, time taken and errors with real farmers. We would not claim field impact without that pilot. The website proves the decision logic today; the assisted model is how we make it reachable tomorrow.""",
        "bullets": [
            "Do not assume every farmer will self-serve; support assisted use.",
            "Six scripts, P-I-N search, no login and step-by-step Help reduce friction.",
            "Next: kiosk or extension-worker pilot, audio prompts and shareable summaries.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Your importance page gives a global feature ranking, and the classifier page has a one-row sensitivity control. Are these not contradictory?""",
        "answer": """They are complementary, not contradictory. The global ranking is a saved repeated permutation importance result computed on the validation partition. It asks which features mattered across many cases. The one-row sensitivity control performs finite perturbation on the entered row and asks which features changed that particular answer. A feature can be globally important but flat for one input, and a locally sensitive feature can be low in the global ranking. We do not claim causality in either view. The important design choice is that the two are labelled separately so a judge or farmer knows what each result means.""",
        "bullets": [
            "Global: saved repeated permutation importance on validation data.",
            "Local: finite perturbation of one entered row.",
            "Different scopes; neither is presented as causal proof.",
        ],
    },
    {
        "style": "qa",
        "tag": "MODEL EVIDENCE",
        "question": """What does the robustness suite actually test, and what does it not prove?""",
        "answer": """It runs bounded perturbations around the entered row, boundary values and missing-input checks. The goal is to see whether the recommendation survives small realistic changes and whether missing or extreme values are handled honestly. Retention is labelled as hypothetical sensitivity, not accuracy. Accuracy requires ground-truth field outcomes, which this project does not have. The suite is useful because it can expose brittle decisions that a single probability value would hide, but it must not be oversold as validation of real-world agronomy.""",
        "bullets": [
            "Bounded perturbation, boundary values and missing inputs.",
            "Retention is sensitivity, not accuracy.",
            "No field ground truth is claimed.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Can a careless user or an attacker break your APIs? What validation and testing did you actually do?""",
        "answer": """The backend uses FastAPI typed request schemas, so malformed requests are rejected before reaching model logic. The endpoints are read-only; there is no public write endpoint and no uploaded soil report storage. Tests cover missing fields, unsupported crop and region cases, invalid units, ambiguous location matches, valid PINs with no crop row and low-confidence abstention. We ran sixty-nine backend tests and thirty frontend tests, and the production build passed. Honest gaps remain: application-level authentication and aggressive rate limiting are not production-hardened, and container execution was not verified because the Docker CLI was unavailable locally.""",
        "bullets": [
            "Typed schemas and read-only endpoints reduce misuse.",
            "69 backend tests, 30 frontend tests, passing build.",
            "No claim of full production hardening or verified containers.",
        ],
    },
    {
        "style": "qa",
        "tag": "PRIVACY",
        "question": """What user data do you collect or store?""",
        "answer": """There are no accounts and no database of submitted farm values. Form inputs are used to answer the request. Postal and crop data are bundled offline, so a location search does not need to send the PIN to a third party. Weather geocoding is the only optional external call; when a user asks for weather timing, a location string is sent to Open-Meteo and the source is displayed. We do not ask users to upload soil reports. If this were deployed publicly, we would still add a clear privacy notice and controlled logging policy before collecting any analytics.""",
        "bullets": [
            "No accounts and no stored farm-input database.",
            "Postal and crop lookup are offline.",
            "Weather geocoding is optional and source is shown.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Docker files exist, but you could not run Docker locally. How can you call this deployment ready?""",
        "answer": """I would not call it publicly deployed or fully verified in containers. Dockerfiles, Compose configuration and an nginx proxy were prepared, but the Docker CLI was unavailable, so container builds were not smoke-tested. What we did verify is the local development path: FastAPI on port eight thousand, Vite on port five one seven three, the frontend environment variable, all tests and the production build. The next deployment step is to build the images in CI, run container smoke tests and check the proxy configuration. Being precise about what was and was not verified is part of the project's honesty.""",
        "bullets": [
            "Docker artifacts exist but were not built locally.",
            "Local app, APIs, tests and build were verified.",
            "Next step: CI container build and smoke tests.",
        ],
    },
    {
        "style": "qa",
        "tag": "DEMO",
        "question": """Walk me through the exact demo you would show in the interview. Keep it practical. """,
        "answer": """I would start on the dashboard and switch language to show that values remain in the form. Then I would classify one labelled dataset example and show the final result with its gates. Next I would open the location page and search P-I-N 517001 to show Chittoor crops with area share and source. I would then search P-I-N 110001 to show New Delhi with no crop row, proving missing data is reported. After that I would open fertilizer guidance for rice in Tamil Nadu with soil N, P and K in kilograms per hectare, show the citation and weather timing, and finally choose an unsupported crop to show that the dose is withheld with next steps. That sequence demonstrates both capability and restraint.""",
        "bullets": [
            "Switch language, classify example and show gates.",
            "517001 shows Chittoor; 110001 shows honest missing crop data.",
            "Supported fertilizer dose then unsupported withheld dose.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """What is the biggest scientific limitation of this project? Do not give me a polished marketing answer.""",
        "answer": """The biggest limitation is that the classifier learns historical dataset labels, not field trials, yield or profit. The dataset is balanced and curated, and we do not have real farm outcome data to validate the recommendation in the field. Commonly grown crops describe reported area, not field suitability. Fertilizer rates are published blanket doses, not soil-test-adjusted prescriptions. Weather is short-range timing context, not a seasonal forecast. So the honest claim is decision support with transparent evidence and abstention, not an agronomic guarantee. That limitation is written into the interface and documentation rather than hidden in a disclaimer.""",
        "bullets": [
            "Dataset labels are not field trials, yield or profit.",
            "Common crops reflect area, not field suitability.",
            "Fertilizer and weather guidance are bounded context only.",
        ],
    },
    {
        "style": "qa",
        "tag": "ROADMAP",
        "question": """If I gave your team two more weeks, what would you improve first?""",
        "answer": """First I would complete container smoke tests and add CI so the deployment claim is fully verified. Second I would expand the fertilizer rule set only where a citable source defines the crop, region, growth stage and units. Third I would ask an agronomy expert to review the language and safety boundaries. I would also add a soil-report unit checker, monitoring for failed weather calls, a more thorough location-matching review for the ninety-nine unmatched UPAG names, and a lightweight offline-first mobile experience. The roadmap is deliberately about evidence and reliability before adding more features.""",
        "bullets": [
            "CI and verified container smoke tests first.",
            "Expand cited agronomy rules with expert review.",
            "Improve units, location coverage and mobile reliability.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """Prove your personal contribution. If I ask what you personally built, I do not want to hear that the team did everything.""",
        "answer": """I would answer with specifics, not a generic claim. I would point to the exact files I owned, show the tests I wrote for that behavior and explain one design decision I defended. For example, if I owned the district integrity layer, I would open the data build script, show the state-and-name join, explain why the UPAG code was not used as the L-G-D key, and run the P-I-N 517001 regression test. If I owned the frontend, I would show the language persistence and the form-value preservation path. The key is to connect every claimed contribution to code, a test or a demonstrable behavior.""",
        "bullets": [
            "Name exact files and behaviors you personally owned.",
            "Show a test or regression proof for that work.",
            "Explain one design decision and why it was chosen.",
        ],
    },
    {
        "style": "qa",
        "tag": "CODE WALKTHROUGH",
        "question": """Show me the code. If I ask how you implemented a particular feature, how do you demonstrate it without wasting time?""",
        "answer": """I use a four-step pattern: locate the file, name the function, explain the decision, then prove it with a test or a live call. For the P-I-N to district crop lookup, I open scripts slash build underscore geo underscore data dot py and point to normalize key and postal codes by name. I explain that the U-P-A-G district code is not the postal L-G-D code, so the join uses normalized state plus district name and skips ambiguous or unmatched names. Then I open backend slash app slash geo dot py and show district crops keying the summary by district L-G-D and returning the label commonly grown here with a note that this is not a model prediction. Finally I run the regression test that searches P-I-N 517001, asserts Chittoor, and checks that the crop response carries the same L-G-D code. I do not paste a whole file; I show the smallest relevant block. That turns a claim into evidence in under a minute.""",
        "bullets": [
            "Locate file and function, explain the decision, prove it with a test.",
            "Example: P-I-N 517001 resolves to Chittoor with matching L-G-D code.",
            "Show the state plus district name join, not mismatched numeric codes.",
        ],
        "code": """# scripts/build_geo_data.py
def normalize_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value).casefold()).strip()
name_key = (state_key(str(row.state_name)), normalize_key(str(row.district_name)))
code = lgd_by_name.get(name_key)

# backend/app/geo.py
district = summary["districts"].get(str(int(district_lgd)))

# tests/test_farmer_tools.py
match = search(client, "517001").json()["matches"][0]
assert match["district"] == "Chittoor"
""",
    },
    {
        "style": "qa",
        "tag": "WINNING ARGUMENT",
        "question": """Why should AgriSense win over a simpler app that just predicts a crop from seven numbers?""",
        "answer": """A simpler app can produce an answer, but it cannot explain when that answer should not be trusted. AgriSense is built around boundaries. Model predictions, official local crop statistics and published fertilizer rules are kept separate and labelled. Five gates decide whether a recommendation is shown. Unsupported doses and missing crop data are reported instead of invented. Six languages, phone-friendly navigation, offline postal data and keyless weather make the tools usable in a live demo. Finally, the project is reproducible: saved artifacts, documented data flow, sixty-nine backend tests, thirty frontend tests and a passing build. The uniqueness is disciplined trust, not a larger algorithm.""",
        "bullets": [
            "Separates evidence types instead of blending them.",
            "Abstains with clear next steps when evidence is weak.",
            "Reproducible, tested, multilingual and demo-ready.",
        ],
    },
    {
        "style": "qa",
        "tag": "DIFFICULT FOLLOW-UP",
        "question": """If I delete the machine learning model, what is left? Are you just a database with a classifier attached?""",
        "answer": """Without the model, the location and fertilizer tools still provide useful, cited information, so the project is not only a classifier. But that is not the point. The model adds a numerical screening layer for entered soil and climate values, and the safety architecture controls when that layer is allowed to speak. The value is the controlled integration: a model where it helps, official statistics where they apply, published rules where they are supported, and abstention everywhere else. We are not claiming that the model alone is magic. We are claiming that the whole system is more trustworthy than any single source used carelessly.""",
        "bullets": [
            "Local and cited tools remain useful without ML.",
            "ML adds controlled numerical screening.",
            "The value is the safety architecture around all sources.",
        ],
    },
    {
        "style": "qa",
        "tag": "PANEL QUESTION",
        "question": """Do you have any questions for us as judges?""",
        "answer": """Yes. First, in a real deployment, would you prioritize field expert validation of the fertilizer rules or broader crop coverage? Second, do you see more value in a farmer-facing mobile experience or an extension-officer dashboard that can review the evidence behind each answer? Third, how important is it in this competition that a system refuses to answer when evidence is weak, even if that reduces headline coverage? Those questions would help us understand whether to invest next in agronomy depth, user workflow or trust policy.""",
        "bullets": [
            "Field expert validation or broader crop coverage first?",
            "Farmer mobile app or extension-officer review dashboard?",
            "How is abstention valued in the judging criteria?",
        ],
    },
    {
        "style": "closing",
        "voice": "candidate",
        "question": "",
        "answer": """Thank you. That is the end of this mock interview. The strongest way to present AgriSense is not to memorize every number, but to defend the boundaries: what the model knows, what local statistics report, what published fertilizer rules support and what the system refuses to claim. If you can explain those boundaries with code, tests and a live demo, you can handle the hard follow-up questions.""",
        "bullets": [
            "Defend boundaries with code, tests and demo evidence.",
            "Do not overclaim field suitability or prescriptions.",
            "Trust is the project's differentiator.",
        ],
    },
]


def font(path: Path, size: int):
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


def draw_logo(draw, x: int, y: int):
    rounded(draw, (x, y, x + 58, y + 58), 16, FOREST)
    draw.ellipse((x + 15, y + 13, x + 45, y + 39), fill=WHITE)
    draw.line((x + 18, y + 36, x + 40, y + 19), fill=FOREST, width=3)


def draw_header(draw, page: int, total: int):
    draw_logo(draw, 82, 64)
    draw.text((156, 74), "AgriSense", font=font(FONT_BOLD, 25), fill=FOREST)
    draw.text((156, 106), "Mock interview · Q&A", font=font(FONT_REG, 17), fill=MUTED)
    draw.text((120, HEIGHT - 62), f"AgriSense mock interview · {page:02d} / {total:02d}", font=font(FONT_REG, 19), fill=MUTED)


def make_cover(seg: dict, index: int, total: int) -> Path:
    img = Image.new("RGB", (WIDTH, HEIGHT), FOREST)
    d = ImageDraw.Draw(img)
    d.ellipse((WIDTH - 420, -220, WIDTH + 170, 370), fill=FOREST_2)
    d.ellipse((WIDTH - 300, 690, WIDTH + 220, 1210), fill="#1B4D3A")
    draw_logo(d, 82, 70)
    d.text((156, 80), "AgriSense", font=font(FONT_BOLD, 26), fill=WHITE)
    d.text((156, 112), "Evidence-first crop decision support", font=font(FONT_REG, 18), fill="#B9D0C4")

    d.text((120, 270), "MOCK TECHNICAL", font=font(FONT_BOLD, 30), fill="#D7A17F")
    d.text((120, 320), "INTERVIEW", font=font(FONT_BOLD, 104), fill=WHITE)
    d.text((126, 448), "Difficult questions · defensible answers · slower narration", font=font(FONT_REG, 31), fill="#D7E7DE")

    rounded(d, (126, 540, 1510, 606), 32, "#245C46", outline="#3D745E", width=2)
    d.text((158, 556), "Interviewer voice: David   |   Candidate voice: Zira", font=font(FONT_REG, 25), fill=WHITE)

    lines = wrap(d, seg["question"], font(FONT_REG, 27), 1500)
    y = 660
    for line in lines:
        d.text((126, y), line, font=font(FONT_REG, 27), fill="#D7E7DE")
        y += 40

    d.text((120, HEIGHT - 62), f"AgriSense mock interview · {index:02d} / {total:02d}", font=font(FONT_REG, 19), fill="#B9D0C4")
    path = SLIDES_DIR / f"interview_{index:02d}.png"
    img.save(path, "PNG")
    return path


def make_closing(seg: dict, index: int, total: int) -> Path:
    img = Image.new("RGB", (WIDTH, HEIGHT), FOREST)
    d = ImageDraw.Draw(img)
    d.ellipse((WIDTH - 420, -220, WIDTH + 170, 370), fill=FOREST_2)
    d.ellipse((WIDTH - 300, 690, WIDTH + 220, 1210), fill="#1B4D3A")
    draw_logo(d, 82, 70)
    d.text((156, 80), "AgriSense", font=font(FONT_BOLD, 26), fill=WHITE)
    d.text((156, 112), "Evidence-first crop decision support", font=font(FONT_REG, 18), fill="#B9D0C4")

    d.text((120, 250), "FINAL ADVICE", font=font(FONT_BOLD, 26), fill="#D7A17F")
    d.text((120, 300), "Defend the boundaries", font=font(FONT_BOLD, 70), fill=WHITE)

    y = 420
    for bullet in seg["bullets"]:
        d.ellipse((124, y + 12, 142, y + 30), fill=CLAY)
        for line in wrap(d, bullet, font(FONT_REG, 34), 1500):
            d.text((174, y), line, font=font(FONT_REG, 34), fill=WHITE)
            y += 50
        y += 28

    rounded(d, (120, 820, 1280, 884), 30, "#245C46", outline="#3D745E", width=2)
    d.text((150, 838), "Thank you · Questions welcome", font=font(FONT_BOLD, 26), fill=WHITE)
    d.text((120, HEIGHT - 62), f"AgriSense mock interview · {index:02d} / {total:02d}", font=font(FONT_REG, 19), fill="#B9D0C4")
    path = SLIDES_DIR / f"interview_{index:02d}.png"
    img.save(path, "PNG")
    return path


def make_qa_slide(seg: dict, index: int, total: int) -> Path:
    img = Image.new("RGB", (WIDTH, HEIGHT), CREAM)
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 18, HEIGHT), fill=FOREST)
    d.ellipse((WIDTH - 300, -220, WIDTH + 140, 220), fill="#E9EDE3")
    draw_header(d, index, total)

    tag = seg.get("tag", "QUESTION")
    d.text((120, 184), tag, font=font(FONT_BOLD, 22), fill=CLAY)

    q_lines = wrap(d, seg["question"], font(FONT_REG, 31), 1570)
    q_height = 60 + len(q_lines) * 43
    rounded(d, (112, 224, 1784, 224 + q_height), 26, LIGHT_CLAY, outline="#E0BFA9", width=2)
    d.text((142, 248), "INTERVIEWER  ·  David", font=font(FONT_BOLD, 19), fill=CLAY)
    qy = 282
    for line in q_lines:
        d.text((142, qy), line, font=font(FONT_REG, 31), fill=TEXT)
        qy += 43

    ay = 224 + q_height + 34
    d.text((120, ay), "CANDIDATE  ·  Zira", font=font(FONT_BOLD, 19), fill=FOREST)
    ay += 42

    if seg.get("code"):
        d.text((120, ay), "CODE TO SHOW", font=font(FONT_BOLD, 19), fill=CLAY)
        ay += 40
        code_lines = seg["code"].rstrip().splitlines()
        code_font = font(FONT_CODE, 19)
        code_height = 38 + len(code_lines) * 27
        rounded(d, (112, ay, 1784, ay + code_height), 20, "#102A22", outline="#2D5848", width=2)
        cy = ay + 18
        for line in code_lines:
            d.text((142, cy), line, font=code_font, fill="#DDEBE3")
            cy += 27
    else:
        bullet_font = font(FONT_REG, 27)
        for bullet in seg["bullets"]:
            d.ellipse((124, ay + 11, 140, ay + 27), fill=CLAY)
            lines = wrap(d, bullet, bullet_font, 1560)
            for line in lines:
                d.text((166, ay), line, font=bullet_font, fill=FOREST)
                ay += 36
            ay += 14

    path = SLIDES_DIR / f"interview_{index:02d}.png"
    img.save(path, "PNG")
    return path


def synthesize(index: int, kind: str, voice_name: str, text: str) -> Path:
    txt_path = AUDIO_DIR / f"interview_{index:02d}_{kind}.txt"
    wav_path = AUDIO_DIR / f"interview_{index:02d}_{kind}.wav"
    txt_path.write_text(text, encoding="utf-8")
    escaped_txt = str(txt_path).replace("'", "''")
    escaped_wav = str(wav_path).replace("'", "''")
    ps = f"""
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('{voice_name}')
$s.Rate = {SPEECH_RATE}
$s.Volume = 100
$s.SetOutputToWaveFile('{escaped_wav}')
$s.Speak((Get-Content -Raw -Encoding UTF8 '{escaped_txt}'))
$s.Dispose()
"""
    subprocess.run(["powershell.exe", "-NoProfile", "-Command", ps], check=True)
    return wav_path


def wav_duration(path: Path) -> float:
    with wave.open(str(path), "rb") as w:
        return w.getnframes() / w.getframerate()


def append_wav(chunks: list[bytes], path: Path, hold_duration: float, params) -> None:
    with wave.open(str(path), "rb") as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == params
        frames = w.readframes(w.getnframes())
        audio_duration = w.getnframes() / w.getframerate()
    chunks.append(frames)
    channels, sample_width, rate = params
    silence_frames = int(rate * max(0.0, hold_duration - audio_duration))
    chunks.append(b"\x00" * (silence_frames * channels * sample_width))


def main() -> None:
    OUT.mkdir(exist_ok=True)
    SLIDES_DIR.mkdir(exist_ok=True)
    AUDIO_DIR.mkdir(exist_ok=True)

    transcript_blocks = []
    audio_chunks: list[bytes] = []
    slide_paths: list[Path] = []
    slide_durations: list[float] = []
    params = None

    for index, seg in enumerate(SEGMENTS, 1):
        style = seg.get("style", "qa")

        if style == "cover":
            slide_path = make_cover(seg, index, len(SEGMENTS))
            q_wav = synthesize(index, "question", INTERVIEWER_VOICE, seg["question"])
            q_dur = wav_duration(q_wav) + 1.0
            holds = [("q", q_wav, q_dur)]
            transcript_blocks.append(
                f"SLIDE {index:02d} - INTERVIEW\n\nINTERVIEWER (David): {seg['question']}"
            )
        elif style == "closing":
            slide_path = make_closing(seg, index, len(SEGMENTS))
            a_wav = synthesize(index, "answer", CANDIDATE_VOICE, seg["answer"])
            a_dur = wav_duration(a_wav) + 1.5
            holds = [("a", a_wav, a_dur)]
            transcript_blocks.append(
                f"SLIDE {index:02d} - CLOSING\n\nCANDIDATE (Zira): {seg['answer']}"
            )
        else:
            slide_path = make_qa_slide(seg, index, len(SEGMENTS))
            q_wav = synthesize(index, "question", INTERVIEWER_VOICE, seg["question"])
            a_wav = synthesize(index, "answer", CANDIDATE_VOICE, seg["answer"])
            q_dur = wav_duration(q_wav) + QUESTION_GAP
            a_dur = wav_duration(a_wav) + ANSWER_GAP
            holds = [("q", q_wav, q_dur), ("a", a_wav, a_dur)]
            transcript_blocks.append(
                f"SLIDE {index:02d} - {seg.get('tag', 'QUESTION')}\n\n"
                f"INTERVIEWER (David): {seg['question']}\n\n"
                f"CANDIDATE (Zira): {seg['answer']}"
            )

        slide_paths.append(slide_path)
        slide_duration = sum(hold for _, _, hold in holds)
        slide_durations.append(slide_duration)

        for _, wav_path, hold_duration in holds:
            with wave.open(str(wav_path), "rb") as w:
                current = (w.getnchannels(), w.getsampwidth(), w.getframerate())
                if params is None:
                    params = current
                assert current == params
            append_wav(audio_chunks, wav_path, hold_duration, params)

    assert params is not None
    combined_audio = AUDIO_DIR / "interview_full.wav"
    with wave.open(str(combined_audio), "wb") as out:
        out.setnchannels(params[0])
        out.setsampwidth(params[1])
        out.setframerate(params[2])
        out.writeframes(b"".join(audio_chunks))

    TRANSCRIPT.write_text("\n\n" + "\n\n" + "\n\n".join(transcript_blocks) + "\n", encoding="utf-8")

    concat_path = OUT / "interview_slides.txt"
    lines: list[str] = []
    for path, duration in zip(slide_paths, slide_durations):
        lines.append(f"file '{path}'")
        lines.append(f"duration {duration:.3f}")
    lines.append(f"file '{slide_paths[-1]}'")
    concat_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    import imageio_ffmpeg

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    silent = OUT / "interview_video_only.mp4"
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
            ffmpeg, "-y", "-i", str(silent), "-i", str(combined_audio),
            "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", str(VIDEO),
        ],
        check=True,
    )

    manifest = {
        "video": str(VIDEO),
        "transcript": str(TRANSCRIPT),
        "slides": len(SEGMENTS),
        "questions": sum(1 for s in SEGMENTS if s.get("style", "qa") == "qa"),
        "interviewer_voice": INTERVIEWER_VOICE,
        "candidate_voice": CANDIDATE_VOICE,
        "speech_rate": SPEECH_RATE,
        "question_gap_seconds": QUESTION_GAP,
        "answer_gap_seconds": ANSWER_GAP,
        "duration_seconds": round(sum(slide_durations), 1),
        "slide_durations": [round(d, 2) for d in slide_durations],
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()

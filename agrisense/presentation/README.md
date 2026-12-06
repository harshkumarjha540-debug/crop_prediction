# AgriSense presentation artifacts

This folder contains generated explainer and interview-preparation videos for the AgriSense project.

## 1. Interview explainer video

- **File:** `AgriSense_Interview_Explainer.mp4`
- **Script:** `script.txt`
- **Generator:** `build_video.py`
- **Purpose:** A single-voice walkthrough of the project for a hackathon interviewer.
- **Voice:** Microsoft Zira Desktop

Regenerate:

```powershell
.\.venv\Scripts\python.exe presentation\build_video.py
```

## 2. Two-voice mock interview video

- **File:** `AgriSense_Mock_Interview.mp4`
- **Transcript:** `interview_script.txt`
- **Generator:** `build_interview_video.py`
- **Purpose:** A question-and-answer mock interview with hard follow-up questions and defensible answers.
- **Interviewer voice:** Microsoft David Desktop
- **Candidate voice:** Microsoft Zira Desktop
- **Speech rate:** `-1`, slower than normal, for easier understanding.

Regenerate:

```powershell
.\.venv\Scripts\python.exe presentation\build_interview_video.py
```

## 3. Interview Q&A PDF

- **File:** `AgriSense_Mock_Interview_Questions_And_Answers.pdf`
- **Generator:** `build_interview_pdf.py`
- **Purpose:** A print-friendly written version of the same 28 questions and answers, with interviewer/candidate labels, key-point summaries and a real code walkthrough example.
- **Pages:** 31

Regenerate:

```powershell
.\.venv\Scripts\python.exe presentation\build_interview_pdf.py
```

## Notes

- The mock interview covers model validity, leakage, calibration, abstention gates, N/P/K unit boundaries, fertilizer source limits, weather domain shift, district-code mismatches, missing crop data, conflicting evidence, i18n, robustness, API safety, privacy, deployment honesty, personal contribution and roadmap questions.
- The videos use Windows System.Speech voices available on the local machine. On another machine, verify that the same voice names are installed before regenerating.
- Generated slide images and audio segments are kept in `interview_slides/`, `interview_audio/`, `slides/` and `audio/` so the videos can be rebuilt without re-recording every section.

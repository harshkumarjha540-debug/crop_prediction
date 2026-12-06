"""Generate a print-friendly PDF of the AgriSense mock interview Q&A.

Uses the same SEGMENTS content as build_interview_video.py so the PDF, video and
transcript stay consistent.

Output:
  presentation/AgriSense_Mock_Interview_Questions_And_Answers.pdf
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from build_interview_video import SEGMENTS

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "presentation"
PDF = OUT / "AgriSense_Mock_Interview_Questions_And_Answers.pdf"

WIDTH, HEIGHT = 1404, 1987  # A4 at 170 dpi
MARGIN = 120

FONT_REG = Path("C:/Windows/Fonts/segoeui.ttf")
FONT_BOLD = Path("C:/Windows/Fonts/segoeuib.ttf")
FONT_CODE = Path("C:/Windows/Fonts/consola.ttf")

FOREST = "#173F31"
FOREST_2 = "#245C46"
CLAY = "#C96F4A"
TEXT = "#183A2E"
MUTED = "#60756C"
WHITE = "#FFFDF7"
CREAM = "#F7F4EC"
PALE = "#E7EDE5"
LIGHT_CLAY = "#F6E7DE"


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


def draw_logo(draw, x: int, y: int, light: bool = False):
    bg = FOREST if not light else WHITE
    leaf = WHITE if not light else FOREST
    rounded(draw, (x, y, x + 48, y + 48), 14, bg)
    draw.ellipse((x + 12, y + 11, x + 37, y + 33), fill=leaf)
    draw.line((x + 15, y + 30, x + 34, y + 16), fill=bg, width=3)


def draw_page_header(draw, section: str, page_no: int, total_pages: int):
    draw_logo(draw, MARGIN, 78)
    draw.text((MARGIN + 64, 86), "AgriSense", font=font(FONT_BOLD, 22), fill=FOREST)
    draw.text((MARGIN + 64, 114), "Mock interview questions and answers", font=font(FONT_REG, 15), fill=MUTED)
    draw.line((MARGIN, 160, WIDTH - MARGIN, 160), fill="#C7D4CC", width=2)
    draw.text((WIDTH - MARGIN - 330, 92), section, font=font(FONT_BOLD, 16), fill=CLAY)
    draw.text((MARGIN, HEIGHT - 86), f"AgriSense interview preparation · {page_no:02d} / {total_pages:02d}", font=font(FONT_REG, 16), fill=MUTED)


def make_title_page(total_pages: int) -> Image.Image:
    img = Image.new("RGB", (WIDTH, HEIGHT), FOREST)
    d = ImageDraw.Draw(img)
    d.ellipse((WIDTH - 430, -250, WIDTH + 180, 380), fill=FOREST_2)
    d.ellipse((WIDTH - 320, 720, WIDTH + 220, 1220), fill="#1B4D3A")

    draw_logo(d, MARGIN, 120, light=True)
    d.text((MARGIN + 64, 128), "AgriSense", font=font(FONT_BOLD, 24), fill=WHITE)
    d.text((MARGIN + 64, 158), "Evidence-first crop decision support", font=font(FONT_REG, 16), fill="#B9D0C4")

    d.text((MARGIN, 340), "MOCK TECHNICAL INTERVIEW", font=font(FONT_BOLD, 28), fill="#D7A17F")
    d.text((MARGIN, 390), "Questions &", font=font(FONT_BOLD, 74), fill=WHITE)
    d.text((MARGIN, 470), "Answers", font=font(FONT_BOLD, 74), fill=WHITE)
    d.text((MARGIN, 585), "For a hackathon interview panel", font=font(FONT_REG, 30), fill="#D7E7DE")

    chips = [
        "28 questions",
        "Difficult follow-ups",
        "Interviewer + candidate voices",
        "Print-friendly",
    ]
    x = MARGIN
    for chip in chips:
        w = int(d.textbbox((0, 0), chip, font=font(FONT_REG, 19))[2]) + 44
        rounded(d, (x, 680, x + w, 734), 28, FOREST_2, outline="#3D745E", width=2)
        d.text((x + 22, 694), chip, font=font(FONT_REG, 19), fill=WHITE)
        x += w + 16

    intro = (
        "This PDF is the written companion to the two-voice mock interview video. "
        "It covers model validity, leakage, calibration, abstention gates, N/P/K unit "
        "boundaries, cited fertilizer guidance, weather domain shift, district-code "
        "mismatches, missing crop data, conflicting evidence, multilingual UX, robustness, "
        "API safety, privacy, deployment honesty, personal contribution and the project roadmap."
    )
    y = 800
    for line in wrap(d, intro, font(FONT_REG, 23), WIDTH - 2 * MARGIN):
        d.text((MARGIN, y), line, font=font(FONT_REG, 23), fill="#D7E7DE")
        y += 36

    d.text((MARGIN, 1010), "HOW TO USE THIS PDF", font=font(FONT_BOLD, 24), fill="#D7A17F")
    steps = [
        "Read the question in the interviewer voice perspective.",
        "Use the candidate answer as a model response, then adapt it to your own wording.",
        "Memorize the boundaries and evidence, not the exact sentences.",
        "Practise the difficult follow-ups aloud with a teammate.",
    ]
    y = 1070
    for step in steps:
        d.ellipse((MARGIN, y + 10, MARGIN + 16, y + 26), fill=CLAY)
        for line in wrap(d, step, font(FONT_REG, 23), WIDTH - 2 * MARGIN - 40):
            d.text((MARGIN + 38, y), line, font=font(FONT_REG, 23), fill=WHITE)
            y += 34
        y += 18

    rounded(d, (MARGIN, 1560, WIDTH - MARGIN, 1640), 28, FOREST_2, outline="#3D745E", width=2)
    d.text(
        (MARGIN + 28, 1584),
        "Generated from the same content as the MP4 and interview_script.txt.",
        font=font(FONT_REG, 21),
        fill=WHITE,
    )
    d.text((MARGIN, HEIGHT - 86), f"AgriSense interview preparation · 01 / {total_pages:02d}", font=font(FONT_REG, 16), fill="#B9D0C4")
    return img


def make_segment_page(seg: dict, page_no: int, total_pages: int, display_no: str) -> Image.Image:
    img = Image.new("RGB", (WIDTH, HEIGHT), CREAM)
    d = ImageDraw.Draw(img)
    tag = seg.get("tag", "INTERVIEW")
    draw_page_header(d, tag, page_no, total_pages)

    y = 210
    d.text((MARGIN, y), display_no, font=font(FONT_BOLD, 25), fill=CLAY)
    y += 52

    if seg.get("question"):
        d.text((MARGIN, y), "INTERVIEWER  ·  David", font=font(FONT_BOLD, 17), fill=CLAY)
        y += 34
        q_lines = wrap(d, seg["question"], font(FONT_REG, 24), WIDTH - 2 * MARGIN - 56)
        q_height = 50 + len(q_lines) * 35
        rounded(d, (MARGIN - 16, y - 8, WIDTH - MARGIN + 16, y - 8 + q_height), 22, LIGHT_CLAY, outline="#E0BFA9", width=2)
        qy = y + 12
        for line in q_lines:
            d.text((MARGIN + 12, qy), line, font=font(FONT_REG, 24), fill=TEXT)
            qy += 35
        y += q_height + 36
    else:
        d.text((MARGIN, y), "CLOSING NOTE", font=font(FONT_BOLD, 17), fill=FOREST)
        y += 42

    if seg.get("answer"):
        d.text((MARGIN, y), "CANDIDATE  ·  Zira", font=font(FONT_BOLD, 17), fill=FOREST)
        y += 34
        a_lines = wrap(d, seg["answer"], font(FONT_REG, 23), WIDTH - 2 * MARGIN - 56)
        a_height = 50 + len(a_lines) * 34
        rounded(d, (MARGIN - 16, y - 8, WIDTH - MARGIN + 16, y - 8 + a_height), 22, PALE, outline="#C7D4CC", width=2)
        ay = y + 12
        for line in a_lines:
            d.text((MARGIN + 12, ay), line, font=font(FONT_REG, 23), fill=FOREST)
            ay += 34
        y += a_height + 34

    if seg.get("code"):
        d.text((MARGIN, y), "CODE TO SHOW", font=font(FONT_BOLD, 18), fill=CLAY)
        y += 36
        code_lines = seg["code"].rstrip().splitlines()
        code_font = font(FONT_CODE, 18)
        code_height = 36 + len(code_lines) * 27
        rounded(d, (MARGIN - 16, y - 8, WIDTH - MARGIN + 16, y - 8 + code_height), 20, "#102A22", outline="#2D5848", width=2)
        cy = y + 8
        for line in code_lines:
            d.text((MARGIN + 10, cy), line, font=code_font, fill="#DDEBE3")
            cy += 27
        y += code_height + 24

    if seg.get("bullets"):
        d.text((MARGIN, y), "KEY POINTS TO REMEMBER", font=font(FONT_BOLD, 18), fill=CLAY)
        y += 40
        for bullet in seg["bullets"]:
            d.ellipse((MARGIN, y + 10, MARGIN + 14, y + 24), fill=CLAY)
            for line in wrap(d, bullet, font(FONT_REG, 21), WIDTH - 2 * MARGIN - 40):
                d.text((MARGIN + 34, y), line, font=font(FONT_REG, 21), fill=TEXT)
                y += 31
            y += 14

    return img


def main() -> None:
    qa_segments = [s for s in SEGMENTS if s.get("style", "qa") == "qa"]
    total_pages = len(SEGMENTS) + 1

    pages = [make_title_page(total_pages)]
    q_index = 0
    for page_no, seg in enumerate(SEGMENTS, 2):
        if seg.get("style", "qa") == "qa":
            q_index += 1
            display_no = f"QUESTION {q_index:02d}"
        elif seg.get("style") == "cover":
            display_no = "INTERVIEW SETUP"
        else:
            display_no = "FINAL ADVICE"
        pages.append(make_segment_page(seg, page_no, total_pages, display_no))

    pages[0].save(
        PDF,
        "PDF",
        save_all=True,
        append_images=pages[1:],
        resolution=170.0,
    )
    print(f"PDF: {PDF}")
    print(f"Pages: {len(pages)}")
    print(f"Questions: {len(qa_segments)}")


if __name__ == "__main__":
    main()

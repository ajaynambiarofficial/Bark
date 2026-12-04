from pathlib import Path
import re
import tempfile

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_ROW_HEIGHT_RULE, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
LOGO = ROOT / "public" / "brand" / "bark-by-supertails.png"

GREEN = "1F754D"
GREEN_DARK = "164B34"
GREEN_SOFT = "DFF1E6"
INK = "202722"
SECONDARY = "536058"
BORDER = "DFE3DC"
LIME = "A2CE45"
PALE = "F4F8F4"
WARNING = "FFF4D9"

GUIDES = [
    {
        "source": "HOW_TO_USE_BARK_AGENTS.md",
        "output": "HOW_TO_USE_BARK_AGENTS.docx",
        "audience": "AGENT EDITION",
        "subtitle": "A practical guide for agents",
        "note": "Find your way around Bark, use the available team tools, and know which screens are previews.",
        "screenshots": {
            "## 1. Sign in and find your way around": ("Agent Home and the left navigation", "Capture the Agent Home screen with the Team and Pawcare menus visible."),
            "## 3. Guide: service and clinic reference": ("Guide: Services", "Capture the Services tab and one category list. Use current guide content; crop out any private contact details."),
            "## 5. Escalations": ("Escalations: list and issue details", "Capture the issue list or a detail view with fictional/sample content. Hide customer names, contact details, and private notes."),
            "## 6. Leaderboard and Agent Stats": ("Leaderboard or Agent Stats", "Capture whichever of these sections is available to the agent role. Include the reporting period; hide individual contact details."),
            "### Quote generator": ("Pawcare: quote generator", "Capture the quote builder with fictional customer details and sample line items. Do not include a real customer's phone number."),
            "### Diagnostics": ("Pawcare: diagnostics", "Capture a diagnostics category and its read-only price list."),
            "### Clinic Chat": ("Pawcare: Clinic Chat preview", "Capture the conversation list and message composer. Use the seeded preview content; do not add real customer information."),
            "## 8. Team Email (if enabled)": ("Team Email draft", "Capture the draft editor and preview with sample text and fictional recipients. Hide employee email addresses."),
        },
    },
    {
        "source": "HOW_TO_USE_BARK_MANAGERS.md",
        "output": "HOW_TO_USE_BARK_MANAGERS.docx",
        "audience": "MANAGER EDITION",
        "subtitle": "A practical guide for managers",
        "note": "Coordinate the team, review operational information, and understand administration available to authorized accounts.",
        "screenshots": {
            "## 1. Sign in and orient yourself": ("Manager Home and navigation", "Capture the Home screen and sections available to the manager role. Hide private user details and live operational figures."),
            "### Agent Stats and Leaderboard": ("Agent Stats or Leaderboard", "Capture the visible reporting period and relevant controls. Hide contact details and sensitive employee-level data."),
            "## 3. Coordinate using the Team Calendar": ("Team Calendar", "Capture a month view with sample team events. Do not include private meeting details."),
            "## 4. Publish and acknowledge team notices": ("Notice Board", "Capture the notice list or a sample notice with its acknowledgement/comment controls. Use non-sensitive sample content."),
            "## 5. Track and resolve escalations": ("Escalations: list and issue details", "Capture the list or detail view with fictional/sample content. Hide customer names, contact details, and private notes."),
            "## 6. Team Email (where permitted)": ("Team Email draft", "Capture the draft editor and preview with sample text and fictional recipients. Hide employee email addresses."),
            "### Guide": ("Pawcare: Guide", "Capture a service or package reference tab. Crop out private contact information."),
            "### Quote generator": ("Pawcare: quote generator", "Capture the quote builder with fictional customer details and sample line items."),
            "## 8. Admin account: what administrators can manage": ("Admin Control overview", "Capture the Admin Control tabs available to an authorized administrator. Hide names, emails, audit records, and other personal data."),
            "### Users": ("Admin Control: Users", "Capture the user list or edit form with sample/fake records only. Redact names, emails, employee IDs, and clinic assignments."),
            "### Agent goals": ("Admin Control: Agent goals", "Capture the goal form with a sample target and fictional agent. Hide real employee details."),
            "### Bulk Actions": ("Admin Control: Bulk Actions", "Capture the CSV import validation preview using a sample file. Never show generated passwords."),
            "### Configure: business setup": ("Admin Control: Configure", "Capture the configuration tabs. Do not show private clinic contacts or sensitive pricing unless the guide audience is authorized."),
            "### Modules": ("Admin Control: Modules", "Capture the module visibility switches and role selector; avoid exposing specific employee data."),
            "### Audit Center": ("Admin Control: Audit Center", "Capture the audit list with personal names and record IDs removed or obscured."),
        },
    },
]


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_border(cell, color=BORDER, size="8", style="single"):
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = tc_pr.first_child_found_in("w:tcBorders")
    if borders is None:
        borders = OxmlElement("w:tcBorders")
        tc_pr.append(borders)
    for edge in ("top", "left", "bottom", "right"):
        tag = f"w:{edge}"
        element = borders.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            borders.append(element)
        element.set(qn("w:val"), style)
        element.set(qn("w:sz"), size)
        element.set(qn("w:space"), "0")
        element.set(qn("w:color"), color)


def set_cell_margins(cell, top=140, start=180, bottom=140, end=180):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{margin}"))
        if node is None:
            node = OxmlElement(f"w:{margin}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_run(run, size=10, color=INK, bold=False, font="Arial", italic=False):
    run.font.name = font
    run._element.rPr.rFonts.set(qn("w:ascii"), font)
    run._element.rPr.rFonts.set(qn("w:hAnsi"), font)
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    run.bold = bold
    run.italic = italic
    return run


def add_inline_markdown(paragraph, text, base_size=9.5, base_color=INK):
    for part in re.split(r"(\*\*.*?\*\*|`.*?`)", text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            set_run(paragraph.add_run(part[2:-2]), base_size, GREEN_DARK, True)
        elif part.startswith("`") and part.endswith("`"):
            set_run(paragraph.add_run(part[1:-1]), base_size, GREEN_DARK, True)
        else:
            set_run(paragraph.add_run(part), base_size, base_color)


def format_paragraph(paragraph, before=0, after=4, line=1.12):
    paragraph.paragraph_format.space_before = Pt(before)
    paragraph.paragraph_format.space_after = Pt(after)
    paragraph.paragraph_format.line_spacing = line


def make_cover_art(path):
    image = Image.new("RGBA", (900, 250), (255, 255, 255, 0))
    draw = ImageDraw.Draw(image)
    draw.line((505, 5, 630, 128), fill=(223, 241, 230, 220), width=6)
    draw.line((575, 0, 725, 120), fill=(223, 241, 230, 190), width=6)
    draw.line((660, 5, 785, 110), fill=(223, 241, 230, 170), width=6)
    draw.ellipse((710, 70, 870, 230), fill=(31, 117, 77, 245))
    draw.ellipse((640, 160, 695, 215), fill=(162, 206, 69, 255))
    draw.ellipse((550, 115, 595, 160), fill=(223, 241, 230, 240))
    image.save(path)


def add_cover(doc, config, art_path):
    table = doc.add_table(rows=1, cols=2)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table.columns[0].width = Inches(2.7)
    table.columns[1].width = Inches(3.6)
    for cell in table.rows[0].cells:
        set_cell_border(cell, color="FFFFFF", size="0", style="nil")
        set_cell_margins(cell, top=0, start=0, bottom=0, end=0)
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    p = table.cell(0, 0).paragraphs[0]
    format_paragraph(p, after=0)
    p.add_run().add_picture(str(LOGO), width=Inches(2.45))
    p = table.cell(0, 1).paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    format_paragraph(p, after=0)
    p.add_run().add_picture(str(art_path), width=Inches(3.5))

    doc.add_paragraph().paragraph_format.space_after = Pt(14)
    pill = doc.add_table(rows=1, cols=1)
    pill.autofit = False
    pill.columns[0].width = Inches(1.55)
    cell = pill.cell(0, 0)
    set_cell_shading(cell, GREEN_SOFT)
    set_cell_border(cell, color=GREEN_SOFT, size="0", style="nil")
    set_cell_margins(cell, top=55, start=120, bottom=55, end=120)
    p = cell.paragraphs[0]
    format_paragraph(p, after=0, line=1)
    set_run(p.add_run(config["audience"]), 8, GREEN_DARK, True)

    p = doc.add_paragraph()
    format_paragraph(p, before=24, after=2, line=1.0)
    set_run(p.add_run("How to use Bark"), 31, INK, True)
    p = doc.add_paragraph()
    format_paragraph(p, after=10, line=1.0)
    set_run(p.add_run(config["subtitle"]), 17, GREEN, False)

    band = doc.add_table(rows=1, cols=3)
    band.autofit = False
    band.columns[0].width = Inches(0.75)
    band.columns[1].width = Inches(0.12)
    band.columns[2].width = Inches(5.3)
    for cell, fill in zip(band.rows[0].cells, (GREEN, LIME, GREEN_SOFT)):
        set_cell_shading(cell, fill)
        set_cell_border(cell, color=fill, size="0", style="nil")
        set_cell_margins(cell, 0, 0, 0, 0)
    band.rows[0].height = Inches(0.07)
    band.rows[0].height_rule = WD_ROW_HEIGHT_RULE.EXACTLY

    p = doc.add_paragraph()
    format_paragraph(p, before=14, after=16, line=1.2)
    set_run(p.add_run(config["note"]), 11, SECONDARY)

    card = doc.add_table(rows=1, cols=1)
    card.autofit = False
    card.columns[0].width = Inches(6.2)
    cell = card.cell(0, 0)
    set_cell_shading(cell, PALE)
    set_cell_border(cell, color=BORDER, size="6")
    set_cell_margins(cell, top=170, start=220, bottom=170, end=220)
    p = cell.paragraphs[0]
    format_paragraph(p, after=5)
    set_run(p.add_run("HOW TO USE THIS GUIDE"), 8.5, GREEN_DARK, True)
    p = cell.add_paragraph()
    format_paragraph(p, after=0, line=1.2)
    set_run(p.add_run("Follow the numbered steps. Screenshot frames are intentionally left blank; each one says what screen to paste there and what to hide first."), 9.5, SECONDARY)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    format_paragraph(p, before=18, after=0)
    set_run(p.add_run("BARK BY SUPERTAILS  |  DECEMBER 2026"), 8, GREEN_DARK, True)
    p = doc.add_paragraph()
    format_paragraph(p, before=2, after=0)
    set_run(p.add_run("Internal staff guide"), 8.5, SECONDARY)
    doc.add_page_break()


def add_screenshot_placeholder(doc, title, instructions):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table.columns[0].width = Inches(6.2)
    row = table.rows[0]
    row.height = Inches(1.75)
    row.height_rule = WD_ROW_HEIGHT_RULE.AT_LEAST
    cell = row.cells[0]
    set_cell_shading(cell, PALE)
    set_cell_border(cell, color="9FBAA8", size="10", style="dashed")
    set_cell_margins(cell, top=120, start=180, bottom=110, end=180)
    p = cell.paragraphs[0]
    format_paragraph(p, after=4, line=1)
    set_run(p.add_run("SCREENSHOT PLACEHOLDER"), 7.5, GREEN_DARK, True)
    p = cell.add_paragraph()
    format_paragraph(p, after=3, line=1)
    set_run(p.add_run("PASTE: " + title), 9.5, INK, True)
    p = cell.add_paragraph()
    format_paragraph(p, after=8, line=1.05)
    set_run(p.add_run("Capture: " + instructions), 8.2, SECONDARY)
    p = cell.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    format_paragraph(p, after=0, line=1)
    set_run(p.add_run("INSERT SCREENSHOT IN THIS SPACE"), 8, GREEN, True)
    p = doc.add_paragraph()
    format_paragraph(p, after=6, line=1)


def add_callout(doc, text):
    table = doc.add_table(rows=1, cols=1)
    table.autofit = False
    table.columns[0].width = Inches(6.2)
    cell = table.cell(0, 0)
    set_cell_shading(cell, WARNING)
    set_cell_border(cell, color=LIME, size="18")
    set_cell_margins(cell, top=130, start=180, bottom=130, end=180)
    p = cell.paragraphs[0]
    format_paragraph(p, after=4)
    set_run(p.add_run("CURRENT-STATE LIMITATION"), 8, GREEN_DARK, True)
    p = cell.add_paragraph()
    format_paragraph(p, after=0)
    add_inline_markdown(p, text, 9.2, INK)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def set_page_field(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "2"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.append(begin)
    run._r.append(instruction)
    run._r.append(separate)
    run._r.append(text)
    run._r.append(end)
    set_run(run, 8, GREEN_DARK, True)


def add_header_footer(section):
    section.different_first_page_header_footer = True
    header = section.header
    table = header.add_table(rows=1, cols=2, width=Inches(6.2))
    table.autofit = False
    table.columns[0].width = Inches(3.1)
    table.columns[1].width = Inches(3.1)
    for cell in table.rows[0].cells:
        set_cell_border(cell, color="FFFFFF", size="0", style="nil")
        set_cell_margins(cell, 0, 0, 35, 0)
    p = table.cell(0, 0).paragraphs[0]
    format_paragraph(p, after=0, line=1)
    set_run(p.add_run("BARK  /  SUPERTAILS"), 8, GREEN_DARK, True)
    p = table.cell(0, 1).paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    format_paragraph(p, after=0, line=1)
    set_run(p.add_run("HOW TO USE BARK"), 8, SECONDARY, True)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    format_paragraph(footer, before=0, after=0, line=1)
    set_run(footer.add_run("Bark by Supertails  |  Internal staff guide  |  Page "), 8, SECONDARY)
    set_page_field(footer)


def add_heading(doc, text, level):
    style = "Heading 1" if level == 2 else "Heading 2"
    paragraph = doc.add_paragraph(style=style)
    format_paragraph(paragraph, before=12 if level == 2 else 8, after=5, line=1.05)
    if level == 2:
        set_run(paragraph.add_run(text), 15, GREEN_DARK, True)
        ppr = paragraph._p.get_or_add_pPr()
        pbd = OxmlElement("w:pBdr")
        left = OxmlElement("w:left")
        left.set(qn("w:val"), "single")
        left.set(qn("w:sz"), "26")
        left.set(qn("w:space"), "8")
        left.set(qn("w:color"), LIME)
        pbd.append(left)
        ppr.append(pbd)
    else:
        set_run(paragraph.add_run(text), 11, GREEN, True)
    paragraph.paragraph_format.keep_with_next = True
    return paragraph


def add_body_paragraph(doc, text):
    p = doc.add_paragraph()
    format_paragraph(p, after=5, line=1.12)
    add_inline_markdown(p, text, 9.5, INK)
    return p


def add_list_paragraph(doc, number, text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Inches(0.24)
    p.paragraph_format.first_line_indent = Inches(-0.24)
    format_paragraph(p, after=3, line=1.1)
    if number:
        set_run(p.add_run(number + "  "), 9.5, GREEN, True)
    else:
        set_run(p.add_run("•  "), 10, LIME, True)
    add_inline_markdown(p, text, 9.3, INK)


def render_markdown(doc, config):
    source = (DOCS / config["source"]).read_text(encoding="utf-8")
    lines = source.splitlines()
    for line in lines:
        value = line.strip()
        if not value or value.startswith("# "):
            continue
        if value.startswith("## "):
            add_heading(doc, value[3:], 2)
            if value in config["screenshots"]:
                add_screenshot_placeholder(doc, *config["screenshots"][value])
            continue
        if value.startswith("### "):
            add_heading(doc, value[4:], 3)
            if value in config["screenshots"]:
                add_screenshot_placeholder(doc, *config["screenshots"][value])
            continue
        limitation = re.match(r"\*\*Current-state limitation:\*\*\s*(.*)", value)
        if limitation:
            add_callout(doc, limitation.group(1))
            continue
        number = re.match(r"^(\d+)\.\s+(.*)", value)
        if number:
            add_list_paragraph(doc, number.group(1) + ".", number.group(2))
            continue
        if value.startswith("- ") or value.startswith("* "):
            add_list_paragraph(doc, None, value[2:])
            continue
        add_body_paragraph(doc, value)


def build(config, art_path):
    doc = Document()
    section = doc.sections[0]
    section.page_width = Inches(8.27)
    section.page_height = Inches(11.69)
    section.top_margin = Inches(0.72)
    section.bottom_margin = Inches(0.68)
    section.left_margin = Inches(0.78)
    section.right_margin = Inches(0.78)
    add_header_footer(section)

    normal = doc.styles["Normal"]
    normal.font.name = "Arial"
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Arial")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Arial")
    normal.font.size = Pt(9.5)
    normal.font.color.rgb = RGBColor.from_string(INK)
    for style_name in ("Heading 1", "Heading 2"):
        style = doc.styles[style_name]
        style.font.name = "Arial"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Arial")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Arial")
        style.font.color.rgb = RGBColor.from_string(GREEN_DARK)

    add_cover(doc, config, art_path)
    render_markdown(doc, config)
    doc.core_properties.title = "How to use Bark - " + config["audience"]
    doc.core_properties.subject = "Bark by Supertails internal staff guide"
    doc.core_properties.author = "Bark by Supertails"
    output_path = DOCS / config["output"]
    doc.save(output_path)
    return output_path


with tempfile.TemporaryDirectory(prefix="bark-docx-") as tmp:
    art_path = Path(tmp) / "abstract-cover-art.png"
    make_cover_art(art_path)
    for guide in GUIDES:
        print(build(guide, art_path))

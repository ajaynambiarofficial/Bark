import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const logoPath = path.join(root, "public", "brand", "bark-by-supertails.png");
const docsDir = path.join(root, "docs");

const colors = {
  ink: "#202722",
  secondary: "#536058",
  green: "#1F754D",
  greenDark: "#164B34",
  greenSoft: "#DFF1E6",
  cream: "#F6F5F0",
  surface: "#FFFEFA",
  border: "#DFE3DC",
  lime: "#A2CE45",
  warningBg: "#FFF4D9",
  warningText: "#76520B",
};

const guideConfigs = [
  {
    source: "HOW_TO_USE_BARK_AGENTS.md",
    output: "HOW_TO_USE_BARK_AGENTS.pdf",
    audience: "AGENT EDITION",
    title: "How to use Bark",
    subtitle: "A practical guide for agents",
    coverNote: "Find your way around Bark, use the available team tools, and know which screens are previews.",
    screenshots: {
      "## 1. Sign in and find your way around": ["Agent Home and the left navigation", "Capture the Agent Home screen with the Team and Pawcare menus visible."],
      "## 3. Guide: service and clinic reference": ["Guide: Services", "Capture the Services tab and one category list. Use current guide content; crop out any private contact details."],
      "## 5. Escalations": ["Escalations: list and issue details", "Capture the issue list or a detail view with fictional/sample content. Hide customer names, contact details, and private notes."],
      "## 6. Leaderboard and Agent Stats": ["Leaderboard or Agent Stats", "Capture whichever of these sections is available to the agent role. Include the reporting period; hide individual contact details."],
      "### Quote generator": ["Pawcare: quote generator", "Capture the quote builder with fictional customer details and sample line items. Do not include a real customer's phone number."],
      "### Diagnostics": ["Pawcare: diagnostics", "Capture a diagnostics category and its read-only price list."],
      "### Clinic Chat": ["Pawcare: Clinic Chat preview", "Capture the conversation list and message composer. Use the seeded preview content; do not add real customer information."],
      "## 8. Team Email (if enabled)": ["Team Email draft", "Capture the draft editor and preview with sample text and fictional recipients. Hide employee email addresses."],
    },
  },
  {
    source: "HOW_TO_USE_BARK_MANAGERS.md",
    output: "HOW_TO_USE_BARK_MANAGERS.pdf",
    audience: "MANAGER EDITION",
    title: "How to use Bark",
    subtitle: "A practical guide for managers",
    coverNote: "Coordinate the team, review operational information, and understand the administration available to authorized accounts.",
    screenshots: {
      "## 1. Sign in and orient yourself": ["Manager Home and navigation", "Capture the Home screen and the sections available to the manager role. Hide private user details and live operational figures."],
      "### Agent Stats and Leaderboard": ["Agent Stats or Leaderboard", "Capture the visible reporting period and relevant controls. Hide contact details and sensitive employee-level data."],
      "## 3. Coordinate using the Team Calendar": ["Team Calendar", "Capture a month view with sample team events. Do not include private meeting details."],
      "## 4. Publish and acknowledge team notices": ["Notice Board", "Capture the notice list or a sample notice with its acknowledgement/comment controls. Use non-sensitive sample content."],
      "## 5. Track and resolve escalations": ["Escalations: list and issue details", "Capture the list or detail view with fictional/sample content. Hide customer names, contact details, and private notes."],
      "## 6. Team Email (where permitted)": ["Team Email draft", "Capture the draft editor and preview with sample text and fictional recipients. Hide employee email addresses."],
      "### Guide": ["Pawcare: Guide", "Capture a service or package reference tab. Crop out private contact information."],
      "### Quote generator": ["Pawcare: quote generator", "Capture the quote builder with fictional customer details and sample line items."],
      "## 8. Admin account: what administrators can manage": ["Admin Control overview", "Capture the Admin Control tabs available to an authorized administrator. Hide names, emails, audit records, and other personal data."],
      "### Users": ["Admin Control: Users", "Capture the user list or edit form with sample/fake records only. Redact names, emails, employee IDs, and clinic assignments."],
      "### Agent goals": ["Admin Control: Agent goals", "Capture the goal form with a sample target and fictional agent. Hide real employee details."],
      "### Bulk Actions": ["Admin Control: Bulk Actions", "Capture the CSV import validation preview using a sample file. Never show generated passwords."],
      "### Configure: business setup": ["Admin Control: Configure", "Capture the configuration tabs. Do not show private clinic contacts or sensitive pricing unless the guide audience is authorized."],
      "### Modules": ["Admin Control: Modules", "Capture the module visibility switches and role selector; avoid exposing specific employee data."],
      "### Audit Center": ["Admin Control: Audit Center", "Capture the audit list with personal names and record IDs removed or obscured."],
    },
  },
];

function stripInlineMarkdown(value) {
  return value
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/→/g, ">")
    .replace(/…/g, "...")
    .replace(/₹/g, "INR ")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/`(.+?)`/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/\[(.+?)\]\((.+?)\)/g, "$1");
}

function addCover(doc, config) {
  const { width, height } = doc.page;
  doc.rect(0, 0, width, height).fill(colors.cream);
  doc.save();
  doc.fillColor(colors.greenSoft).circle(width + 80, 136, 180).fill();
  doc.fillColor("#E8EDE4").circle(width - 4, height - 40, 140).fill();
  doc.fillColor(colors.green).circle(width - 34, 716, 42).fill();
  doc.fillColor(colors.lime).circle(width - 108, 684, 16).fill();
  doc.restore();

  doc.rect(0, 0, 18, height).fill(colors.green);
  doc.save();
  doc.strokeColor("#B7D7C2").lineWidth(1.2);
  for (let i = 0; i < 7; i += 1) {
    doc.moveTo(width - 210 + i * 24, 0).lineTo(width - 38 + i * 5, 172).stroke();
  }
  doc.restore();

  doc.image(logoPath, 58, 68, { fit: [220, 112], align: "center", valign: "center" });

  doc.roundedRect(54, 236, 142, 26, 13).fill(colors.greenSoft);
  doc.font("Helvetica-Bold").fontSize(9).fillColor(colors.greenDark).text(config.audience, 68, 245, { characterSpacing: 1.2 });
  doc.font("Helvetica-Bold").fontSize(35).fillColor(colors.ink).text(config.title, 54, 295, { width: 440, lineGap: 2 });
  doc.font("Helvetica").fontSize(18).fillColor(colors.green).text(config.subtitle, 56, 344, { width: 425 });
  doc.moveTo(56, 394).lineTo(116, 394).lineWidth(4).strokeColor(colors.lime).stroke();
  doc.font("Helvetica").fontSize(12).fillColor(colors.secondary).text(config.coverNote, 56, 418, { width: 375, lineGap: 5 });

  const infoY = 546;
  doc.roundedRect(54, infoY, width - 108, 88, 14).fill("#FFFFFF");
  doc.font("Helvetica-Bold").fontSize(10).fillColor(colors.greenDark).text("HOW TO USE THIS GUIDE", 72, infoY + 17, { characterSpacing: 0.8 });
  doc.font("Helvetica").fontSize(10).fillColor(colors.secondary).text(
    "Follow the numbered steps. Screenshot frames are intentionally left blank; each one says what screen to paste there and what to hide first.",
    72,
    infoY + 37,
    { width: width - 152, lineGap: 3 },
  );
  doc.font("Helvetica-Bold").fontSize(9).fillColor(colors.green).text("BARK BY SUPERTAILS  ·  DECEMBER 2026", 56, height - 106, { characterSpacing: 0.6 });
  doc.font("Helvetica").fontSize(9).fillColor(colors.secondary).text("Internal staff guide", 56, height - 88);
}

function addPageChrome(doc, pageNumber, totalPages) {
  const { width, height, margins } = doc.page;
  doc.save();
  const originalBottomMargin = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;
  doc.font("Helvetica-Bold").fontSize(8).fillColor(colors.greenDark).text("BARK  /  SUPERTAILS", margins.left, 26, { characterSpacing: 0.7 });
  doc.font("Helvetica").fontSize(8).fillColor(colors.secondary).text("HOW TO USE BARK", width - margins.right - 112, 26, { width: 112, align: "right", characterSpacing: 0.6 });
  doc.moveTo(margins.left, 43).lineTo(width - margins.right, 43).lineWidth(0.7).strokeColor(colors.border).stroke();
  doc.moveTo(margins.left, height - 42).lineTo(width - margins.right, height - 42).lineWidth(0.7).strokeColor(colors.border).stroke();
  doc.font("Helvetica").fontSize(8).fillColor(colors.secondary).text("Bark by Supertails  ·  Internal staff reference", margins.left, height - 29);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(colors.greenDark).text(`${pageNumber} / ${totalPages}`, width - margins.right - 55, height - 29, { width: 55, align: "right" });
  doc.page.margins.bottom = originalBottomMargin;
  doc.restore();
}

function ensureSpace(doc, height) {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + height > bottom) doc.addPage();
}

function drawScreenshotSlot(doc, [title, instructions]) {
  const x = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const height = 220;
  ensureSpace(doc, height + 22);
  const y = doc.y + 2;

  doc.save();
  doc.roundedRect(x, y, width, height, 12).fill("#F5F8F4");
  doc.roundedRect(x, y, width, height, 12).dash(5, { space: 4 }).lineWidth(1.1).strokeColor("#9FBAA8").stroke();
  doc.undash();
  doc.roundedRect(x + 14, y + 13, 152, 20, 10).fill(colors.greenSoft);
  doc.font("Helvetica-Bold").fontSize(8).fillColor(colors.greenDark).text("SCREENSHOT PLACEHOLDER", x + 24, y + 19, { characterSpacing: 0.65 });

  const cx = x + width / 2;
  const iconY = y + 78;
  doc.lineWidth(2).strokeColor("#93AD9B").roundedRect(cx - 22, iconY - 16, 44, 34, 5).stroke();
  doc.moveTo(cx - 14, iconY + 9).lineTo(cx - 4, iconY - 2).lineTo(cx + 2, iconY + 4).lineTo(cx + 8, iconY - 2).lineTo(cx + 15, iconY + 9).stroke();
  doc.circle(cx + 9, iconY - 8, 2.5).fill(colors.lime);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(colors.ink).text(`PASTE: ${title}`, x + 24, y + 126, { width: width - 48, align: "center" });
  doc.font("Helvetica").fontSize(9).fillColor(colors.secondary).text(instructions, x + 36, y + 145, { width: width - 72, align: "center", lineGap: 2 });
  doc.restore();
  doc.y = y + height + 12;
}

function addHeading(doc, text, level) {
  const headingText = stripInlineMarkdown(text);
  ensureSpace(doc, level === 2 ? 48 : 34);
  if (level === 2) {
    const y = doc.y + 4;
    doc.roundedRect(doc.page.margins.left, y, 5, 25, 2).fill(colors.lime);
    doc.font("Helvetica-Bold").fontSize(15).fillColor(colors.greenDark).text(headingText, doc.page.margins.left + 16, y + 3, {
      width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 16,
      lineGap: 2,
    });
    doc.y = Math.max(doc.y, y + 31);
  } else {
    doc.font("Helvetica-Bold").fontSize(11).fillColor(colors.green).text(headingText, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right, lineGap: 2 });
    doc.moveDown(0.25);
  }
}

function addParagraph(doc, content, kind = "paragraph") {
  const clean = stripInlineMarkdown(content).trim();
  if (!clean) return;

  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  if (kind === "number" || kind === "bullet") {
    const match = kind === "number" ? clean.match(/^(\d+)\.\s+(.*)$/) : null;
    const body = match ? match[2] : clean.replace(/^[-*]\s+/, "");
    ensureSpace(doc, 24);
    const y = doc.y + 2;
    if (match) {
      doc.circle(left + 10, y + 6, 8).fill(colors.greenSoft);
      doc.font("Helvetica-Bold").fontSize(8).fillColor(colors.greenDark).text(match[1], left + 5, y + 2.5, { width: 10, align: "center" });
    } else {
      doc.circle(left + 9, y + 7, 2.2).fill(colors.lime);
    }
    doc.font("Helvetica").fontSize(9.2).fillColor(colors.ink).text(body, left + 26, y, { width: width - 26, lineGap: 2.5 });
    doc.moveDown(0.24);
    return;
  }

  if (/^\*\*Current-state limitation:\*\*/.test(content)) {
    const text = clean.replace(/^Current-state limitation:\s*/, "");
    const boxHeight = doc.heightOfString(text, { width: width - 28, font: "Helvetica", fontSize: 9.2, lineGap: 2.5 }) + 22;
    ensureSpace(doc, boxHeight + 8);
    const y = doc.y;
    doc.roundedRect(left, y, width, boxHeight, 9).fill(colors.warningBg);
    doc.roundedRect(left, y, 4, boxHeight, 2).fill(colors.lime);
    doc.font("Helvetica-Bold").fontSize(9.2).fillColor(colors.warningText).text("Current-state limitation", left + 14, y + 10);
    doc.font("Helvetica").fontSize(9.2).fillColor(colors.ink).text(text, left + 14, y + 25, { width: width - 28, lineGap: 2.5 });
    doc.y = y + boxHeight + 10;
    return;
  }

  doc.font("Helvetica").fontSize(9.4).fillColor(colors.ink).text(clean, { width, lineGap: 3, paragraphGap: 3 });
  doc.moveDown(0.42);
}

function renderMarkdown(doc, config) {
  const markdown = fs.readFileSync(path.join(docsDir, config.source), "utf8");
  const lines = markdown.replace(/^# .+\r?\n/, "").split(/\r?\n/);
  let inList = false;

  for (const line of lines) {
    const value = line.trim();
    if (!value) {
      inList = false;
      continue;
    }
    if (value.startsWith("## ")) {
      addHeading(doc, value.slice(3), 2);
      if (config.screenshots[value]) drawScreenshotSlot(doc, config.screenshots[value]);
      continue;
    }
    if (value.startsWith("### ")) {
      addHeading(doc, value.slice(4), 3);
      if (config.screenshots[value]) drawScreenshotSlot(doc, config.screenshots[value]);
      continue;
    }
    if (/^\d+\.\s+/.test(value)) {
      addParagraph(doc, value, "number");
      inList = true;
      continue;
    }
    if (/^[-*]\s+/.test(value)) {
      addParagraph(doc, value, "bullet");
      inList = true;
      continue;
    }
    addParagraph(doc, value);
    inList = false;
  }
}

async function buildPdf(config) {
  const outputPath = path.join(docsDir, config.output);
  const doc = new PDFDocument({ size: "A4", margins: { top: 62, bottom: 58, left: 52, right: 52 }, bufferPages: true, info: { Title: config.title + " - " + config.audience, Author: "Bark by Supertails", Subject: "Staff user guide" } });
  const stream = fs.createWriteStream(outputPath);
  doc.pipe(stream);
  addCover(doc, config);
  doc.addPage();
  renderMarkdown(doc, config);

  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    if (index === 0) continue;
    doc.switchToPage(index);
    addPageChrome(doc, index + 1, range.count);
  }
  const pageCount = doc._pageBuffer.length;
  doc.end();
  await new Promise((resolve, reject) => {
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
  return { outputPath, pageCount };
}

for (const config of guideConfigs) {
  const result = await buildPdf(config);
  process.stdout.write(`${result.outputPath} (${result.pageCount} pages)\n`);
}

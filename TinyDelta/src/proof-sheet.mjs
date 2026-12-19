// These eight sheets are generated from vectors in memory. Both the visual
// scorer and the text reader receive the PDF through the ordinary import path.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
export const paperCases = [
  [
    "Fold size",
    "How high is the fold?",
    "One extra zero changes the measurement.",
  ],
  ["Ballast", "With or without?", "A single word reverses the instruction."],
  ["Schedule", "Which trial is this?", "Look for three separate differences."],
  [
    "Flight log",
    "What can words miss?",
    "The plot changes even though the text agrees.",
  ],
];
export async function examplePDF() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle("Paper flight · TinyDelta practice sheets");
  doc.setCreator("TinyDelta");
  const [body, bold, title, mono] = await Promise.all(
    [
      StandardFonts.Helvetica,
      StandardFonts.HelveticaBold,
      StandardFonts.TimesRomanBold,
      StandardFonts.Courier,
    ].map((f) => doc.embedFont(f)),
  );
  const ink = rgb(0.1, 0.19, 0.29),
    pine = rgb(0.04, 0.38, 0.32),
    rust = rgb(0.76, 0.26, 0.12),
    faint = rgb(0.76, 0.8, 0.8),
    cream = rgb(0.95, 0.96, 0.92);
  for (let i = 0; i < 8; i++) {
    const p = doc.addPage([540, 720]);
    const s = Math.floor(i / 2),
      alt = i % 2;
    const tx = (value, x, y, size = 13, font = body, color = ink) =>
      p.drawText(value, { x, y: 720 - y, size, font, color });
    const rule = (x, y, u, v, color = faint, thickness = 0.75) =>
      p.drawLine({
        start: { x, y: 720 - y },
        end: { x: u, y: 720 - v },
        thickness,
        color,
      });
    const box = (x, y, w, h, color) =>
      p.drawRectangle({ x, y: 720 - y - h, width: w, height: h, color });
    const dot = (x, y, size, color) =>
      p.drawCircle({ x, y: 720 - y, size, color });
    box(40, 40, 12, 12, rust);
    tx("STUDIO   /   PAPER FLIGHT", 66, 51, 12, mono);
    tx("FIELD NOTE  0" + (s + 1), 398, 51, 12, mono);
    rule(40, 67, 500, 67, ink, 1);
    tx(paperCases[s][0], 40, 119, 40, title);
    tx("How does a paper glider change course?", 42, 149, 16, body, pine);
    box(40, 176, 460, 168, cream);
    for (let x = 62; x < 490; x += 14)
      for (let y = 193; y < 339; y += 14) dot(x, y, 0.8, faint);
    // A schematic glider. The fourth pair instead has a moved point.
    if (s !== 3) {
      const pts = [
        [134, 271],
        [405, 206],
        [255, 312],
        [216, 277],
        [134, 271],
      ];
      for (let j = 1; j < pts.length; j++)
        rule(...pts[j - 1], ...pts[j], ink, 2);
      rule(216, 277, 405, 206, ink, 2);
      rule(176, 274, 405, 206, pine, 1.35);
      rule(216, 277, 207, 303, ink, 1.8);
      rule(207, 303, 229, 289, ink, 1.8);
      rule(84, 265, 149, 242, rust, 1.7);
      rule(111, 301, 162, 289, rust, 1.7);
      rule(126, 318, 150, 313, rust, 1.7);
      dot(405, 206, 3, rust);
    } else {
      rule(92, 203, 92, 316, ink, 1);
      rule(92, 316, 454, 316, ink, 1);
      for (let j = 0; j < 7; j++) {
        const x = 115 + 50 * j;
        dot(
          x,
          j === 4 && alt ? 285 : [280, 262, 245, 274, 215, 237, 207][j],
          5,
          rust,
        );
        tx(String(j + 1), x - 4, 333, 10, mono);
      }
    }
    tx("01    SETUP", 42, 385, 12, mono, rust);
    const lines = [
      alt
        ? "Turn the back edge up by 0.05 cm."
        : "Turn the back edge up by 0.5 cm.",
      alt ? "Do not add a clip to the nose." : "Do add a clip to the nose.",
      alt
        ? "Set up lane 6 for the next flight."
        : "Set up lane 3 for the next flight.",
      "Inspect the height of each dot before recording a trend.",
    ];
    tx(lines[s], 42, 417, 17, bold);
    tx("Use the same paper and agree on one launch point.", 42, 441, 13);
    rule(40, 464, 500, 464);
    tx("02    OBSERVATION", 42, 495, 12, mono, rust);
    tx(
      s === 2
        ? alt
          ? "Meet by the window at 14.20."
          : "Meet by the window at 14.10."
        : "Sketch the path before you mark the distance.",
      42,
      525,
      15,
      bold,
    );
    tx(
      s === 2
        ? alt
          ? "Bring log C and a pencil."
          : "Bring log B and a pencil."
        : "Compare the last two flights before drawing a conclusion.",
      42,
      549,
    );
    rule(40, 580, 500, 580);
    rule(40, 606, 500, 606);
    rule(40, 632, 500, 632);
    rule(40, 660, 500, 660, ink, 1);
    tx("TinyDelta   /   Practice pages", 40, 683, 11, mono);
    tx("Keep the source.", 390, 683, 11, mono);
  }
  return doc.save();
}

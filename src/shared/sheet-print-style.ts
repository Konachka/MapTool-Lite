/*
 * Long sections flow in two columns across as many pages as they need: nothing here has a fixed
 * height or hides what does not fit.
 */
export const SHEET_PRINT_STYLE = `
@page {
  size: A4;
  margin: 14mm 14mm 16mm;
  @bottom-right {
    content: counter(page) ' / ' counter(pages);
    font: 8pt 'Segoe UI', system-ui, sans-serif;
    color: #5d6b64;
  }
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font: 9.5pt/1.4 'Segoe UI', system-ui, sans-serif;
  color: #1b2824;
  overflow-wrap: anywhere;
  print-color-adjust: exact;
}
h1, h2 { font-family: Georgia, 'Times New Roman', serif; font-weight: 700; }
h1 { font-size: 24pt; line-height: 1.1; }
h2 {
  margin: 4mm 0 1.5mm;
  padding-bottom: 0.75mm;
  font-size: 12.5pt;
  line-height: 1.2;
  border-bottom: 0.4mm solid #96631a;
  break-after: avoid;
  break-inside: avoid;
}
.top { display: flex; gap: 6mm; align-items: center; }
.top img { flex: none; width: 30mm; height: 30mm; object-fit: cover; border-radius: 2mm; }
.summary { margin-top: 1mm; font-size: 11.5pt; }
.facts { margin-top: 1.5mm; color: #44524c; }
.facts span { display: inline-block; margin-right: 4mm; }
.numbers {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  margin-top: 5mm;
  border-block: 0.4mm solid #1b2824;
}
.numbers div { padding: 1.5mm 1mm; text-align: center; }
.numbers div + div { border-left: 0.2mm solid #b5beb8; }
.numbers dt { font-size: 7.5pt; line-height: 1.2; color: #44524c; }
.numbers dd { font: 700 14pt/1.3 Georgia, 'Times New Roman', serif; }
.scores { display: grid; grid-template-columns: 1fr 1.15fr; gap: 8mm; }
table { width: 100%; border-collapse: collapse; }
th { font-size: 7.5pt; font-weight: 400; text-align: left; color: #44524c; }
td, th { padding: 0.7mm 1.5mm 0.7mm 0; vertical-align: top; }
tr { break-inside: avoid; }
tbody tr { border-top: 0.2mm solid #b5beb8; }
.number { width: 1%; min-width: 12mm; text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
td.number { font-weight: 600; }
.number .dot { margin-right: 1mm; }
.skills { columns: 2; column-gap: 6mm; list-style: none; }
.skills li { display: flex; align-items: baseline; gap: 1.5mm; padding: 0.55mm 0; break-inside: avoid; }
.skills li span { flex: 1; }
.dot {
  display: inline-block;
  flex: none;
  width: 2.2mm;
  height: 2.2mm;
  border: 0.3mm solid #1b2824;
  border-radius: 50%;
}
.dot.on { background: #1b2824; }
.dot.ring { width: 3mm; height: 3mm; margin-inline: -0.4mm; padding: 0.4mm; background-clip: content-box; }
.legend { margin-top: 1mm; font-size: 7.5pt; color: #44524c; }
.line { margin-top: 2mm; }
.line > span { display: inline-block; margin-right: 6mm; }
.line span span { margin-left: 2mm; }
.line .dot { margin-left: 1mm; }
.weapons .number { padding-right: 4mm; }
.resources { column-gap: 8mm; }
.resources b { white-space: nowrap; }
.resources small { display: block; color: #44524c; }
.weapons td:first-child { width: 28%; font-weight: 600; }
.weapons td:nth-child(3) { width: 27%; }
.texts { columns: 2; column-gap: 8mm; margin-top: 5mm; }
.texts h2:first-child { margin-top: 0; }
.texts p { white-space: pre-wrap; orphans: 2; widows: 2; }
.texts p + .gap { margin-top: 2mm; }
.texts .lead { break-after: avoid; }
`;

import { labels, units, notes, bands, time } from "./model.js";

// Browser-only OOXML snapshot. ZIP store mode avoids compression dependencies.
function archive(files) {
  let offset = 0;
  const chunks = [],
    dir = [],
    encoder = new TextEncoder();
  const word = (n) => [n & 255, (n >>> 8) & 255],
    long = (n) => [...word(n), ...word(n >>> 16)];
  for (const [path, xml] of Object.entries(files)) {
    const name = encoder.encode(path),
      data = encoder.encode(xml);
    let crc = -1;
    for (const b of data) {
      crc ^= b;
      for (let i = 0; i < 8; i++)
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    const body = [
      ...word(20),
      0,
      0,
      0,
      0,
      0,
      0,
      33,
      0,
      ...long(~crc),
      ...long(data.length),
      ...long(data.length),
      ...word(name.length),
      0,
      0,
    ];
    dir.push(
      80,
      75,
      1,
      2,
      20,
      0,
      ...body,
      ...Array(10).fill(0),
      ...long(offset),
      ...name,
    );
    const header = Uint8Array.of(80, 75, 3, 4, ...body, ...name);
    chunks.push(header, data);
    offset += header.length + data.length;
  }
  const n = Object.keys(files).length;
  const directory = new Uint8Array([
    ...dir,
    80,
    75,
    5,
    6,
    0,
    0,
    0,
    0,
    ...word(n),
    ...word(n),
    ...long(dir.length),
    ...long(offset),
    0,
    0,
  ]);
  const bytes = new Uint8Array(offset + directory.length);
  bytes.set(directory, offset);
  offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
const column = (i) => String.fromCharCode(65 + i);
const esc = (v) => String(v).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const ratio = (a, b) => (a === null ? null : b ? a / b : "—");
const period = (m) => m.name.replace(" ", "-");
const status = (m) => (m.net === null ? "Pending" : "Own-band estimate");
const colors = {
  plain: ["FFFFFF", "172D45"],
  header: ["1F3864", "FFFFFF"],
  teal: ["1F6B75", "FFFFFF"],
  peak: ["FFF3E0", "E65100"],
  normal: ["F3E5F5", "6A1B9A"],
  off: ["E8F5E9", "1B5E20"],
  gen: ["DDEEFF", "1565C0"],
  total: ["FFFDE7", "E65100"],
  use: ["FCE4EC", "880E4F"],
  rt: ["C8E6C9", "1B5E20"],
  bank: ["FFF9C4", "805100"],
  gross: ["FFD8A8", "BF360C"],
  gray: ["DBDBDB", "172D45"],
  abstract: ["26516D", "FFFFFF"],
  pending: ["FFF2CC", "914009"],
};
const bandColors = ["peak", "normal", "off"];
const energyColors = ["gen", "total", "use", "rt", "bank", "gross"];
const energy = (r) => [r.gen, r.gen, r.use, r.rt, r.bank, r.gross];
const splitKeys = ["gen", "use", "rt", "bank"];

// Built-in Excel formats 3, 10 and 14 display grouped kWh, percentages and dates.
// Retain full precision in every numeric cell.
function createStyles() {
  const formats = new Map();
  function style(color = "plain", format = 0, bold = false, align = "general") {
    const id = Object.keys(colors).indexOf(color);
    const font = id * 2 + Number(bold);
    const xf = `<xf xfId="0" fontId="${font}" fillId="${id + 2}" numFmtId="${format}" borderId="0" applyFont="1" applyFill="1" applyAlignment="1" applyNumberFormat="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
    if (!formats.has(xf)) formats.set(xf, formats.size);
    return formats.get(xf);
  }
  style();
  function xml(ns) {
    const fonts = Object.values(colors).flatMap(([, ink]) =>
      ["", "<b/>"].map(
        (b) =>
          `<font>${b}<color rgb="FF${ink}"/><sz val="10"/><name val="Calibri"/></font>`,
      ),
    );
    const fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      ...Object.values(colors).map(
        ([bg]) =>
          `<fill><patternFill patternType="solid"><fgColor rgb="FF${bg}"/></patternFill></fill>`,
      ),
    ];
    return `<styleSheet xmlns="${ns}"><fonts count="${fonts.length}">${fonts.join("")}</fonts><fills count="${fills.length}">${fills.join("")}</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${formats.size}">${[...formats.keys()].join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
  return { style, xml };
}

function sheet(style, widths, frozen, top) {
  const rows = new Map(),
    merges = [];
  function cell(
    r,
    c,
    v,
    color = "plain",
    fmt = 3,
    bold = false,
    span = 1,
    height = 18,
    align = "general",
  ) {
    const ref = column(c) + r;
    if (span > 1)
      merges.push(`<mergeCell ref="${ref}:${column(c + span - 1) + r}"/>`);
    if (!rows.has(r)) rows.set(r, { cells: [], height });
    const row = rows.get(r);
    row.height = Math.max(row.height, height);
    const numeric = typeof v === "number";
    const index = style(
      v === null ? "pending" : color,
      numeric ? fmt : 0,
      bold || v === null,
      align,
    );
    const body = numeric
      ? `><v>${v}</v>`
      : ` t="inlineStr"><is><t>${esc(v ?? "Pending")}</t></is>`;
    row.cells[c] = `<c r="${ref}" s="${index}"${body}</c>`;
  }
  function header(r, items, color = "header", height = 36) {
    items.forEach((v, c) => cell(r, c, v, color, 0, true, 1, height, "center"));
  }
  function xml(ns) {
    const cols = widths
      .map(
        (w, i) =>
          `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
      )
      .join("");
    const data = [...rows]
      .sort(([a], [b]) => a - b)
      .map(
        ([r, row]) =>
          `<row r="${r}" ht="${row.height}" customHeight="1">${row.cells.join("")}</row>`,
      )
      .join("");
    return `<worksheet xmlns="${ns}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" zoomScale="85" workbookViewId="0"><pane xSplit="${frozen}" ySplit="${top}" topLeftCell="${column(frozen)}${top + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${data}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join("")}</mergeCells>` : ""}<pageSetup orientation="landscape" paperSize="8" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }
  return { cell, header, xml };
}

function monthly(style, m, [source, mw, uplift, load, cap]) {
  const page = sheet(style, [8, 11, 14, ...Array(23).fill(15)], 3, 4);
  const { cell, header } = page;
  const title = (r, v, color = "header") =>
    cell(r, 0, v, color, 0, true, 9, 25);
  const line = (r, label, value, color = "plain", bold = false) => {
    cell(r, 0, label, color, 0, bold, 6, 21);
    cell(r, 6, value, color, 3, bold, 3);
  };
  title(
    1,
    `Settlement — ${period(m)} | ${mw} MW Solar Only | ${m.days} days | ${load.toLocaleString("en-US", { maximumSignificantDigits: 16 })} kWh per 15-minute slot`,
  );
  title(
    2,
    `Source ${source} MW · Uplift ${uplift}% · Uniform daily profile · 15% loss unverified, no additional loss applied`,
    "teal",
  );
  ["Generation", "Consumption", "RT Settlement", "Balance for Banking"].forEach(
    (v, i) =>
      cell(2, 14 + i * 3, v + " (kWh)", "teal", 0, true, 3, 24, "center"),
  );
  header(
    4,
    [
      "Slot",
      "Time",
      "TOD",
      "Solar Gen (kWh)",
      "Total Gen (kWh)",
      "Assumed Demand (kWh)",
      "RT Settled (kWh)",
      "Balance for Banking (kWh)",
      "Gross Draw (kWh)",
      `Ref ${source} MW Solar`,
      "Daily Solar kWh",
      "Daily RT kWh",
      "Daily Surplus kWh",
      "Daily Draw kWh",
      ...splitKeys.flatMap(() => bands),
    ],
    "header",
    46,
  );
  m.slots.forEach((s, i) => {
    const r = i + 5;
    cell(r, 0, i + 1, bandColors[s.b], 0);
    cell(r, 1, time(i), bandColors[s.b]);
    cell(r, 2, bands[s.b], "plain", 0, true);
    energy(s).forEach((v, j) => cell(r, j + 3, v, energyColors[j]));
    cell(r, 9, s.j, "gen");
    [s.gen, s.rt, s.bank, s.gross].forEach((v, j) =>
      cell(r, 10 + j, v / m.days, "gen"),
    );
    splitKeys.forEach((k, j) =>
      bands.forEach((_, b) =>
        cell(r, 14 + j * 3 + b, b === s.b ? s[k] : "", k),
      ),
    );
  });
  [...m.tod, m].forEach((t, b) => {
    const color = b === 3 ? "header" : bandColors[b];
    cell(
      102 + b,
      0,
      b === 3 ? "MONTH TOTAL — " + period(m) : bands[b] + " — Month Total",
      color,
      0,
      true,
      3,
      26,
    );
    energy(t).forEach((v, j) => cell(102 + b, 3 + j, v, color, 3, true));
  });
  splitKeys.forEach((k, j) =>
    m.tod.forEach((t, b) => cell(105, 14 + j * 3 + b, t[k], "header", 3, true)),
  );
  line(106, "Monthly Generation", m.gen, "gen", true);
  title(
    107,
    "DRAFT — " + status(m) + " · Banking priority and carry-forward unresolved",
    "teal",
  );
  title(108, `STEP 1 — BANKING (${cap}% cap of monthly consumption)`);
  line(109, "Monthly Consumption", m.use, "use");
  line(110, cap + "% Banking Cap", m.cap, "gen");
  [2, 1, 0].forEach((b, i) =>
    line(
      111 + i,
      "Banked — " + bands[b] + " (before cap)",
      m.tod[b].bank,
      "bank",
    ),
  );
  line(114, "Total bank surplus before cap", m.bank, "bank", true);
  line(115, "Estimated own-band set-off", m.settled, "rt");
  line(116, "Above cap — deemed unsettled", m.excess, "gross");
  title(118, "STEP 2 — ELIGIBILITY CHECK · Legacy secondary set-offs excluded");
  [2, 1, 0].forEach((b, i) =>
    line(119 + i, bands[b] + " gross draw", m.tod[b].gross, "gross"),
  );
  title(
    122,
    m.reasons.join(" · ") || "Surplus fits the cap and each band’s gross draw.",
    "teal",
  );
  title(124, "FINAL POSITION — ESTIMATE ONLY");
  m.tod.forEach((t, b) =>
    line(125 + b, "Estimated unsettled — " + bands[b], t.unsettled, "gross"),
  );
  line(128, "Total estimated unsettled", m.unsettled, "gross", true);
  line(129, "Estimated net DISCOM drawal", m.net, "teal", true);
  title(132, "TOD MONTHLY ABSTRACT — " + period(m).toUpperCase());
  ["Generation", "Consumption", "TOD Settlement", "Banked"].forEach(
    (label, j) => {
      const k = splitKeys[j];
      m.tod.forEach((t, b) =>
        line(133 + j * 4 + b, label + " — " + bands[b], t[k], k),
      );
      line(136 + j * 4, "Total " + label, m[k], k, true);
    },
  );
  m.tod.forEach((t, b) => {
    line(149 + b, "Banked Settled — " + bands[b], t.settled, "rt");
    line(152 + b, "Banked Unsettled — " + bands[b], t.unsettled, "gross");
  });
  title(
    155,
    "Estimate from current-month surplus and shortfall only. No opening balance or intra-month sequence.",
    "teal",
  );
  title(
    156,
    "Pending if the cap is exceeded or own-band shortfall is insufficient. Cross-band allocation is unresolved.",
    "teal",
  );
  title(158, "TOTAL SETTLEMENT = TOD + BANKED SETTLED (ESTIMATE)", "rt");
  cell(159, 0, "TOD Period", "rt", 0, true, 6);
  cell(159, 6, "Settlement (kWh)", "rt", 0, true, 3);
  cell(159, 14, "% of Period Generation", "rt", 0, true, 3);
  [...m.tod, m].forEach((t, b) => {
    line(160 + b, bands[b] || "Total Settlement", t.cover, "rt", b === 3);
    cell(160 + b, 14, ratio(t.cover, t.gen), "rt", 10, b === 3, 3);
  });
  return page;
}
function annual(style, { months, year }, params) {
  const page = sheet(style, [22, ...Array(12).fill(18)], 2, 1);
  const { cell, header } = page;
  header(
    1,
    [
      "Month",
      "Solar Gen",
      "Total Gen",
      "Demand",
      "RT Settled",
      "Balance Generation",
      "Gross Draw",
      "Lapse (legacy draft)",
      "DISCOM (legacy draft)",
      "Bank set-off estimate",
      "Solar coverage estimate",
      "DISCOM draw estimate",
      "Draw below 20%?",
    ],
    "gray",
    44,
  );
  [...months, year].forEach((m, i) => {
    const draw = ratio(m.net, m.use);
    const row = [
      i === 12 ? "ANNUAL TOTAL" : period(m),
      ...energy(m),
      "Excluded",
      "Excluded",
      m.settled,
      ratio(m.cover, m.use),
      draw,
      typeof draw === "number" ? (draw < 0.2 ? "Yes" : "No") : draw,
    ];
    row.forEach((v, c) =>
      cell(
        i + 2,
        c,
        v,
        i === 12 ? "abstract" : c === 0 ? "gray" : "plain",
        c === 10 || c === 11 ? 10 : 3,
        i === 12 || c === 0,
      ),
    );
  });
  const pending = months.filter((m) => m.net === null).map(period);
  cell(
    16,
    0,
    "Modeled kWh · Current-month estimates only. Legacy lapse and DISCOM calculations are excluded.",
    "teal",
    0,
    true,
    13,
    24,
  );
  cell(
    17,
    0,
    pending.length
      ? "Pending — " +
          pending.join(", ") +
          ". Dependent annual results remain Pending."
      : "Own-band estimate for all months.",
    "abstract",
    0,
    true,
    13,
    30,
  );
  cell(
    18,
    0,
    "Scenario snapshot · Change inputs in the dashboard and export again",
    "header",
    0,
    true,
    5,
    30,
  );
  params.forEach((v, i) => {
    cell(19 + i, 0, labels[i], "gen", 0, true, 2);
    cell(19 + i, 2, v, "plain", 0);
    cell(19 + i, 3, units[i]);
  });
  notes.forEach((v, i) =>
    cell(18 + i, 5, v, i % 2 ? "plain" : "gen", 0, false, 8, 22),
  );
  cell(
    25,
    0,
    "Source · DRAFT solar monthly tabs, J5:J100 (kWh).",
    "gray",
    0,
    false,
    5,
  );
  cell(
    26,
    0,
    "Daily Estimates contains uniform averages only.",
    "gray",
    0,
    false,
    5,
  );
  cell(
    27,
    0,
    "— indicates an undefined percentage (zero denominator).",
    "gray",
    0,
    false,
    5,
  );
  cell(30, 0, "ANNUAL TOD ABSTRACT", "abstract", 0, true, 2, 26);
  cell(30, 2, "JUL 2025 – JUN 2026", "abstract", 0, true, 8);
  header(
    31,
    [
      "TOD Period",
      "Generation (kWh)",
      "Consumption (kWh)",
      "TOD Settlement (kWh)",
      "Banked (kWh)",
      "Banked Settled (kWh)",
      "Total Settlement (kWh)",
      "% of Generation",
      "% of Consumption",
      "TOD-only coverage (minimum)",
    ],
    "abstract",
    48,
  );
  [...year.tod, year].forEach((t, b) => {
    const row = [
      bands[b] || "ANNUAL TOTAL",
      t.gen,
      t.use,
      t.rt,
      t.bank,
      t.settled,
      t.cover,
      ratio(t.cover, t.gen),
      ratio(t.cover, t.use),
      ratio(t.rt, t.use),
    ];
    row.forEach((v, c) =>
      cell(
        32 + b,
        c,
        v,
        b === 3
          ? "abstract"
          : [
              "plain",
              "gen",
              "use",
              "rt",
              "bank",
              "rt",
              "rt",
              "gen",
              "use",
              "rt",
            ][c],
        c >= 7 ? 10 : 3,
        b === 3,
      ),
    );
  });
  cell(
    36,
    0,
    "Annual settlement includes only estimated eligible banked energy. No verified settlement outcome is implied.",
    "teal",
    0,
    true,
    10,
    24,
  );
  return page;
}

function daily(style, months) {
  const page = sheet(style, Array(10).fill(17), 1, 1);
  page.header(1, [
    "Date",
    "Days",
    "Solar Gen",
    "Total Gen",
    "Demand",
    "RT Settled",
    "Surplus",
    "Gross Draw",
    "Est. unsettled",
    "Est. net draw",
  ]);
  // Excel dates count days since 1899-12-30 for the modeled period.
  const first = (Date.UTC(2025, 6, 1) - Date.UTC(1899, 11, 30)) / 86400000;
  let r = 2;
  for (const m of months) {
    for (let i = 0; i < m.days; i++, r++) {
      page.cell(r, 0, first + r - 2, "gray", 14);
      page.cell(r, 1, m.days);
      [...energy(m), m.unsettled, m.net].forEach((v, j) =>
        page.cell(r, j + 2, v === null ? null : v / m.days, energyColors[j]),
      );
    }
  }
  return page;
}

function workbook(model, params) {
  const styles = createStyles();
  const sheets = Object.fromEntries(
    model.months.map((m) => [
      "Solar-" + period(m),
      monthly(styles.style, m, params),
    ]),
  );
  sheets["Annual Summary"] = annual(styles.style, model, params);
  sheets["Daily Estimates"] = daily(styles.style, model.months);
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const relationships = (rows) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    rows
      .map(
        ([type, target], i) =>
          `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${target}"/>`,
      )
      .join("") +
    "</Relationships>";
  const names = Object.keys(sheets),
    files = {
      "_rels/.rels": relationships([["officeDocument", "xl/workbook.xml"]]),
      "xl/_rels/workbook.xml.rels": relationships([
        ...names.map((_, i) => [
          "worksheet",
          "worksheets/sheet" + (i + 1) + ".xml",
        ]),
        ["styles", "styles.xml"],
      ]),
      "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"${name === "Daily Estimates" ? ' state="hidden"' : ""}/>`).join("")}</sheets></workbook>`,
      "xl/styles.xml": styles.xml(main),
    };
  files["[Content_Types].xml"] =
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    ["workbook", "styles", ...names.map((_, i) => "worksheets/sheet" + (i + 1))]
      .map(
        (p, i) =>
          `<Override PartName="/xl/${p}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${["sheet.main", "styles"][i] || "worksheet"}+xml"/>`,
      )
      .join("") +
    "</Types>";
  names.forEach((name, i) => {
    files["xl/worksheets/sheet" + (i + 1) + ".xml"] = sheets[name].xml(main);
  });
  return archive(files);
}
export { workbook };

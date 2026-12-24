export const UA = "mountain-trip-cameras/1.0 (+https://github.com/unaventure/mountain-trip-cameras)";

async function get(url, accept, timeoutMs) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: accept },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}
export const fetchJson = async (url, ms = 20000) => (await get(url, "application/json", ms)).json();
export const fetchText = async (url, ms = 25000) => (await get(url, "text/html", ms)).text();

const ENT = { Prime: "″", prime: "′", deg: "°", "#176": "°", "#039": "'", apos: "'", eacute: "é", nbsp: " ", amp: "&", quot: '"', "#39": "'", rsquo: "’", "#8217": "’", lsquo: "‘", "#8216": "‘", ldquo: "“", "#8220": "“", rdquo: "”", "#8221": "”", ndash: "–", "#8211": "–", mdash: "—", "#8212": "—", "#8243": "″", hellip: "…", "#8230": "…", lt: "<", gt: ">", "#038": "&" };
export const decode = (s) => String(s ?? "").replace(/&(#?\w+);/g, (m, k) => ENT[k] ?? m);
export const stripHtml = (s) => decode(String(s ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export function paragraphs(html) {
  return decode(
    String(html ?? "")
      .replace(/<\s*br\s*\/?\s*>/gi, "\n")
      .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, "\n\n")
      .replace(/<\s*li[^>]*>/gi, "\n• ")
      .replace(/<[^>]+>/g, "")
  )
    .split(/\n+/)
    .map((p) => p.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean);
}
export const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** Parse the JSON value that starts at `from` in a page's source. Never evaluates page code. */
export function jsonAt(src, from) {
  const open = src[from];
  const close = open === "{" ? "}" : "]";
  let depth = 0, inStr = false;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(src.slice(from, i + 1));
  }
  throw new Error("Unterminated JSON in page");
}
export function assignedJson(src, name) {
  const at = src.indexOf(name + " =");
  if (at < 0) throw new Error(`${name} not found in page`);
  return jsonAt(src, src.indexOf("{", at));
}

/** Every adapter returns this shape. Unknown values stay null: never invent a zero. */
export function report(r) {
  const areas = r.areas || [];
  const lifts = areas.flatMap((a) => a.lifts);
  const is = (re) => lifts.filter((l) => re.test(l.status)).length;
  for (const a of areas) {
    a.liftsOpen = a.lifts.filter((l) => /^(open|scheduled)$/i.test(l.status)).length;
    a.liftsTotal = a.lifts.length;
  }
  return {
    updatedAt: null, updatedText: null, asOf: null, mode: "live", conditions: null, alert: null,
    trailsOpen: null, trailsTotal: null, snow: [], note: [],
    liftsOpen: lifts.length ? is(/^(open|scheduled)$/i) : null,
    liftsOnHold: is(/hold|delay/i),
    liftsTotal: lifts.length || null,
    ...r, areas,
  };
}

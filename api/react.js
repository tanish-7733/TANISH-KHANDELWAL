// Reactions (like / fire / clap) for each video. Uses the same Upstash Redis as api/views.js.
// GET  /api/react?v=<videoId>              -> { counts: { like, fire, clap } }
// POST { v, r, on }  (on=true adds, false removes) -> { counts }
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const KINDS = ["like", "fire", "clap"];

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmd)
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
async function counts(key) {
  const flat = (await redis(["HGETALL", key])) || [];
  const out = { like: 0, fire: 0, clap: 0 };
  for (let i = 0; i < flat.length; i += 2) if (KINDS.includes(flat[i])) out[flat[i]] = Math.max(0, Number(flat[i + 1]) || 0);
  return out;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN) return res.status(200).json({ counts: null });
  try {
    let v, r, on, name, title;
    if (req.method === "POST") {
      let b = req.body;
      if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      ({ v, r, on, name, title } = b || {});
    } else v = (req.query || {}).v;
    v = String(v || "");
    if (req.method !== "POST" && v.includes(",")) {
      // batch: /api/react?v=id1,id2,...  -> { all: { id1: counts, ... } }
      const ids = v.split(",").slice(0, 40).filter(x => /^[\w.\/-]{1,80}$/.test(x));
      const all = {};
      await Promise.all(ids.map(async id => { all[id] = await counts("tk:react:" + id); }));
      return res.status(200).json({ all });
    }
    if (!/^[\w.\/-]{1,80}$/.test(v)) return res.status(200).json({ counts: null });
    const key = "tk:react:" + v;
    if (req.method === "POST" && KINDS.includes(r)) {
      const cur = Number((await redis(["HGET", key, r])) || 0);
      if (on) await redis(["HINCRBY", key, r, 1]);
      else if (cur > 0) await redis(["HINCRBY", key, r, -1]);
      // activity log, only Tanish can read it (api/admin.js)
      const clean = x => String(x || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
      const entry = JSON.stringify({ t: Date.now(), v, title: clean(title), r, on: !!on, name: clean(name) });
      await redis(["LPUSH", "tk:reactlog", entry]);
      await redis(["LTRIM", "tk:reactlog", 0, 1999]);
    }
    return res.status(200).json({ counts: await counts(key) });
  } catch (e) {
    return res.status(200).json({ counts: null });
  }
};

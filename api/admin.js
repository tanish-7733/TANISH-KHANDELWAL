// Private list of who reacted. Needs the env var ADMIN_KEY in Vercel.
// GET /api/admin  with header  x-admin-key: <ADMIN_KEY>
const crypto = require("crypto");
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

function same(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const key = process.env.ADMIN_KEY;
  if (!key) return res.status(503).json({ error: "ADMIN_KEY is not set in Vercel yet." });
  if (!same(req.headers["x-admin-key"] || "", key)) return res.status(401).json({ error: "Wrong password." });
  if (!URL_ || !TOKEN) return res.status(503).json({ error: "Redis is not connected." });
  try {
    const r = await fetch(URL_, {
      method: "POST",
      headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify(["LRANGE", "tk:reactlog", 0, 1999])
    });
    const j = await r.json();
    const log = (j.result || []).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean);
    return res.status(200).json({ log });
  } catch (e) {
    return res.status(500).json({ error: "Could not read the log." });
  }
};

// Visitor counter for the portfolio.
// Stores two numbers in Upstash Redis (connect it from the Vercel dashboard: Storage > Upstash Redis).
// POST  -> counts a visit and returns the totals.  GET -> returns the totals only.
const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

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

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN) return res.status(200).json({ visitors: null, views: null });
  try {
    if (req.method === "POST") {
      let body = req.body;
      if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
      const returning = !!(body && body.returning);
      const views = await redis(["INCR", "tk:views"]);
      const visitors = returning ? Number(await redis(["GET", "tk:visitors"])) || 0 : await redis(["INCR", "tk:visitors"]);
      return res.status(200).json({ visitors, views });
    }
    const [visitors, views] = await Promise.all([redis(["GET", "tk:visitors"]), redis(["GET", "tk:views"])]);
    return res.status(200).json({ visitors: Number(visitors) || 0, views: Number(views) || 0 });
  } catch (e) {
    return res.status(200).json({ visitors: null, views: null });
  }
};

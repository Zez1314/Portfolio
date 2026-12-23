// Endpoint: POST /api/review
// Recebe uma avaliação e envia-a para o canal #reviews do Discord, pendente de aprovação.
// NÃO publica nada no site: tu decides depois quais acrescentas à lista REVIEWS no index.html.
// O link do webhook fica guardado na Vercel (variável DISCORD_REVIEW_WEBHOOK) e NUNCA vai para o site.
const HOOK = /^https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;
const oneLine = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const multiLine = (v, n) => String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
const ID_RE = /^\d{17,20}$/, USER_RE = /^[A-Za-z0-9_.#-]{2,40}$/;

const hits = new Map();
function tooMany(key) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < 600000);
  list.push(now); hits.set(key, list);
  if (hits.size > 500) hits.clear();
  return list.length > 3;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false, error: "method" }); }

  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ ok: false, error: "origin" }); } catch (e) { return res.status(403).json({ ok: false, error: "origin" }); } }

  const hook = String(process.env.DISCORD_REVIEW_WEBHOOK || "").trim();
  if (!HOOK.test(hook)) return res.status(503).json({ ok: false, error: "not_configured" });

  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  if (b.website || Number(b.elapsed) < 1500) return res.status(200).json({ ok: true });

  const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0] || "unknown").trim();
  if (tooMany(ip)) return res.status(429).json({ ok: false, error: "too_many" });

  const id = oneLine(b.discordId, 20), user = oneLine(b.discordUsername, 40);
  const review = multiLine(b.review, 600), ratingRaw = oneLine(b.rating, 3);
  const rating = /^\d{1,2}$/.test(ratingRaw) ? parseInt(ratingRaw, 10) : -1;

  const bad = f => res.status(400).json({ ok: false, error: "invalid", field: f });
  if (!ID_RE.test(id)) return bad("discordId");
  if (!USER_RE.test(user)) return bad("discordUsername");
  if (!review) return bad("review");
  if (rating < 0 || rating > 10) return bad("rating");

  const fields = [
    { name: "Rating", value: rating + " / 10", inline: true },
    { name: "Discord Username", value: "`" + user + "`", inline: true },
    { name: "Discord ID", value: "`" + id + "`", inline: true },
    { name: "Review", value: review },
    { name: "Profile", value: "https://discord.com/users/" + id }
  ];

  try {
    const r = await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Portfolio · Reviews",
        allowed_mentions: { parse: [] },
        embeds: [{ title: "New review (pending approval)", description: "Not published on the website until you approve it.", color: 0x5eead4, fields, timestamp: new Date().toISOString() }]
      })
    });
    if (!r.ok) return res.status(502).json({ ok: false, error: "discord" });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: "network" });
  }
};

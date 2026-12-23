// Endpoint: POST /api/request-test
// Recebe o formulário "Request a Test" e envia-o para o canal #request-a-test do Discord.
// O link do webhook fica guardado na Vercel (variável DISCORD_REQUEST_WEBHOOK) e NUNCA vai para o site.
const HOOK = /^https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;
const oneLine = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const multiLine = (v, n) => String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
const hostIs = (v, hosts) => { try { const u = new URL(v); return u.protocol === "https:" && hosts.some(h => u.hostname === h || u.hostname.endsWith("." + h)); } catch (e) { return false; } };
const ID_RE = /^\d{17,20}$/, USER_RE = /^[A-Za-z0-9_.#-]{2,40}$/;

// limite simples por pessoa: 3 pedidos em 10 minutos (aproximado, por instância da função)
const hits = new Map();
function tooMany(key) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < 600000);
  list.push(now); hits.set(key, list);
  if (hits.size > 500) hits.clear();
  return list.length > 3;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ ok: false, error: "method" }); }

  // só aceita pedidos feitos a partir do próprio site
  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ ok: false, error: "origin" }); } catch (e) { return res.status(403).json({ ok: false, error: "origin" }); } }

  const hook = String(process.env.DISCORD_REQUEST_WEBHOOK || "").trim();
  if (!HOOK.test(hook)) return res.status(503).json({ ok: false, error: "not_configured" });

  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  // robôs: preenchem o campo escondido "website" ou enviam depressa demais -> finge que correu bem
  if (b.website || Number(b.elapsed) < 1500) return res.status(200).json({ ok: true });

  const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0] || "unknown").trim();
  if (tooMany(ip)) return res.status(429).json({ ok: false, error: "too_many" });

  const id = oneLine(b.discordId, 20), user = oneLine(b.discordUsername, 40);
  const message = multiLine(b.message, 900), roblox = oneLine(b.robloxServer, 300);
  const gameDiscord = oneLine(b.gameDiscord, 300), deadline = oneLine(b.deadline, 60);
  const plats = (Array.isArray(b.platforms) ? b.platforms : []).filter(p => ["PC", "Mobile", "Console"].includes(p));

  const bad = f => res.status(400).json({ ok: false, error: "invalid", field: f });
  if (!ID_RE.test(id)) return bad("discordId");
  if (!USER_RE.test(user)) return bad("discordUsername");
  if (!message) return bad("message");
  if (!hostIs(roblox, ["roblox.com"])) return bad("robloxServer");
  if (gameDiscord && !hostIs(gameDiscord, ["discord.gg", "discord.com", "discordapp.com"])) return bad("gameDiscord");

  const fields = [{ name: "Message", value: message }, { name: "Roblox Game Server", value: roblox }];
  if (gameDiscord) fields.push({ name: "Game Discord Server", value: gameDiscord });
  if (plats.length) fields.push({ name: "Platforms", value: plats.join(", "), inline: true });
  if (deadline) fields.push({ name: "Deadline", value: deadline, inline: true });
  fields.push({ name: "Discord Username", value: "`" + user + "`", inline: true });
  fields.push({ name: "Discord ID", value: "`" + id + "`", inline: true });
  fields.push({ name: "Profile", value: "https://discord.com/users/" + id });

  try {
    const r = await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Portfolio · Requests",
        allowed_mentions: { parse: [] },      // nunca faz @menções, mesmo que o texto tenha @everyone
        embeds: [{ title: "New test request", color: 0x7cc4ff, fields, timestamp: new Date().toISOString() }]
      })
    });
    if (!r.ok) return res.status(502).json({ ok: false, error: "discord" });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: "network" });
  }
};

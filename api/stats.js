// Função gratuita da Vercel: vai buscar os números do Roblox e do Discord
// e devolve-os ao site (o browser não os consegue pedir diretamente ao Roblox).
const get = async (url) => {
  const r = await fetch(url, { headers: { "User-Agent": "portfolio-stats" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
};

module.exports = async (req, res) => {
  const { place, invite } = req.query || {};
  const out = {};
  const tasks = [];

  if (/^\d{1,20}$/.test(place || "")) {
    tasks.push((async () => {
      const u = await get(`https://apis.roblox.com/universes/v1/places/${place}/universe`);
      const id = u.universeId;
      const [g, t] = await Promise.allSettled([
        get(`https://games.roblox.com/v1/games?universeIds=${id}`),
        get(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${id}&returnPolicy=PlaceHolder&size=256x256&format=Png&isCircular=false`)
      ]);
      if (g.status === "fulfilled" && g.value.data && g.value.data[0]) {
        const d = g.value.data[0];
        out.playing = d.playing; out.visits = d.visits; out.favorites = d.favoritedCount;
      }
      if (t.status === "fulfilled" && t.value.data && t.value.data[0]) out.thumb = t.value.data[0].imageUrl;
    })());
  }

  if (/^[A-Za-z0-9-]{2,32}$/.test(invite || "")) {
    tasks.push((async () => {
      const d = await get(`https://discord.com/api/v10/invites/${invite}?with_counts=true`);
      out.members = d.approximate_member_count; out.online = d.approximate_presence_count;
    })());
  }

  await Promise.allSettled(tasks);
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
  res.status(200).json(out);
};

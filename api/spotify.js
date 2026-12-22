export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  try {
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(
            process.env.SPOTIFY_CLIENT_ID +
              ":" +
              process.env.SPOTIFY_CLIENT_SECRET
          ).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: process.env.SPOTIFY_REFRESH_TOKEN,
      }),
    });

    if (!tokenRes.ok) {
      // invalid_grant here means the refresh token expired (Spotify's limit is 6 months)
      console.error("Spotify token error", tokenRes.status, await tokenRes.text());
      return res.status(502).json({ error: "spotify_token_failed" });
    }

    const token = await tokenRes.json();

    const nowPlaying = await fetch(
      "https://api.spotify.com/v1/me/player/currently-playing",
      { headers: { Authorization: `Bearer ${token.access_token}` } }
    );

    if (nowPlaying.status === 204) {
      return res.status(200).json({ playing: false });
    }

    if (!nowPlaying.ok) {
      console.error("Spotify player error", nowPlaying.status, await nowPlaying.text());
      return res.status(502).json({ error: "spotify_player_failed" });
    }

    const data = await nowPlaying.json();
    const song = data.item;

    // Ads and podcasts don't come back as a normal track
    if (!song || !song.artists) {
      return res.status(200).json({ playing: false });
    }

    return res.status(200).json({
      playing: data.is_playing,
      title: song.name,
      artist: song.artists.map((a) => a.name).join(", "),
      albumArt: song.album?.images?.[0]?.url ?? null,
      url: song.external_urls?.spotify ?? null,
      progressMs: data.progress_ms ?? 0,
      durationMs: song.duration_ms,
    });
  } catch (err) {
    console.error("Spotify request failed", err);
    return res.status(502).json({ error: "spotify_unreachable" });
  }
}

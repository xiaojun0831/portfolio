const spotify = {
  card: document.getElementById("spotify-card"),
  art: document.getElementById("spotify-art"),
  label: document.getElementById("spotify-label"),
  title: document.getElementById("spotify-title"),
  artist: document.getElementById("spotify-artist"),
  fill: document.getElementById("spotify-fill"),
  elapsed: document.getElementById("spotify-elapsed"),
  duration: document.getElementById("spotify-duration"),
};

let track = null; // the song on the card, with the time it was fetched

function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function showMessage(label, message) {
  track = null;
  spotify.card.className = "spotify-card is-empty";
  spotify.card.removeAttribute("href");
  spotify.label.textContent = label;
  spotify.title.textContent = message;
  spotify.artist.textContent = "";
}

function showTrack(data) {
  const isNewSong = !track || track.title !== data.title;
  track = { ...data, fetchedAt: Date.now() };
  spotify.card.className = "spotify-card" + (data.playing ? " is-playing" : "");
  if (data.url) spotify.card.href = data.url;
  else spotify.card.removeAttribute("href");

  spotify.label.textContent = data.playing ? "Now playing" : "Paused";
  spotify.title.textContent = data.title;
  if (isNewSong) {
    // Restart the neon flicker
    spotify.title.classList.remove("is-new");
    void spotify.title.offsetWidth;
    spotify.title.classList.add("is-new");
  }
  spotify.artist.textContent = data.artist;
  spotify.duration.textContent = formatTime(data.durationMs);

  const art = data.albumArt ? `url("${data.albumArt}")` : "none";
  spotify.art.style.backgroundImage = art;
  updateProgress();
}

function updateProgress() {
  if (!track) return;
  const moved = track.playing ? Date.now() - track.fetchedAt : 0;
  const now = Math.min(track.progressMs + moved, track.durationMs);
  spotify.elapsed.textContent = formatTime(now);
  spotify.fill.style.transform = `scaleX(${now / track.durationMs})`;
}

async function loadSpotify() {
  try {
    const res = await fetch("/api/spotify");
    if (!res.ok) throw new Error(`Spotify API returned ${res.status}`);
    const data = await res.json();

    if (data.title) showTrack(data);
    else showMessage("Spotify", "Not playing anything right now");
  } catch (err) {
    showMessage("Spotify", "Spotify unavailable");
  }
}

loadSpotify();
setInterval(loadSpotify, 30000);
setInterval(updateProgress, 1000);

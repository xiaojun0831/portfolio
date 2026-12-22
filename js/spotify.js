// The Spotify card's logic is in wasm/spotify.c, compiled to wasm/spotify.wasm.
// WebAssembly can't reach the page or the network, so this file does that for it.
const ids = ["card", "art", "label", "title", "artist", "fill", "elapsed", "duration"];
const els = ids.map((id) => document.getElementById("spotify-" + id)); // same order as spotify.c
const [card, art, , title, , fill] = els;

let c; // the functions exported by spotify.c

// A C string is a memory address: read bytes until the \0
function str(ptr) {
  const bytes = new Uint8Array(c.memory.buffer, ptr);
  return new TextDecoder().decode(bytes.subarray(0, bytes.indexOf(0)));
}

const env = {
  set_text: (el, text) => { els[el].textContent = str(text); },
  set_class: (el, name) => { els[el].className = str(name); },
  set_link: (url) => {
    if (str(url)) card.href = str(url);
    else card.removeAttribute("href");
  },
  set_art: (url) => {
    art.style.backgroundImage = str(url) ? `url("${str(url)}")` : "none";
  },
  set_progress: (fraction) => { fill.style.transform = `scaleX(${fraction})`; },
  flicker: () => {
    title.classList.remove("is-new");
    void title.offsetWidth; // restarts the animation
    title.classList.add("is-new");
  },
};

async function loadSpotify() {
  try {
    const res = await fetch("/api/spotify");
    if (!res.ok) throw new Error(`Spotify API returned ${res.status}`);
    const json = new TextEncoder().encode((await res.text()) + "\0");
    if (json.length > c.input_size()) throw new Error("Response too big");
    new Uint8Array(c.memory.buffer).set(json, c.input_buffer());
    c.update(Date.now());
  } catch (err) {
    c.show_error();
  }
}

async function start() {
  try {
    const wasm = await (await fetch("/wasm/spotify.wasm")).arrayBuffer();
    c = (await WebAssembly.instantiate(wasm, { env })).instance.exports;
  } catch (err) {
    title.textContent = "Spotify unavailable";
    return;
  }
  loadSpotify();
  setInterval(loadSpotify, 30000);
  setInterval(() => c.tick(Date.now()), 1000);
}

start();

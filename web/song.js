// The song in standby: what Spotify plays, with its cover and its buttons.
// The laptop asks Spotify. Where there is no laptop, or Spotify is not connected, nothing is shown.

const song = (() => {
const row = $("#song");
let running = false, next, now = null, got = 0, shown;

const place = () => (now.playing ? Math.min(now.long, now.at + performance.now() - got) : now.at);
const clockOf = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
function line() {
  if (!now?.title) return;
  $("#song-line i").style.width = `${(100 * place()) / (now.long || 1)}%`;
  $("#song-at").textContent = clockOf(place());
  $("#song-left").textContent = `-${clockOf(now.long - place())}`;
}
function put() {
  const on = !!now?.connected;
  row.hidden = !on;
  if (!on) return;
  const title = now.title ?? "Nothing is playing", artist = now.title ? now.artist : now.trouble ?? "Start a song in Spotify on any device";
  if ($("#song-title").textContent !== title && !still.matches) $("#song-words").animate({ opacity: [0, 1] }, 600);
  $("#song-title").textContent = title;
  $("#song-artist").textContent = artist;
  const cover = $("#song-cover"), picture = $("img", cover);
  cover.hidden = !now.cover;
  if (now.cover && picture.src !== now.cover) picture.src = now.cover;
  if (shown !== now.cover) {
    shown = now.cover;
    document.dispatchEvent(new Event("cover"));
  }
  if (now.link) cover.href = now.link; else cover.removeAttribute("href");
  const main = $("[data-song=play], [data-song=pause]", row);
  main.dataset.song = now.playing ? "pause" : "play";
  main.setAttribute("aria-label", now.playing ? "Pause" : "Play");
  $("use", main).setAttribute("href", now.playing ? "#i-pause" : "#i-play");
  $("#song-place").hidden = !now.title;
  line();
}
async function look() {
  clearTimeout(next);
  if (!running || document.hidden) return;
  let wait = 15000;
  try {
    const r = await fetch("/song");
    if (r.status === 404) return; // the iPhone version without the laptop has no Spotify
    now = await r.json();
    got = performance.now();
    // Spotify limits how often it may be asked, so the page counts the seconds itself and only looks now and then.
    if (now.playing) wait = Math.min(5000, Math.max(1000, now.long - now.at + 800));
    else if (!now.connected) wait = 60000;
  } catch {
    now &&= { ...now, playing: false, trouble: noAnswer() };
  }
  if (!running) return;
  put();
  clearTimeout(next);
  next = setTimeout(look, wait);
}
for (const b of $$("[data-song]", row)) {
  b.onclick = async () => {
    const what = b.dataset.song;
    if (now?.title && (what === "play" || what === "pause")) { // show it at once, Spotify follows
      now = { ...now, at: place(), playing: what === "play" };
      got = performance.now();
      put();
    }
    try {
      const r = await fetch(`/song/${what}`, { method: "POST" });
      if (!r.ok) toast(await r.text(), true);
    } catch {
      toast(noAnswer(), true);
    }
    clearTimeout(next);
    next = setTimeout(look, 500); // it takes Spotify a moment to change songs
  };
}
setInterval(() => { if (running) line(); }, 1000);
document.addEventListener("visibilitychange", look);
return {
  get cover() { return now?.cover; },
  start() { running = true; look(); },
  stop() { running = false; clearTimeout(next); },
};
})();

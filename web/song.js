// The song in standby: what Spotify plays, with its cover and its buttons.
// The laptop asks Spotify. Where there is no laptop, or Spotify is not connected, nothing is shown.

const song = (() => {
const row = $("#song"), box = $("#standby");
let running = false, next, now = null, got = 0;

const place = () => (now.playing ? Math.min(now.long, now.at + performance.now() - got) : now.at);
function line() {
  if (now?.title) $("#song-line i").style.width = `${(100 * place()) / (now.long || 1)}%`;
}
function put() {
  const on = !!now?.connected;
  row.hidden = !on;
  box.classList.toggle("with-song", on); // the time makes room
  if (!on) return;
  const title = now.title ?? "Nothing is playing", artist = now.title ? now.artist : now.trouble ?? "Start a song in Spotify on any device";
  if ($("#song-title").textContent !== title && !still.matches) $("#song-words").animate({ opacity: [0, 1] }, 600);
  $("#song-title").textContent = title;
  $("#song-artist").textContent = artist;
  const cover = $("#song-cover"), picture = $("img", cover);
  cover.hidden = !now.cover;
  if (now.cover && picture.src !== now.cover) picture.src = now.cover;
  if (now.link) cover.href = now.link; else cover.removeAttribute("href");
  const main = $("[data-song=play], [data-song=pause]", row);
  main.dataset.song = now.playing ? "pause" : "play";
  main.setAttribute("aria-label", now.playing ? "Pause" : "Play");
  $("use", main).setAttribute("href", now.playing ? "#i-pause" : "#i-play");
  $("#song-line").hidden = !now.title;
  line();
}
return {};
})();

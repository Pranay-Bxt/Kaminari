// The song in standby: what Spotify plays, with its cover and its buttons.
// The laptop asks Spotify. Where there is no laptop, or Spotify is not connected, nothing is shown.

const song = (() => {
const row = $("#song"), box = $("#standby");
let running = false, next, now = null, got = 0;

const place = () => (now.playing ? Math.min(now.long, now.at + performance.now() - got) : now.at);
function line() {
  if (now?.title) $("#song-line i").style.width = `${(100 * place()) / (now.long || 1)}%`;
}
return {};
})();

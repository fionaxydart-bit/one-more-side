// Edit these fields to use your own records. All paths are relative to index.html.
const tracks = [
  { title: "Golden Hour", artist: "Original instrumental demo loop", mood: "Warm keys for slow afternoons.", audio: "assets/golden-hour.wav", cover: "assets/golden-hour.svg", color: "#e5ac59", ink: "#24211f" },
  { title: "Blue Window", artist: "Original instrumental demo loop", mood: "A little midnight daydream.", audio: "assets/blue-window.wav", cover: "assets/blue-window.svg", color: "#a7bbe9", ink: "#24211f" },
  { title: "Paper Moon", artist: "Original instrumental demo loop", mood: "Bright plucks and a gentle bounce.", audio: "assets/paper-moon.wav", cover: "assets/paper-moon.svg", color: "#722f37", ink: "#f4ebdd" }
];

const get = (id) => document.getElementById(id);
const audio = get("audio");
const play = get("play");
const seek = get("seek");
const volume = get("volume");
const record = get("record");
const recordChange = get("record-change");
const motion = matchMedia("(prefers-reduced-motion: reduce)");

let active = -1;
let changing = false;
let starting = false;
let fade = 1;
let status = "";
let angle = 0;
let speed = 0;
let spinGoal = 0;
let spinFrame = 0;
let lastFrame = 0;
let rampStart = 0;
let rampSpeed = 0;

function showStatus(message) {
  if (message === status) return;
  status = message;
  get("status").textContent = message;
}

// One audio element owns playback. Selection buttons act on the same element.
const sleeves = tracks.map((track, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sleeve";
  button.setAttribute("aria-pressed", "false");
  button.innerHTML = '<img alt=""><span><span class="tag" hidden>✓ On the platter</span><strong></strong><span class="credit"></span><span class="mood"></span></span>';
  button.querySelector("img").src = track.cover;
  button.querySelector("strong").textContent = track.title;
  button.querySelector(".credit").textContent = track.artist;
  button.querySelector(".mood").textContent = track.mood;
  button.addEventListener("click", () => choose(index));
  get("sleeves").append(button);
  return button;
});

function applyVolume() {
  audio.volume = Number(volume.value) / 100 * fade;
}

function loadTrack(index) {
  const track = tracks[index];
  active = index;
  get("title").textContent = track.title;
  get("artist").textContent = track.artist;
  record.style.setProperty("--record-color", track.color);
  record.style.setProperty("--label-ink", track.ink);
  sleeves.forEach((sleeve, position) => {
    const selected = position === active;
    sleeve.setAttribute("aria-pressed", String(selected));
    sleeve.querySelector(".tag").hidden = !selected;
  });
  seek.disabled = true;
  seek.value = 0;
  get("elapsed").textContent = "0:00";
  get("duration").textContent = "–:––";
  audio.src = track.audio;
  audio.load();
}

function lockControls() {
  // aria-disabled keeps keyboard focus on the control that started the change.
  for (const button of [play, get("previous"), get("next"), ...sleeves]) {
    button.setAttribute("aria-disabled", String(changing || starting));
  }
  seek.disabled = changing || !Number.isFinite(audio.duration);
}

function fadeOut() {
  if (audio.paused) return Promise.resolve();
  const start = performance.now();
  return new Promise((resolve) => {
    function tick(now) {
      fade = Math.max(0, 1 - (now - start) / 180);
      applyVolume();
      if (fade > 0 && !audio.paused) requestAnimationFrame(tick);
      else resolve();
    }
    requestAnimationFrame(tick);
  });
}

function animateRecord(keyframes, duration, fill = "none") {
  if (motion.matches) return;
  return recordChange.animate(keyframes, {
    duration, easing: "cubic-bezier(.32,.05,.23,1)", fill
  });
}

async function choose(index) {
  if (changing || starting || active === index) return;
  changing = true;
  lockControls();
  showStatus("Changing records…");
  let outgoing;
  try {
    // Fade and lift the old record together, then slip the replacement in.
    outgoing = animateRecord([{ opacity: 1 }, { opacity: 0, transform: "translateY(-8%) scale(.93)" }], 270, "forwards");
    await Promise.all([fadeOut(), outgoing?.finished]);
    audio.pause();
    if (Number.isFinite(audio.duration)) audio.currentTime = 0;
    fade = 1;
    applyVolume();
    updatePlayback(false);
    loadTrack(index);
    const incoming = animateRecord([{ opacity: 0, transform: "translateY(6%) scale(.93)" }, { opacity: 1 }], 370);
    outgoing?.cancel();
    await incoming?.finished;
  } finally {
    outgoing?.cancel();
    changing = false;
    lockControls();
    showStatus(audio.error ? "This record couldn’t load. Try again or pick another." : "Ready to play.");
  }
}

// Integrate elapsed time into the same angle across every pause and resume.
function spin(now) {
  const duration = spinGoal ? 1000 : 1380;
  const progress = Math.min((now - rampStart) / duration, 1);
  const eased = progress * progress * (3 - 2 * progress);
  const nextSpeed = rampSpeed + (spinGoal - rampSpeed) * eased;
  angle = (angle + (speed + nextSpeed) / 2 * Math.min(now - lastFrame, 50)) % 360;
  record.style.transform = "rotate(" + angle + "deg)";
  speed = nextSpeed;
  lastFrame = now;
  spinFrame = (speed > 0 || progress < 1) ? requestAnimationFrame(spin) : 0;
}

function setSpin(playing) {
  const goal = playing && !motion.matches ? .2 : 0;
  if (motion.matches) {
    cancelAnimationFrame(spinFrame);
    spinFrame = speed = spinGoal = 0;
    return;
  }
  if (goal === spinGoal) return;
  spinGoal = goal;
  rampSpeed = speed;
  rampStart = lastFrame = performance.now();
  if (!spinFrame) spinFrame = requestAnimationFrame(spin);
}

function updatePlayback(playing) {
  play.setAttribute("aria-label", playing ? "Pause" : "Play");
  get("play-symbol").setAttribute("d", playing ? "M6 5h4v14H6zm8 0h4v14h-4z" : "M8 4v16l12-8z");
  get("arm").classList.toggle("engaged", playing);
  setSpin(playing);
}

async function togglePlayback() {
  if (changing || starting) return;
  if (!audio.paused) {
    audio.pause();
    return;
  }
  if (audio.error) audio.load();
  if (audio.ended) audio.currentTime = 0;
  starting = true;
  lockControls();
  showStatus("Loading audio…");
  try {
    // Call play directly from the visitor's click to honor autoplay restrictions.
    await audio.play();
    if (!audio.paused && !audio.ended) {
      updatePlayback(true);
      showStatus("Now playing.");
    }
  } catch {
    updatePlayback(false);
    showStatus("Playback couldn’t start. Try Play again or pick another record.");
  } finally {
    starting = false;
    lockControls();
  }
}

function timeLabel(seconds) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}

function updateTimeline() {
  if (!Number.isFinite(audio.duration)) return;
  seek.max = audio.duration;
  seek.value = audio.currentTime;
  seek.setAttribute("aria-valuetext", timeLabel(audio.currentTime) + " of " + timeLabel(audio.duration));
  get("elapsed").textContent = timeLabel(audio.currentTime);
  get("duration").textContent = timeLabel(audio.duration);
  seek.disabled = changing;
}

play.addEventListener("click", togglePlayback);
get("previous").addEventListener("click", () => choose((active - 1 + tracks.length) % tracks.length));
get("next").addEventListener("click", () => choose((active + 1) % tracks.length));
volume.addEventListener("input", applyVolume);
seek.addEventListener("input", () => {
  if (!changing && Number.isFinite(audio.duration)) {
    audio.currentTime = Number(seek.value);
    updateTimeline();
  }
});
audio.addEventListener("loadedmetadata", updateTimeline);
audio.addEventListener("durationchange", updateTimeline);
audio.addEventListener("timeupdate", updateTimeline);
audio.addEventListener("pause", () => {
  updatePlayback(false);
  if (!changing && !audio.ended && !audio.error) showStatus("Paused.");
});
audio.addEventListener("waiting", () => {
  if (!changing && !audio.paused) {
    updatePlayback(false);
    // Keep Pause available while an active track buffers.
    play.setAttribute("aria-label", "Pause");
    get("play-symbol").setAttribute("d", "M6 5h4v14H6zm8 0h4v14h-4z");
    showStatus("Buffering audio…");
  }
});
audio.addEventListener("playing", () => {
  if (!changing && !audio.paused) {
    updatePlayback(true);
    showStatus("Now playing.");
  }
});
audio.addEventListener("ended", () => {
  updatePlayback(false);
  if (!changing) showStatus("End of side. Press Play to hear it again.");
});
audio.addEventListener("error", () => {
  updatePlayback(false);
  seek.disabled = true;
  if (!changing) showStatus("This record couldn’t load. Try again or pick another.");
});
motion.addEventListener("change", () => setSpin(!audio.paused && !audio.ended));
applyVolume();
loadTrack(0);

const SETTINGS_DEFAULTS = {
  darkMode: false,
  reduceMotion: false,
  animations: true,
  modernLook: true,
  fasterList: true,
  lazyImages: true,
  measure: true
};
const SETTING_IDS = Object.keys(SETTINGS_DEFAULTS);
const $ = (id) => document.getElementById(id);

async function load() {
  const { settings = {}, trackerBlocking = true, reactionStats = [] } =
    await chrome.storage.local.get(["settings", "trackerBlocking", "reactionStats"]);
  const s = { ...SETTINGS_DEFAULTS, ...settings };

  SETTING_IDS.forEach((id) => ($(id).checked = !!s[id]));
  $("trackerBlocking").checked = trackerBlocking;
  renderStats(reactionStats);
}

function renderStats(list) {
  if (!list.length) {
    $("avg").textContent = "–";
    $("count").textContent = "No reactions measured yet.";
    return;
  }
  const avg = Math.round(list.reduce((sum, r) => sum + r.ms, 0) / list.length);
  $("avg").textContent = avg;
  $("count").textContent = `Based on the last ${list.length} reaction(s).`;
}

async function saveSettings() {
  const settings = {};
  SETTING_IDS.forEach((id) => (settings[id] = $(id).checked));
  await chrome.storage.local.set({ settings });
}

$("trackerBlocking").addEventListener("change", async (e) => {
  const enabled = e.target.checked;
  await chrome.storage.local.set({ trackerBlocking: enabled });
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: enabled ? ["trackers"] : [],
    disableRulesetIds: enabled ? [] : ["trackers"]
  });
});

SETTING_IDS.forEach((id) => $(id).addEventListener("change", saveSettings));

$("reset").addEventListener("click", async () => {
  await chrome.storage.local.set({ reactionStats: [] });
  renderStats([]);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.reactionStats) renderStats(changes.reactionStats.newValue || []);
});

load();

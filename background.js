// Re-applies the saved "block trackers" setting every time the browser starts
// or the extension is installed/updated, because static rulesets reset to
// their manifest default ("enabled") on restart.

const TRACKER_RULESET = "trackers";

async function applyTrackerSetting() {
  const { trackerBlocking = true } = await chrome.storage.local.get("trackerBlocking");
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: trackerBlocking ? [TRACKER_RULESET] : [],
    disableRulesetIds: trackerBlocking ? [] : [TRACKER_RULESET]
  });
}

chrome.runtime.onInstalled.addListener(applyTrackerSetting);
chrome.runtime.onStartup.addListener(applyTrackerSetting);

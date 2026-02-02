const ALARM_NAME = 'autoSuspendCheck';
let tabActivity = {}; // Map tabId -> timestamp

// Initialize
chrome.runtime.onInstalled.addListener(() => {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
    console.log('Quick Tab Suspender: Alarm created');
});

// Track activity
chrome.tabs.onActivated.addListener((activeInfo) => {
    tabActivity[activeInfo.tabId] = Date.now();
});

chrome.tabs.onHighlighted.addListener((highlightInfo) => {
    highlightInfo.tabIds.forEach(id => {
        tabActivity[id] = Date.now();
    });
});

chrome.tabs.onCreated.addListener((tab) => {
    tabActivity[tab.id] = Date.now();
});

chrome.tabs.onRemoved.addListener((tabId) => {
    delete tabActivity[tabId];
});

// Periodic check
chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === ALARM_NAME) {
        const settings = await chrome.storage.local.get({
            autoSuspend: false,
            suspendTime: 30, // minutes
            excludeDomains: ''
        });

        if (!settings.autoSuspend) return;

        const tabs = await chrome.tabs.query({
            audible: false, // Don't suspend playing audio
            active: false, // Don't suspend active tab
            pinned: false  // Don't suspend pinned tabs (safety preference)
        });

        const thresholdMs = settings.suspendTime * 60 * 1000;
        const now = Date.now();
        const excludeList = settings.excludeDomains.split(',').map(d => d.trim()).filter(d => d);

        for (const tab of tabs) {
            // update activity for current tab if missing (e.g. after service worker restart)
            // If missing, assume it was active "now" to be safe and avoid instant discard
            if (!tabActivity[tab.id]) {
                tabActivity[tab.id] = now;
                continue;
            }

            const idleTime = now - tabActivity[tab.id];

            if (idleTime > thresholdMs) {
                // Check domain exclusion
                if (excludeList.some(domain => tab.url.includes(domain))) {
                    continue;
                }

                // Check if already discarded
                if (tab.discarded) continue;

                // Discard
                try {
                    await chrome.tabs.discard(tab.id);
                    console.log(`Discarded tab ${tab.id}: ${tab.title}`);
                } catch (e) {
                    console.warn(`Failed to discard tab ${tab.id}`, e);
                }
            }
        }
    }
});

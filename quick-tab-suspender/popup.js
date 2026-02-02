document.addEventListener('DOMContentLoaded', () => {
    const suspendBtn = document.getElementById('suspend-btn');
    const sessionList = document.getElementById('session-list');
    const emptyState = document.getElementById('empty-state');
    const settingsBtn = document.getElementById('settings-btn');
    const settingsPanel = document.getElementById('settings-panel');

    // Settings inputs
    const autoSuspendToggle = document.getElementById('auto-suspend-toggle');
    const suspendTimeInput = document.getElementById('suspend-time');
    const excludeDomainsInput = document.getElementById('exclude-domains');
    const supportBtn = document.getElementById('support-btn'); // Add this line

    // Load initial state
    loadSessions();
    loadSettings();

    // Event Listeners
    suspendBtn.addEventListener('click', suspendAndSave);
    settingsBtn.addEventListener('click', () => settingsPanel.classList.toggle('hidden'));
    supportBtn.addEventListener('click', () => {
        chrome.tabs.create({ url: 'https://buymeacoffee.com/ishara.madu' });
    });

    // Settings change listeners
    autoSuspendToggle.addEventListener('change', saveSettings);
    suspendTimeInput.addEventListener('change', saveSettings);
    excludeDomainsInput.addEventListener('change', saveSettings);

    async function suspendAndSave() {
        // Get all tabs in current window
        const tabs = await chrome.tabs.query({ currentWindow: true });

        // Filter tabs: exclude active tab and suspended/discarded tabs if we want (but usually we save everything)
        // User requirements: "Excludes the currently active tab"
        const activeTab = tabs.find(t => t.active);
        const tabsToSave = tabs.filter(t => !t.active && !t.pinned); // Optionally skip pinned, but user said handle edge cases. Let's skip pinned for safety or include them? 
        // Plan said "Pinned tabs (skip or warn)". I'll skip pinned to be safe.

        if (tabsToSave.length === 0) {
            alert('No tabs to save!');
            return;
        }

        const sessionName = `Session ${new Date().toLocaleString()}`;
        const sessionData = {
            id: Date.now(),
            name: sessionName,
            date: new Date().toISOString(),
            tabs: tabsToSave.map(t => ({
                title: t.title,
                url: t.url,
                favIconUrl: t.favIconUrl
            }))
        };

        // Save to storage
        const result = await chrome.storage.local.get({ savedSessions: [] });
        const savedSessions = result.savedSessions;
        savedSessions.unshift(sessionData); // Add to top
        await chrome.storage.local.set({ savedSessions });

        // Close saved tabs
        // chrome.tabs.remove accepts valid (not discarded) tab IDs. 
        // Chrome V3: closing discarded tabs is fine.
        const tabIds = tabsToSave.map(t => t.id);
        await chrome.tabs.remove(tabIds);

        // Refresh list
        loadSessions();
    }

    async function loadSessions() {
        const result = await chrome.storage.local.get({ savedSessions: [] });
        const sessions = result.savedSessions;

        sessionList.innerHTML = '';

        if (sessions.length === 0) {
            emptyState.classList.remove('hidden');
        } else {
            emptyState.classList.add('hidden');
            sessions.forEach(session => {
                const li = document.createElement('li');
                li.className = 'session-item';

                // Show first 3 favicons as preview
                const previewTabs = session.tabs.slice(0, 3);
                const previewHtml = previewTabs.map(t =>
                    `<img src="${t.favIconUrl || 'icons/icon16.png'}" alt="" onerror="this.style.display='none'">`
                ).join('');

                const countBadge = session.tabs.length > 3 ? `+${session.tabs.length - 3}` : '';

                li.innerHTML = `
                    <div class="session-header">
                        <span class="session-name" contenteditable="true" data-id="${session.id}">${session.name}</span>
                        <div class="session-meta">${new Date(session.date).toLocaleDateString()} • ${session.tabs.length} tabs</div>
                    </div>
                    <div class="tab-preview">
                        ${previewHtml} ${countBadge}
                    </div>
                    <div class="session-actions">
                        <button class="btn-small btn-restore" data-id="${session.id}">Restore</button>
                        <button class="btn-small btn-delete" data-id="${session.id}">Delete</button>
                    </div>
                `;
                sessionList.appendChild(li);
            });
        }

        // Add listeners for dynamic buttons
        document.querySelectorAll('.btn-restore').forEach(b => {
            b.addEventListener('click', (e) => restoreSession(parseInt(e.target.dataset.id)));
        });
        document.querySelectorAll('.btn-delete').forEach(b => {
            b.addEventListener('click', (e) => deleteSession(parseInt(e.target.dataset.id)));
        });
        // Listener for renaming
        document.querySelectorAll('.session-name').forEach(span => {
            span.addEventListener('blur', (e) => renameSession(parseInt(e.target.dataset.id), e.target.innerText));
            span.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.target.blur();
                }
            });
        });
    }

    async function restoreSession(sessionId) {
        const result = await chrome.storage.local.get({ savedSessions: [] });
        const session = result.savedSessions.find(s => s.id === sessionId);

        if (session && session.tabs.length > 0) {
            // Restore in current window
            for (const tab of session.tabs) {
                await chrome.tabs.create({ url: tab.url, active: false });
            }
        }
    }

    async function deleteSession(sessionId) {
        if (!confirm('Delete this session?')) return;

        const result = await chrome.storage.local.get({ savedSessions: [] });
        const savedSessions = result.savedSessions.filter(s => s.id !== sessionId);
        await chrome.storage.local.set({ savedSessions });
        loadSessions();
    }

    async function renameSession(sessionId, newName) {
        const result = await chrome.storage.local.get({ savedSessions: [] });
        const savedSessions = result.savedSessions;
        const session = savedSessions.find(s => s.id === sessionId);
        if (session) {
            session.name = newName;
            await chrome.storage.local.set({ savedSessions });
        }
    }

    async function loadSettings() {
        const result = await chrome.storage.local.get({
            autoSuspend: false,
            suspendTime: 30,
            excludeDomains: ''
        });

        autoSuspendToggle.checked = result.autoSuspend;
        suspendTimeInput.value = result.suspendTime;
        excludeDomainsInput.value = result.excludeDomains;
    }

    async function saveSettings() {
        const settings = {
            autoSuspend: autoSuspendToggle.checked,
            suspendTime: parseInt(suspendTimeInput.value) || 30,
            excludeDomains: excludeDomainsInput.value
        };
        await chrome.storage.local.set(settings);
    }
});

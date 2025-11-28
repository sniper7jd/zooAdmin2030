document.addEventListener('DOMContentLoaded', () => {

    // --- CONFIGURATION ---
    const ADMIN_PIN = "1234";
    const FEEDING_COOLDOWN_MINUTES = 240; // 4 hours
    const FEEDING_WARNING_MINUTES = 720; // 12 hours
    const SPRINKLER_AUTO_STOP_SECONDS = 30; // Auto-stop after 30 seconds
    const MAX_LOG_ENTRIES = 50;

    // --- STATE MANAGEMENT ---
    const state = {
        pens: {
            lion: { isLocked: true, lastFed: null, name: "Lion" },
            tiger: { isLocked: true, lastFed: null, name: "Tiger" },
            bear: { isLocked: true, lastFed: null, name: "Bear" },
            panda: { isLocked: true, lastFed: null, name: "Panda" },
        },
        zones: {
            savanna: { isActive: false, startTime: null, lastRun: null, runDuration: null, schedule: "07:00", scheduleEnabled: true, lastScheduleTrigger: null, name: "Savanna" },
            jungle: { isActive: false, startTime: null, lastRun: null, runDuration: null, schedule: "21:30", scheduleEnabled: true, lastScheduleTrigger: null, name: "Jungle" },
            tundra: { isActive: false, startTime: null, lastRun: null, runDuration: null, schedule: "11:22", scheduleEnabled: true, lastScheduleTrigger: null, name: "Tundra" },
        },
        log: []
    };

    // --- PIN MODAL LOGIC ---
    const pinModal = document.getElementById('pin-modal');
    const pinInput = document.getElementById('pin-input');
    const pinMessage = document.getElementById('pin-message');
    let onPinSuccess = null;

    const showPinModal = (message, successCallback) => {
        pinMessage.textContent = message;
        onPinSuccess = successCallback;
        pinInput.value = '';
        pinModal.classList.remove('hidden');
        pinInput.focus();
    };

    const hidePinModal = () => {
        pinModal.classList.add('hidden');
        onPinSuccess = null;
    };

    document.getElementById('pin-submit').addEventListener('click', () => {
        if (pinInput.value === ADMIN_PIN) {
            if (onPinSuccess) onPinSuccess();
            hidePinModal();
        } else {
            pinInput.style.border = '2px solid var(--red)';
            setTimeout(() => { pinInput.style.border = '1px solid var(--border-color)'; }, 1000);
        }
    });

    document.getElementById('pin-cancel').addEventListener('click', hidePinModal);

    // --- HELPER & CORE LOGIC FUNCTIONS ---
    const playSound = (soundId) => {
        const sound = document.getElementById(soundId);
        if (sound) {
            sound.currentTime = 0;
            sound.play();
        }
    };

    const updateClock = () => {
        const now = new Date();
        const dateTimeString = now.toLocaleString(undefined, {
            year: 'numeric', month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
        document.getElementById('current-datetime').textContent = dateTimeString;
    };
    
    const addLogEntry = (icon, message) => {
        const now = new Date();
        const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        state.log.unshift({ time, icon, message });
        if (state.log.length > MAX_LOG_ENTRIES) {
            state.log.pop();
        }
        renderActivityLog();
    };

    const formatDuration = (ms) => {
        if (!ms) return '--';
        let seconds = Math.floor(ms / 1000);
        let minutes = Math.floor(seconds / 60);
        seconds = seconds % 60;
        return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
    };

    const checkSchedules = () => {
        const now = new Date();
        const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
        
        for (const zoneId in state.zones) {
            const zone = state.zones[zoneId];
            if (zone.lastScheduleTrigger && zone.lastScheduleTrigger.getMinutes() !== now.getMinutes()) {
                zone.lastScheduleTrigger = null;
            }
            if (zone.scheduleEnabled && !zone.isActive && zone.schedule === currentTime && !zone.lastScheduleTrigger) {
                addLogEntry('💧', `Scheduled sprinkler activation for ${zone.name} zone.`);
                zone.isActive = true;
                zone.startTime = new Date();
                zone.lastScheduleTrigger = new Date();
                renderSprinklerControls();
            }
        }
    };

    const checkSprinklerDurations = () => {
        const now = new Date();
        for (const zoneId in state.zones) {
            const zone = state.zones[zoneId];
            if (zone.isActive && zone.startTime) {
                const elapsedSeconds = (now - zone.startTime) / 1000;
                if (elapsedSeconds >= SPRINKLER_AUTO_STOP_SECONDS) {
                    addLogEntry('💧', `Auto-stopping sprinkler for ${zone.name} zone.`);
                    zone.isActive = false;
                    zone.runDuration = now - zone.startTime;
                    zone.lastRun = now;
                    zone.startTime = null;
                    renderSprinklerControls();
                }
            }
        }
    };
    
    const populateTimeSelects = () => {
        document.querySelectorAll('.hour-select').forEach(sel => {
            for (let i = 0; i < 24; i++) sel.add(new Option(i.toString().padStart(2, '0'), i.toString().padStart(2, '0')));
        });
        document.querySelectorAll('.minute-select').forEach(sel => {
            for (let i = 0; i < 60; i++) sel.add(new Option(i.toString().padStart(2, '0'), i.toString().padStart(2, '0')));
        });
    };

    // --- RENDER FUNCTIONS ---
    const renderGateControls = () => {
        for (const penId in state.pens) {
            const statusEl = document.getElementById(`${penId}-lock-status`);
            const buttonEl = document.querySelector(`.panel[data-pen="${penId}"] [data-action="toggleLock"]`);
            if (state.pens[penId].isLocked) {
                statusEl.textContent = 'LOCKED';
                statusEl.className = 'status locked';
                buttonEl.textContent = 'Unlock';
            } else {
                statusEl.textContent = 'UNLOCKED';
                statusEl.className = 'status unlocked';
                buttonEl.textContent = 'Lock';
            }
        }
        document.querySelector('[data-action="lockAll"]').disabled = Object.values(state.pens).every(p => p.isLocked);
        document.querySelector('[data-action="unlockAll"]').disabled = Object.values(state.pens).every(p => !p.isLocked);
    };

    const renderFeedingControls = () => {
        const now = new Date();
        for (const penId in state.pens) {
            const statusEl = document.getElementById(`${penId}-feed-status`);
            const buttonEl = document.querySelector(`.panel[data-pen="${penId}"] [data-action="feed"]`);
            const pen = state.pens[penId];
            
            if (!pen.lastFed) {
                statusEl.innerHTML = `Last Fed: Never <span class="error">NEEDS FEEDING!</span>`;
                buttonEl.textContent = 'Feed Now';
                continue;
            }
            
            const minutesSinceFed = (now - pen.lastFed) / 60000;
            const lastFedTime = pen.lastFed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit'});
            
            buttonEl.disabled = false;
            buttonEl.textContent = 'Feed Now';
            buttonEl.classList.remove('warning');

            if (minutesSinceFed < FEEDING_COOLDOWN_MINUTES) {
                statusEl.innerHTML = `Last Fed: ${lastFedTime} (Cooldown)`;
                buttonEl.textContent = 'Override & Feed';
                buttonEl.classList.add('warning');
            } else if (minutesSinceFed > FEEDING_WARNING_MINUTES) {
                statusEl.innerHTML = `Last Fed: ${lastFedTime} <span class="warning">FEEDING DUE!</span>`;
            } else {
                statusEl.innerHTML = `Last Fed: ${lastFedTime}`;
            }
        }
    };
    
    const renderSprinklerControls = () => {
        for (const zoneId in state.zones) {
            const zone = state.zones[zoneId];
            const statusEl = document.getElementById(`${zoneId}-sprinkler-status`);
            const lastRunEl = document.getElementById(`${zoneId}-sprinkler-last-run`);
            const durationEl = document.getElementById(`${zoneId}-sprinkler-duration`);
            const buttonEl = document.querySelector(`[data-zone="${zoneId}"] [data-action="toggleSprinkler"]`);
            
            statusEl.textContent = zone.isActive ? 'ACTIVE' : 'INACTIVE';
            statusEl.className = `status ${zone.isActive ? 'active' : 'inactive'}`;
            buttonEl.textContent = zone.isActive ? 'Deactivate' : 'Activate';

            lastRunEl.textContent = zone.lastRun 
                ? `Last Run: ${zone.lastRun.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'Last Run: Never';
            
            durationEl.textContent = `Duration: ${formatDuration(zone.runDuration)}`;

            const scheduleCheckbox = document.getElementById(`${zoneId}-schedule-enable`);
            const hourSelect = document.querySelector(`.hour-select[data-zone="${zoneId}"]`);
            const minuteSelect = document.querySelector(`.minute-select[data-zone="${zoneId}"]`);
            
            scheduleCheckbox.checked = zone.scheduleEnabled;
            hourSelect.disabled = !zone.scheduleEnabled;
            minuteSelect.disabled = !zone.scheduleEnabled;

            const [hour, minute] = zone.schedule.split(':');
            hourSelect.value = hour;
            minuteSelect.value = minute;
        }
        document.querySelector('[data-action="activateAllSprinklers"]').disabled = Object.values(state.zones).every(z => z.isActive);
    };

    const renderActivityLog = () => {
        const logList = document.getElementById('log-list');
        logList.innerHTML = state.log.map(entry => `
            <li>
                <span class="log-time">${entry.time}</span>
                <span class="log-icon">${entry.icon}</span>
                <span class="log-message">${entry.message}</span>
            </li>
        `).join('');
    };

    const renderAll = () => {
        renderGateControls();
        renderFeedingControls();
        renderSprinklerControls();
        renderActivityLog();
    };

    // --- EVENT LISTENERS ---
    const dashboard = document.querySelector('.dashboard');

    dashboard.addEventListener('click', (e) => {
        if (!e.target.matches('.control-button')) return;

        playSound('sound-click'); // Play a click sound for every button press

        const action = e.target.dataset.action;
        const penId = e.target.closest('.panel')?.dataset.pen;
        const zoneId = e.target.closest('.control-group')?.dataset.zone;
        
        // Gate Lock Actions
        if (action === 'toggleLock' && penId) {
            const pen = state.pens[penId];
            const isUnlocking = pen.isLocked;
            const actionVerb = isUnlocking ? "unlocked" : "locked";
            
            const performToggle = () => {
                pen.isLocked = !pen.isLocked;
                const logEmoji = isUnlocking ? '🔓' : '🔒';
                if (isUnlocking) {
                    playSound('sound-unlock');
                } else {
                    playSound('sound-lock');
                }
                addLogEntry(logEmoji, `${pen.name} enclosure gate ${actionVerb}.`);
                renderAll();
            };

            if (isUnlocking && Object.values(state.pens).filter(p => p.isLocked).length === 1) {
                playSound('sound-warning');
                showPinModal(`This will unlock the final pen. Please confirm.`, performToggle);
            } else {
                performToggle();
            }
        }
        if (action === 'lockAll') {
            playSound('sound-lock');
            Object.keys(state.pens).forEach(p => state.pens[p].isLocked = true);
            addLogEntry('🔒', 'All enclosure gates locked.');
            renderAll();
        }
        if (action === 'unlockAll') {
            playSound('sound-warning');
            showPinModal('Unlock all pen gates simultaneously?', () => {
                playSound('sound-unlock');
                Object.keys(state.pens).forEach(p => state.pens[p].isLocked = false);
                addLogEntry('🔓', 'ADMIN OVERRIDE: All enclosure gates unlocked.');
                renderAll();
            });
        }
        // Feeding Actions
        if (action === 'feed' && penId) {
            const pen = state.pens[penId];
            const minutesSinceFed = pen.lastFed ? (new Date() - pen.lastFed) / 60000 : Infinity;
            
            const performFeed = (override = false) => {
                playSound('sound-success');
                pen.lastFed = new Date();
                const logMsg = override 
                    ? `ADMIN OVERRIDE: Fed ${pen.name} within cooldown period.`
                    : `Fed ${pen.name}.`;
                
                let feedEmoji = (penId === 'bear' || penId === 'panda') ? '🥬' : '🍖';
                addLogEntry(feedEmoji, logMsg);
                renderAll();
            };

            if (minutesSinceFed < FEEDING_COOLDOWN_MINUTES) {
                playSound('sound-warning');
                showPinModal(`Override ${FEEDING_COOLDOWN_MINUTES/60}hr feeding cooldown for ${pen.name}?`, () => performFeed(true));
            } else {
                performFeed();
            }
        }
        // Sprinkler Actions
        if (action === 'toggleSprinkler' && zoneId) {
            const zone = state.zones[zoneId];
            zone.isActive = !zone.isActive;
            if (zone.isActive) {
                playSound('sound-sprinkler');
                zone.startTime = new Date();
                addLogEntry('💧', `Activated ${zone.name} zone sprinkler.`);
            } else {
                if (zone.startTime) {
                    zone.runDuration = new Date() - zone.startTime;
                    zone.lastRun = new Date();
                    zone.startTime = null;
                }
                addLogEntry('💧', `Deactivated ${zone.name} zone sprinkler.`);
            }
            renderAll();
        }
        if (action === 'activateAllSprinklers') {
            playSound('sound-warning');
            showPinModal('Activate all sprinkler zones?', () => {
                playSound('sound-sprinkler');
                Object.values(state.zones).forEach(zone => {
                    if (!zone.isActive) {
                       zone.isActive = true;
                       zone.startTime = new Date();
                    }
                });
                addLogEntry('💦', 'ADMIN OVERRIDE: All sprinkler zones activated.');
                renderAll();
            });
        }
    });

    dashboard.addEventListener('change', (e) => {
        const target = e.target;
        const zoneId = target.dataset.zone;
        if (!zoneId) return;

        if (target.matches('.schedule-select')) {
            const zone = state.zones[zoneId];
            const hour = document.querySelector(`.hour-select[data-zone="${zoneId}"]`).value;
            const minute = document.querySelector(`.minute-select[data-zone="${zoneId}"]`).value;
            zone.schedule = `${hour}:${minute}`;
            addLogEntry('⏰', `Schedule for ${zone.name} zone updated to ${zone.schedule}.`);
        }
        if (target.matches('.schedule-enable-checkbox')) {
            const zone = state.zones[zoneId];
            zone.scheduleEnabled = target.checked;
            const status = zone.scheduleEnabled ? "enabled" : "disabled";
            addLogEntry('⏰', `Automatic schedule for ${zone.name} zone ${status}.`);
            renderSprinklerControls();
        }
    });

    // --- INITIALIZATION ---
    populateTimeSelects();
    // Set initial states for demonstration
    state.pens.tiger.lastFed = new Date(Date.now() - 13 * 60 * 60 * 1000); // 13 hours ago
    state.pens.bear.lastFed = new Date(Date.now() - 1 * 60 * 60 * 1000); // 1 hour ago
    addLogEntry('✅', 'System initialized and online.');
    
    renderAll();
    
    // Set background tasks
    setInterval(updateClock, 1000);
    setInterval(checkSchedules, 5000); 
    setInterval(checkSprinklerDurations, 1000); 
    setInterval(renderFeedingControls, 30000); 
});
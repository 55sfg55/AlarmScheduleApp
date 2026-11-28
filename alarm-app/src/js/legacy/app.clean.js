import {
  loadAlarms,
  saveAlarms,
  alarms,
  selectedAlarmId,
  getAlarmById,
  getCurrentScreenId,
  setSelectedAlarmId,
  setCurrentPlatform,
  setTimeFormat24h
} from '../core/alarmStore.js';
import { addLog, exportLogs, formatTime, isTimeBlocked, timeToMinutes } from '../core/utils.js';
import { loadScreen, renderScreen } from '../views/screenLoader.js';
import {
  soundCopyPromises,
  waitForUserGestureToUnlockAudio,
  saveSoundBlob,
  deleteSoundBlob,
  persistFileToDisk,
  deleteCopiedFile,
  stopAlarmSound,
  playAlarmSound,
  ensureAlarmSoundPersistent,
  getCurrentAudio
} from '../services/soundManager.js';
import { renderAlarmList } from '../views/alarmListView.js';
import { renderEditor } from '../views/alarmEditor.js';
import { scheduledTimes, alarmTimers, rescheduleAllAlarms } from '../services/alarmScheduler.js';

const win = window.__TAURI__.window.getCurrentWindow();

let suppressIdleScreen = false;

const alarmListEl = document.getElementById('alarmList');
const editorPanelEl = document.getElementById('editorPanel');
const previewBoxEl = document.getElementById('previewBox');
const appDisplayEl = document.getElementById('appDisplay');
const viewSwitchBtn = document.getElementById('viewSwitchBtn');
const platformToggle = document.getElementById('platformToggle');
const timeFormatToggle = document.getElementById('timeFormatToggle');
const logPanel = document.getElementById('logPanel');
const logToggle = document.getElementById('logToggle');
const addAlarmBtn = document.getElementById('addAlarmBtn');
const soundFileInput = document.getElementById('soundFileInput');
const sidebarToggleBtn = document.getElementById('sidebarToggleBtn');
const sidebarEl = document.getElementById('sidebar');

function refreshAlarmList() {
  renderAlarmList(alarmListEl, alarmTimers, selectAlarm);
}

async function refreshEditor() {
  await renderEditor({
    editorPanel: editorPanelEl,
    soundFileInput,
    renderAlarmList: refreshAlarmList,
    updatePreview,
    rescheduleAllAlarms: refreshScheduling,
    triggerAlarm
  });
}

async function refreshScheduling() {
  await rescheduleAllAlarms();
  refreshAlarmList();
}

function selectAlarm(id) {
  setSelectedAlarmId(id);
  refreshAlarmList();
  refreshEditor();
  updatePreview();
}

function setView(viewName) {
  document.getElementById('editorView').classList.toggle('active', viewName === 'editor');
  document.getElementById('appView').classList.toggle('active', viewName === 'app');
  viewSwitchBtn.textContent = viewName === 'editor' ? '📱' : '⚙️';

  if (viewName === 'editor') {
    clearIdleScreen();
  } else {
    updateIdleScreen();
  }
}

function buildAlarmHeader(alarm, screenDef) {
  const defaultHeader = `
    <div class="icon">🔔</div>
    <div class="time">${formatTime(alarm.time || '--:--', true)}</div>
    <div class="sub">${alarm.label || ''}</div>
    <div class="sound-indicator">🔊 ${alarm.soundFileName || 'tone'}</div>`;

  if (!screenDef || typeof screenDef.headerHtml !== 'string') return defaultHeader;
  return screenDef.headerHtml
    .replace(/\{\{time\}\}/g, formatTime(alarm.time || '--:--', true))
    .replace(/\{\{label\}\}/g, alarm.label || '')
    .replace(/\{\{icon\}\}/g, '🔔')
    .replace(/\{\{sound\}\}/g, alarm.soundFileName || 'tone');
}

function updatePreview() {
  const alarm = getAlarmById(selectedAlarmId);
  if (!alarm) {
    previewBoxEl.innerHTML = '<span style="color:var(--text2)">No alarm selected</span>';
    return;
  }

  if (alarm.triggerType === 'blocking') {
    previewBoxEl.innerHTML = `
      <div style="padding:20px;text-align:center;color:var(--text2)">
        <div style="font-size:2rem">🌙</div>
        <div>Silent hours: ${formatTime(alarm.blockStartTime, true)} – ${formatTime(alarm.blockEndTime, true)}</div>
      </div>`;
    return;
  }

  loadScreen(getCurrentScreenId(alarm, 'primary')).then(screenDef => {
    if (!screenDef) return;
    if (previewBoxEl._cleanup) previewBoxEl._cleanup();
    previewBoxEl.innerHTML = '';

    const overlay = document.createElement('div');
    overlay.className = 'alarm-overlay';
    overlay.style.position = 'relative';
    overlay.innerHTML = `${buildAlarmHeader(alarm, screenDef)}<div id="previewScreenContainer"></div>`;
    previewBoxEl.appendChild(overlay);

    renderScreen(overlay.querySelector('#previewScreenContainer'), screenDef, {
      disabled: false,
      onAction: type => addLog(`[Preview] ${type}`)
    });
    previewBoxEl._cleanup = () => screenDef.cleanup(overlay.querySelector('#previewScreenContainer'));
  });
}

async function showAlarmScreen(alarm, container, isSecondary = false) {
  if (container._cleanup) container._cleanup();
  container.innerHTML = '';

  const screenDef = await loadScreen(getCurrentScreenId(alarm, isSecondary ? 'secondary' : 'primary'));
  if (!screenDef) return;

  const overlay = document.createElement('div');
  overlay.className = 'alarm-overlay';
  overlay.innerHTML = `${buildAlarmHeader(alarm, screenDef)}<div id="activeScreenContent"></div>`;
  container.appendChild(overlay);

  const content = overlay.querySelector('#activeScreenContent');
  renderScreen(content, screenDef, {
    disabled: false,
    onAction: actionType => {
      addLog(`[Action] ${actionType} on "${alarm.label}"`);
      if (getCurrentScreenId(alarm, 'secondary') && !isSecondary) {
        showAlarmScreen(alarm, container, true);
      } else {
        finalDismiss(alarm, container);
      }
    },
    time: formatTime(alarm.time || '--:--', true),
    label: alarm.label || '',
    icon: '🔔',
    sound: alarm.soundFileName || 'tone'
  });

  container._cleanup = () => screenDef.cleanup(content);
  playAlarmSound(alarm);
}

function finalDismiss(alarm, container) {
  addLog(alarm.logMessage || `Alarm "${alarm.label}" dismissed`);
  stopAlarmSound();
  if (container._cleanup) container._cleanup();
  container.querySelectorAll('.alarm-overlay').forEach(overlay => overlay.remove());

  handleChained(alarm.id);
  suppressIdleScreen = false;
  updateIdleScreen();
  updatePreview();
  refreshScheduling();
}

function handleChained(sourceId) {
  const source = getAlarmById(sourceId);
  const chained = alarms.filter(alarm =>
    alarm.triggerType === 'after-event' &&
    alarm.enabled &&
    (alarm.afterEventSource === sourceId || alarm.afterEventSource === `button-click:${sourceId}`)
  );

  for (const target of chained) {
    const delayMs = (target.afterEventDelay || 1) * 60000;
    const targetTime = new Date(Date.now() + delayMs);
    const time = `${String(targetTime.getHours()).padStart(2, '0')}:${String(targetTime.getMinutes()).padStart(2, '0')}`;
    scheduledTimes.set(target.id, time);
    addLog(`Chained "${target.label}" scheduled at ${time}`);

    window.__TAURI__.core.invoke('schedule_alarm', {
      alarmId: target.id,
      time,
      label: target.label || 'Alarm',
      sound: target.soundFileName || ''
    }).catch(error => console.error('schedule_alarm for chained failed:', error));

    if (source?.showBetweenScreen) showBetweenScreen(source, target, delayMs);
  }
}

async function showBetweenScreen(source, target, delayMs) {
  const screenDef = await loadScreen(getCurrentScreenId(source, 'between') || 'between-message');
  if (!screenDef) return;

  if (appDisplayEl._cleanup) appDisplayEl._cleanup();
  appDisplayEl.innerHTML = '';
  const overlay = document.createElement('div');
  overlay.className = 'alarm-overlay';
  overlay.innerHTML = '<div id="betweenContent"></div>';
  appDisplayEl.appendChild(overlay);

  renderScreen(overlay.querySelector('#betweenContent'), screenDef, {
    betweenSource: source?.label || '?',
    betweenTarget: target.label || '?'
  });
  appDisplayEl._cleanup = () => screenDef.cleanup(overlay.querySelector('#betweenContent'));
  setTimeout(() => triggerAlarm(target.id), delayMs);
}

function clearIdleScreen() {
  appDisplayEl.querySelectorAll('.alarm-overlay[data-idle]').forEach(overlay => overlay.remove());
  if (appDisplayEl._idleAudio) {
    appDisplayEl._idleAudio.pause();
    appDisplayEl._idleAudio = null;
  }
  if (appDisplayEl._idleMuteBtn) {
    appDisplayEl._idleMuteBtn.remove();
    appDisplayEl._idleMuteBtn = null;
  }
  if (appDisplayEl._cleanup?._isIdle) {
    appDisplayEl._cleanup();
    appDisplayEl._cleanup = null;
  }
}

async function updateIdleScreen() {
  if (suppressIdleScreen || isTimeBlocked('now')) return;
  clearIdleScreen();

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const betweenAlarm = alarms.find(alarm => {
    if (alarm.triggerType !== 'between' || !alarm.enabled) return false;
    const source = getAlarmById(alarm.sourceId);
    const target = getAlarmById(alarm.targetId);
    if (!source?.enabled || !target?.enabled) return false;

    const sourceTime = source.triggerType === 'specific' ? source.time : scheduledTimes.get(source.id);
    const targetTime = target.triggerType === 'specific' ? target.time : scheduledTimes.get(target.id);
    if (!sourceTime || !targetTime) return false;

    const start = timeToMinutes(sourceTime);
    const end = timeToMinutes(targetTime) - 1;
    return start <= end
      ? currentMinutes >= start && currentMinutes <= end
      : currentMinutes >= start || currentMinutes <= end;
  });

  if (!betweenAlarm || !document.getElementById('appView').classList.contains('active')) return;
  if (appDisplayEl.querySelector('.alarm-overlay:not([data-idle])')) return;

  const screenDef = await loadScreen(getCurrentScreenId(betweenAlarm, 'between') || 'between-message');
  if (!screenDef || suppressIdleScreen) return;

  appDisplayEl.innerHTML = '';
  const overlay = document.createElement('div');
  overlay.className = 'alarm-overlay';
  overlay.dataset.idle = 'true';
  overlay.innerHTML = '<div id="idleScreenContent"></div>';
  appDisplayEl.appendChild(overlay);

  renderScreen(overlay.querySelector('#idleScreenContent'), screenDef, {
    disabled: false,
    onAction: () => {},
    betweenSource: getAlarmById(betweenAlarm.sourceId)?.label,
    betweenTarget: getAlarmById(betweenAlarm.targetId)?.label
  });

  appDisplayEl._cleanup = () => screenDef.cleanup(overlay.querySelector('#idleScreenContent'));
  appDisplayEl._cleanup._isIdle = true;
}

export async function triggerAlarm(alarmId) {
  const alarm = getAlarmById(alarmId);
  if (!alarm?.enabled) return;
  if (alarm.triggerType === 'specific' && isTimeBlocked(alarm.time)) {
    addLog(`Alarm "${alarm.label}" at ${alarm.time} skipped – silent hours active`);
    return;
  }

  if (soundCopyPromises[alarm.id]) await soundCopyPromises[alarm.id];
  await ensureAlarmSoundPersistent(alarm, saveAlarms);

  clearIdleScreen();
  suppressIdleScreen = true;
  setView('app');
  appDisplayEl.innerHTML = '';

  await win.maximize();
  await win.setFocus();
  await win.setAlwaysOnTop(true);
  await win.setAlwaysOnTop(false);
  await showAlarmScreen(alarm, appDisplayEl);
  scheduledTimes.delete(alarmId);
}

window.triggerAlarm = triggerAlarm;
window.__TAURI__.event.listen('alarm-triggered', event => triggerAlarm(event.payload)).catch(console.error);

function setupSoundInput() {
  soundFileInput.addEventListener('change', async () => {
    const file = soundFileInput.files[0];
    if (!file) return;
    const alarm = getAlarmById(selectedAlarmId);
    if (!alarm) return;

    if (alarm.soundPath) {
      await deleteCopiedFile(alarm);
      await deleteSoundBlob(alarm.id).catch(() => {});
    }

    alarm.soundFileName = file.name;
    alarm.soundUrl = null;
    const display = document.getElementById('soundNameDisplay');
    if (display) display.textContent = file.name;

    saveSoundBlob(alarm.id, file).catch(() => {});
    const promise = persistFileToDisk(alarm.id, file, file.name)
      .then(dest => {
        if (dest) {
          alarm.soundPath = dest;
          saveAlarms();
        }
      })
      .finally(() => { delete soundCopyPromises[alarm.id]; });
    soundCopyPromises[alarm.id] = promise;
  });
}

function setupLogPanel() {
  if (!logToggle || !logPanel) return;

  logToggle.addEventListener('click', () => {
    logPanel.classList.toggle('open');
  });

  document.getElementById('exportLogsBtn')?.addEventListener('click', () => {
    exportLogs();
  });
}

async function init() {
  setupLogPanel();
  loadAlarms();

  if (window.__PENDING_ALARM_ID__) {
    const pending = window.__PENDING_ALARM_ID__;
    sidebarEl?.classList.add('hidden');
    suppressIdleScreen = true;
    setView('app');
    const pendingAlarm = getAlarmById(pending);
    if (pendingAlarm) await ensureAlarmSoundPersistent(pendingAlarm, saveAlarms);
    await triggerAlarm(pending);
    delete window.__PENDING_ALARM_ID__;
  }

  await refreshScheduling();
  refreshAlarmList();
  if (alarms.length) selectAlarm(alarms[0].id);
  waitForUserGestureToUnlockAudio();

  viewSwitchBtn.addEventListener('click', () => {
    setView(document.getElementById('editorView').classList.contains('active') ? 'app' : 'editor');
  });

  platformToggle.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => {
      platformToggle.querySelectorAll('button').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      setCurrentPlatform(button.dataset.mode);
      refreshAlarmList();
      updatePreview();
    });
  });

  timeFormatToggle.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => {
      timeFormatToggle.querySelectorAll('button').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      setTimeFormat24h(button.dataset.format === '24h');
      refreshAlarmList();
      refreshEditor();
      updatePreview();
    });
  });

  addAlarmBtn.addEventListener('click', () => {
    const alarm = {
      id: 'a' + Date.now(),
      label: 'New Alarm',
      time: '08:00',
      triggerType: 'specific',
      afterEventSource: '',
      afterEventDelay: 5,
      screens: {
        desktop: { primary: 'simple-dismiss', secondary: '', between: '' },
        android: { primary: 'swipe-dismiss', secondary: '', between: '' }
      },
      soundFileName: 'default.mp3',
      soundUrl: null,
      soundPath: null,
      disableAfterAction: true,
      logMessage: '',
      showBetweenScreen: false,
      enabled: true
    };
    alarms.push(alarm);
    saveAlarms();
    refreshScheduling();
    selectAlarm(alarm.id);
  });

  setupSoundInput();
}

sidebarToggleBtn?.addEventListener('click', () => sidebarEl.classList.toggle('hidden'));
init();

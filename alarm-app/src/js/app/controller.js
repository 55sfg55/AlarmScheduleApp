import {
  loadAlarms,
  saveAlarms,
  alarms,
  selectedAlarmId,
  getAlarmById,
  setSelectedAlarmId,
  setCurrentPlatform,
  setTimeFormat24h
} from '../core/alarmStore.js';
import { waitForUserGestureToUnlockAudio } from '../services/soundManager.js';
import { renderAlarmList } from '../views/alarmListView.js';
import { renderEditor } from '../views/alarmEditor.js';
import { alarmTimers, rescheduleAllAlarms } from '../services/alarmScheduler.js';
import { updatePreview } from '../views/alarmPreview.js';
import { setIdleSuppressed, updateIdleScreen } from '../views/idleScreen.js';
import { triggerAlarm } from '../services/alarmRuntime.js';
import { exportLogs } from '../core/utils.js';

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
const exportLogsBtn = document.getElementById('exportLogsBtn');
const themeToggleBtn = document.getElementById('themeToggleBtn');

export function refreshAlarmList() {
  renderAlarmList(alarmListEl, alarmTimers, selectAlarm);
}

export async function refreshEditor() {
  await renderEditor({
    editorPanel: editorPanelEl,
    soundFileInput,
    renderAlarmList: refreshAlarmList,
    updatePreview: () => updatePreview(previewBoxEl),
    rescheduleAllAlarms: refreshScheduling,
    triggerAlarm
  });
}

export async function refreshScheduling() {
  await rescheduleAllAlarms();
  refreshAlarmList();
}

export function selectAlarm(id) {
  setSelectedAlarmId(id);
  refreshAlarmList();
  refreshEditor();
  updatePreview(previewBoxEl);
}

export function setView(viewName) {
  document.getElementById('editorView').classList.toggle('active', viewName === 'editor');
  document.getElementById('appView').classList.toggle('active', viewName === 'app');
  viewSwitchBtn.textContent = viewName === 'editor' ? 'App' : 'Editor';

  if (viewName === 'editor') {
    updateIdleScreen.clear(appDisplayEl);
  } else {
    updateIdleScreen(appDisplayEl);
  }
}

function setupLogPanel() {
  logToggle?.addEventListener('click', () => logPanel.classList.toggle('open'));
  exportLogsBtn?.addEventListener('click', () => exportLogs());
}

function setupTheme() {
  if (!themeToggleBtn) return;
  const savedTheme = localStorage.getItem('alarmAppTheme') || 'dark';
  document.documentElement.dataset.theme = savedTheme;
  themeToggleBtn.textContent = savedTheme === 'dark' ? 'Light' : 'Dark';

  themeToggleBtn.addEventListener('click', () => {
    const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = nextTheme;
    localStorage.setItem('alarmAppTheme', nextTheme);
    themeToggleBtn.textContent = nextTheme === 'dark' ? 'Light' : 'Dark';
  });
}

function setupViewControls() {
  viewSwitchBtn.addEventListener('click', () => {
    setView(document.getElementById('editorView').classList.contains('active') ? 'app' : 'editor');
  });

  sidebarToggleBtn?.addEventListener('click', () => sidebarEl.classList.toggle('hidden'));

  platformToggle.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => {
      platformToggle.querySelectorAll('button').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      setCurrentPlatform(button.dataset.mode);
      refreshAlarmList();
      updatePreview(previewBoxEl);
    });
  });

  timeFormatToggle.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => {
      timeFormatToggle.querySelectorAll('button').forEach(item => item.classList.remove('active'));
      button.classList.add('active');
      setTimeFormat24h(button.dataset.format === '24h');
      refreshAlarmList();
      refreshEditor();
      updatePreview(previewBoxEl);
    });
  });
}

function setupAddAlarm() {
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
}

function setupWindowControls() {
  const minimizeBtn = document.getElementById('windowMinimize');
  const maximizeBtn = document.getElementById('windowMaximize');
  const closeBtn = document.getElementById('windowClose');
  const tauriWindow = window.__TAURI__?.window;
  if (!tauriWindow) return;

  const win = tauriWindow.getCurrentWindow();

  const titlebar = document.getElementById('titlebar');
  titlebar?.addEventListener('mousedown', event => {
    if (event.button !== 0 || event.target.closest('.window-controls')) return;
    win.startDragging().catch(console.error);
  });

  minimizeBtn?.addEventListener('click', () => win.minimize());
  maximizeBtn?.addEventListener('click', async () => {
    const maximized = await win.isMaximized();
    maximized ? await win.unmaximize() : await win.maximize();
  });
  closeBtn?.addEventListener('click', () => win.close());

  const updateMaximizeState = async () => {
    const maximized = await win.isMaximized();
    maximizeBtn?.setAttribute('title', maximized ? 'Restore' : 'Maximize');
    maximizeBtn?.setAttribute('aria-label', maximized ? 'Restore' : 'Maximize');
    maximizeBtn?.classList.toggle('is-maximized', maximized);
  };

  win.onResized(updateMaximizeState).catch(console.error);
  updateMaximizeState();
}

export async function initController() {
  setupLogPanel();
  setupViewControls();
  setupAddAlarm();
  setupTheme();
  setupWindowControls();
  loadAlarms();

  if (window.__PENDING_ALARM_ID__) {
    const pending = window.__PENDING_ALARM_ID__;
    sidebarEl?.classList.add('hidden');
    setIdleSuppressed(true);
    setView('app');
    await triggerAlarm(window.__PENDING_ALARM_ID__, { appDisplay: appDisplayEl, setView });
    delete window.__PENDING_ALARM_ID__;
  }

  await refreshScheduling();
  refreshAlarmList();
  if (alarms.length) selectAlarm(alarms[0].id);
  waitForUserGestureToUnlockAudio();
}

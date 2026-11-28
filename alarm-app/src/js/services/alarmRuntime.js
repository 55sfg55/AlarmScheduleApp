import { alarms, getAlarmById, getCurrentScreenId, saveAlarms } from '../core/alarmStore.js';
import { addLog, isTimeBlocked, formatTime } from '../core/utils.js';
import { loadScreen, renderScreen } from '../views/screenLoader.js';
import { buildAlarmHeader } from '../views/alarmPreview.js';
import { scheduledTimes } from './alarmScheduler.js';
import {
  soundCopyPromises,
  stopAlarmSound,
  playAlarmSound,
  ensureAlarmSoundPersistent
} from './soundManager.js';

export async function showAlarmScreen(alarm, container, isSecondary = false) {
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

export function finalDismiss(alarm, container) {
  addLog(alarm.logMessage || `Alarm "${alarm.label}" dismissed`);
  stopAlarmSound();
  if (container._cleanup) container._cleanup();
  container.querySelectorAll('.alarm-overlay').forEach(overlay => overlay.remove());
  handleChained(alarm.id);
}

export function handleChained(sourceId) {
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

export async function showBetweenScreen(source, target, delayMs) {
  const container = document.getElementById('appDisplay');
  const screenDef = await loadScreen(getCurrentScreenId(source, 'between') || 'between-message');
  if (!screenDef) return;

  if (container._cleanup) container._cleanup();
  container.innerHTML = '';
  const overlay = document.createElement('div');
  overlay.className = 'alarm-overlay';
  overlay.innerHTML = '<div id="betweenContent"></div>';
  container.appendChild(overlay);

  renderScreen(overlay.querySelector('#betweenContent'), screenDef, {
    betweenSource: source?.label || '?',
    betweenTarget: target.label || '?'
  });
  container._cleanup = () => screenDef.cleanup(overlay.querySelector('#betweenContent'));
  setTimeout(() => triggerAlarm(target.id), delayMs);
}

export async function triggerAlarm(alarmId, options = {}) {
  const alarm = getAlarmById(alarmId);
  if (!alarm?.enabled) return;

  if (alarm.triggerType === 'specific' && isTimeBlocked(alarm.time)) {
    addLog(`Alarm "${alarm.label}" at ${alarm.time} skipped – silent hours active`);
    return;
  }

  if (soundCopyPromises[alarm.id]) await soundCopyPromises[alarm.id];
  await ensureAlarmSoundPersistent(alarm, saveAlarms);

  const container = options.appDisplay || document.getElementById('appDisplay');
  if (container._cleanup) container._cleanup();
  container.innerHTML = '';

  if (options.setView) {
    options.setView('app');
  } else {
    document.getElementById('editorView')?.classList.remove('active');
    document.getElementById('appView')?.classList.add('active');
    const viewSwitchBtn = document.getElementById('viewSwitchBtn');
    if (viewSwitchBtn) viewSwitchBtn.textContent = 'Editor';
  }

  const win = window.__TAURI__.window.getCurrentWindow();
  await win.maximize();
  await win.setFocus();
  await win.setAlwaysOnTop(true);
  await win.setAlwaysOnTop(false);
  await showAlarmScreen(alarm, container);
  scheduledTimes.delete(alarmId);
}

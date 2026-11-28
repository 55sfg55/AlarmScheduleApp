import { alarms, getAlarmById, getCurrentScreenId } from '../core/alarmStore.js';
import { isTimeBlocked, timeToMinutes } from '../core/utils.js';
import { scheduledTimes } from '../services/alarmScheduler.js';
import { loadScreen, renderScreen } from './screenLoader.js';

let idleSuppressed = false;

export function setIdleSuppressed(value) {
  idleSuppressed = value;
}

export function clearIdleScreen(container) {
  container.querySelectorAll('.alarm-overlay[data-idle]').forEach(overlay => overlay.remove());
  if (container._idleAudio) {
    container._idleAudio.pause();
    container._idleAudio = null;
  }
  if (container._idleMuteBtn) {
    container._idleMuteBtn.remove();
    container._idleMuteBtn = null;
  }
  if (container._cleanup?._isIdle) {
    container._cleanup();
    container._cleanup = null;
  }
}

export async function updateIdleScreen(container) {
  if (idleSuppressed || isTimeBlocked('now')) return;
  clearIdleScreen(container);

  const currentMinutes = (() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  })();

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
  if (container.querySelector('.alarm-overlay:not([data-idle])')) return;

  const screenDef = await loadScreen(getCurrentScreenId(betweenAlarm, 'between') || 'between-message');
  if (!screenDef || idleSuppressed) return;

  container.innerHTML = '';
  const overlay = document.createElement('div');
  overlay.className = 'alarm-overlay';
  overlay.dataset.idle = 'true';
  overlay.innerHTML = '<div id="idleScreenContent"></div>';
  container.appendChild(overlay);

  renderScreen(overlay.querySelector('#idleScreenContent'), screenDef, {
    disabled: false,
    onAction: () => {},
    betweenSource: getAlarmById(betweenAlarm.sourceId)?.label,
    betweenTarget: getAlarmById(betweenAlarm.targetId)?.label
  });

  container._cleanup = () => screenDef.cleanup(overlay.querySelector('#idleScreenContent'));
  container._cleanup._isIdle = true;
}

updateIdleScreen.clear = clearIdleScreen;

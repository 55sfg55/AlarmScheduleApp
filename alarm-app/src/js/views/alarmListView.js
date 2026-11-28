import { alarms, selectedAlarmId, timeFormat24h, getAlarmById, getCurrentScreenId } from '../core/alarmStore.js';
import { formatTime } from '../core/utils.js';

export function renderAlarmList(container, alarmTimers, onSelect) {
  if (!container) return;

  container.innerHTML = alarms.map(alarm => {
    const primaryScreen = getCurrentScreenId(alarm, 'primary');
    let timeDisplay;

    if (alarm.triggerType === 'specific') {
      timeDisplay = formatTime(alarm.time, timeFormat24h);
    } else if (alarm.triggerType === 'after-event') {
      const source = alarm.afterEventSource
        ? getAlarmById(alarm.afterEventSource.replace('button-click:', ''))
        : null;
      const sourceLabel = source?.label || alarm.afterEventSource || '?';
      timeDisplay = `Chain — ${sourceLabel} · ${alarm.afterEventDelay || 1} min`;
    } else if (alarm.triggerType === 'between') {
      const source = getAlarmById(alarm.sourceId)?.label || alarm.sourceId || '?';
      const target = getAlarmById(alarm.targetId)?.label || alarm.targetId || '?';
      timeDisplay = `Between — ${source} → ${target}`;
    } else if (alarm.triggerType === 'blocking') {
      timeDisplay = `Silent — ${formatTime(alarm.blockStartTime, timeFormat24h)} – ${formatTime(alarm.blockEndTime, timeFormat24h)}`;
    } else {
      timeDisplay = 'Unknown trigger type';
    }

    const isScheduled = alarmTimers.some(timer => timer.alarmId === alarm.id);
    return `
      <div class="alarm-item ${alarm.id === selectedAlarmId ? 'selected' : ''}" data-id="${alarm.id}">
        <div class="time">${timeDisplay} ${isScheduled ? '<span class="scheduled-mark">scheduled</span>' : ''}</div>
        <div style="font-weight:600;font-size:0.85rem">${alarm.label || 'Unnamed'}</div>
        <div class="meta">
          <span class="badge">${primaryScreen}</span>
          ${alarm.triggerType === 'after-event' ? '<span class="badge chain">chain</span>' : ''}
          ${!alarm.enabled ? '<span class="badge disabled">off</span>' : ''}
        </div>
      </div>`;
  }).join('');

  container.querySelectorAll('.alarm-item').forEach(element => {
    element.addEventListener('click', () => onSelect(element.dataset.id));
  });
}

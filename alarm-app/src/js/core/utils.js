// utils.js – formatting, logging, and time utilities

import { alarms } from './alarmStore.js';

export function formatTime(hhmm, use24h = true) {
  if (!hhmm || hhmm.length !== 5) {
    return hhmm;
  }

  const [h, m] = hhmm.split(':').map(Number);

  if (use24h) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;

  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export const logEntries = [];

export function addLog(message) {
  const now = new Date();

  const time = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });

  logEntries.unshift({
    time,
    msg: message
  });

  if (logEntries.length > 200) {
    logEntries.pop();
  }

  renderLogPanel();
}

function renderLogPanel() {
  const container = document.getElementById('logContent');

  if (!container) return;

  container.innerHTML = logEntries.map(entry => `
    <div class="log-entry">
      <span class="log-time">${entry.time}</span>
      ${entry.msg}
    </div>
  `).join('');
}

export function exportLogs(filename = 
    'alarm-logs-' + 
    ((new Date().getFullYear()) + '-' + 
    (String(new Date().getMonth() + 1).padStart(2, '0')) + '-' + 
    (String(new Date().getDate()).padStart(2, '0')) + 'T' + 
    (String(new Date().getHours()).padStart(2, '0')) + '-' + 
    (String(new Date().getMinutes()).padStart(2, '0')) + '-' + 
    (String(new Date().getSeconds()).padStart(2, '0'))).replace("T", ":") +
    '.json'
) {
  const json = JSON.stringify(logEntries, null, 2);
  const blob = new Blob([json], {
    type: 'application/json'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function isTimeBlocked(time) {
  if (time === 'now') {
    const now = new Date();

    time =
      String(now.getHours()).padStart(2, '0') +
      ':' +
      String(now.getMinutes()).padStart(2, '0');
  }

  const currentMinutes = toMinutes(time);

  for (const alarm of alarms) {
    if (alarm.triggerType !== 'blocking' || !alarm.enabled) {
      continue;
    }

    const start = toMinutes(alarm.blockStartTime);
    const end = toMinutes(alarm.blockEndTime);

    if (start < end) {
      if (currentMinutes >= start && currentMinutes < end) {
        return true;
      }
    } else {
      if (currentMinutes >= start || currentMinutes < end) {
        return true;
      }
    }
  }

  return false;
}
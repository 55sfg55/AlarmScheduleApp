import { alarms } from '../core/alarmStore.js';
import { addLog, isTimeBlocked } from '../core/utils.js';

export const scheduledTimes = new Map();
export const alarmTimers = [];

export async function clearAllTimers() {
  for (const timer of alarmTimers) {
    if (timer.timeoutId) clearTimeout(timer.timeoutId);
    try {
      await window.__TAURI__.core.invoke('cancel_alarm', { alarmId: timer.alarmId });
    } catch (_) {}
  }
  alarmTimers.splice(0);
}

export async function scheduleAlarm(alarm) {
  if (!alarm.enabled || alarm.triggerType !== 'specific' || !alarm.time) return;
  try {
    await window.__TAURI__.core.invoke('schedule_alarm', {
      alarmId: alarm.id,
      time: alarm.time,
      label: alarm.label || 'Alarm',
      sound: alarm.soundFileName || ''
    });
    alarmTimers.push({ alarmId: alarm.id });
  } catch (error) {
    console.error('schedule_alarm invoke failed:', error);
  }
}

export async function cancelAlarm(alarmId) {
  try {
    await window.__TAURI__.core.invoke('cancel_alarm', { alarmId });
  } catch (_) {}
  const index = alarmTimers.findIndex(timer => timer.alarmId === alarmId);
  if (index !== -1) alarmTimers.splice(index, 1);
}

export async function rescheduleAllAlarms() {
  await clearAllTimers();
  await Promise.all(alarms.filter(a => a.triggerType === 'specific').map(scheduleAlarm));

  for (const alarm of alarms) {
    if (alarm.enabled && alarm.triggerType === 'specific' && isTimeBlocked(alarm.time)) {
      await cancelAlarm(alarm.id);
      addLog(`Alarm "${alarm.label}" at ${alarm.time} cancelled – silent hours active`);
    }
  }
}

export function isAlarmScheduled(alarmId) {
  return alarmTimers.some(timer => timer.alarmId === alarmId);
}

import { selectedAlarmId, getAlarmById, getCurrentScreenId, timeFormat24h } from '../core/alarmStore.js';
import { addLog, formatTime } from '../core/utils.js';
import { loadScreen, renderScreen } from './screenLoader.js';

export function buildAlarmHeader(alarm, screenDef) {
  const defaultHeader = `
    <div class="icon" aria-hidden="true" style="margin-top:10px">Alarm</div>
    <div class="time">${formatTime(alarm.time || '--:--', timeFormat24h)}</div>
    <div class="sub">${alarm.label || ''}</div>
    <div class="sound-indicator">Sound: ${alarm.soundFileName || 'tone'}</div>`;

  if (!screenDef || typeof screenDef.headerHtml !== 'string') return defaultHeader;
  return screenDef.headerHtml
    .replace(/\{\{time\}\}/g, formatTime(alarm.time || '--:--', timeFormat24h))
    .replace(/\{\{label\}\}/g, alarm.label || '')
    .replace(/\{\{icon\}\}/g, 'Alarm')
    .replace(/\{\{sound\}\}/g, alarm.soundFileName || 'tone');
}

export async function updatePreview(container) {
  const alarm = getAlarmById(selectedAlarmId);
  if (!alarm) {
    container.innerHTML = '<span style="color:var(--text2)">No alarm selected</span>';
    return;
  }

  if (alarm.triggerType === 'blocking') {
    container.innerHTML = `
      <div style="padding:20px;text-align:center;color:var(--text2)">
        <div class="section-title">Silent hours</div>
        <div>${formatTime(alarm.blockStartTime, timeFormat24h)} – ${formatTime(alarm.blockEndTime, timeFormat24h)}</div>
      </div>`;
    if (container._cleanup) container._cleanup();
    container._cleanup = null;
    return;
  }

  const screenDef = await loadScreen(getCurrentScreenId(alarm, 'primary'));
  if (!screenDef) return;
  if (container._cleanup) container._cleanup();
  container.innerHTML = '';

  const overlay = document.createElement('div');
  overlay.className = 'alarm-overlay';
  overlay.style.position = 'relative';
  overlay.innerHTML = `${buildAlarmHeader(alarm, screenDef)}<div id="previewScreenContainer"></div>`;
  container.appendChild(overlay);

  renderScreen(overlay.querySelector('#previewScreenContainer'), screenDef, {
    disabled: false,
    onAction: type => addLog(`[Preview] ${type}`)
  });
  container._cleanup = () => screenDef.cleanup(overlay.querySelector('#previewScreenContainer'));
}

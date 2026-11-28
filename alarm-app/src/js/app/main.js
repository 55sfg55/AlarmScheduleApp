import { initController } from './controller.js';
import { triggerAlarm } from '../services/alarmRuntime.js';

window.triggerAlarm = triggerAlarm;
window.__TAURI__.event.listen('alarm-triggered', event => triggerAlarm(event.payload)).catch(console.error);

initController();

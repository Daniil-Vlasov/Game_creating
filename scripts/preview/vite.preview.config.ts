/**
 * Стенд превью (UI-1): та же конфигурация, что у игры, но без HMR и без слежения за src/ —
 * параллельные правки src/ другими агентами не перезагружают страницу посреди съёмки.
 * Запуск: npx vite --config scripts/preview/vite.preview.config.ts --port 5311
 */
import { defineConfig, mergeConfig } from 'vite';
import base from '../../vite.config';

export default mergeConfig(base, defineConfig({ root: new URL('../..', import.meta.url).pathname, server: { hmr: false, watch: { ignored: ['**/src/**', '**/docs/**'] } } }));

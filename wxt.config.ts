import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'Web PNG',
    permissions: ['activeTab', 'scripting'],
    action: {
      default_title: 'Capture full page',
    },
    commands: {
      'capture-page': {
        suggested_key: {
          default: 'Alt+Shift+G',
        },
        description: 'Capture full page',
      },
    },
  },
});

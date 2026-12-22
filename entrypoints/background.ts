import { defineBackground } from 'wxt/utils/define-background';

// Scaffold entrypoint only. Campaign 003 adds capture coordination listeners.
export default defineBackground(() => {
  // No listeners yet: this keeps the MV3 service worker minimal for manifest generation.
});

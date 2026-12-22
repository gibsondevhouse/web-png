import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';

import { createChromeCaptureBrowserAdapter } from '../lib/capture/browser-adapter';
import { CaptureCoordinator } from '../lib/capture/coordinator';
import { CaptureJobStore } from '../lib/storage/jobs';

// M1 background coordinator: toolbar action and Alt+Shift+G start one capture job at a time.
export default defineBackground(() => {
  const store = new CaptureJobStore();
  const coordinator = new CaptureCoordinator({
    browser: createChromeCaptureBrowserAdapter(),
    store,
  });

  void coordinator.reconcileOnStartup();

  browser.action.onClicked.addListener(() => {
    void coordinator.startCapture();
  });

  browser.commands.onCommand.addListener((command) => {
    if (command === 'capture-page') void coordinator.startCapture();
  });
});

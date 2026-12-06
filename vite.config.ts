/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // agent worktrees under .claude/ carry their own copies of the tests
  test: { exclude: ['**/node_modules/**', '**/dist/**', '.claude/**'] },
});

import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const inline = mode === 'singlefile';
  return {
    base: './',
    plugins: inline ? [viteSingleFile()] : [],
    build: {
      assetsInlineLimit: inline ? Number.MAX_SAFE_INTEGER : undefined,
      outDir: '.pack-build/app',
    },
  };
});

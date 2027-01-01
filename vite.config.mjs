import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  root: 'src',
  plugins: [
    vue(),
    viteSingleFile(),
    {
      name: 'local-dev-server',
      apply: 'serve',
      transformIndexHtml(html) {
        return html
          .replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline'")
          .replace("connect-src 'none'", "connect-src 'self' ws://127.0.0.1:*")
      },
    },
  ],
  build: { outDir: '../dist', target: 'es2022', modulePreload: false, emptyOutDir: false },
  base: './',
})

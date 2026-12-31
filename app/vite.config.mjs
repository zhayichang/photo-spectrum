import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  plugins: [
    {
      name: 'editor-entry',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html.replace(
            '<meta http-equiv="refresh" content="0; url=./dist/index.html" />',
            '<script type="module" src="./main.ts"></script>',
          )
        },
      },
    },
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
  build: { target: 'es2022', modulePreload: false, emptyOutDir: false },
  base: './',
})

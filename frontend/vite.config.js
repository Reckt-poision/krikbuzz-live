import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'API_PROXY_')
  const target = process.env.API_PROXY_TARGET || env.API_PROXY_TARGET || 'http://127.0.0.1:5000'
  const proxy = {
    '/api': { target },
    '/ws': { target, ws: true },
  }
  return {
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(),{
    name:'krikbuzz-offline-shell',apply:'build',
    generateBundle(_options,bundle){
      const assets=['/','/manifest.webmanifest','/icon.svg',...Object.keys(bundle).filter(name=>/\.(js|css)$/.test(name)).map(name=>`/${name}`)];
      const version=createHash('sha256').update(assets.join('\n')).digest('hex').slice(0,16);
      const source=readFileSync(new URL('./src/service-worker.js',import.meta.url),'utf8').replace("'__BUILD_VERSION__'",JSON.stringify(version)).replace('/*__SHELL__*/[]',JSON.stringify(assets));
      this.emitFile({type:'asset',fileName:'sw.js',source});
    }
  }],
  server: { port: 5173, strictPort: true, proxy },
  preview: { port: 5173, strictPort: true, proxy },
  }
})

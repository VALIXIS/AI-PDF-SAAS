import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { tools } from './catalog.js';
function toolRoutes() {
  return {
    name: 'static-tool-routes',
    configureServer(server) { server.middlewares.use((req, res, next) => { if (req.url?.match(/^\/tools\//)) req.url = '/app.html'; next(); }); },
    generateBundle: { order: 'post', handler(_, bundle) {
      const shell = bundle['app.html']?.source;
      if (!shell) throw Error('Missing workspace HTML');
      for (const [id, title] of tools) this.emitFile({type:'asset',fileName:`tools/${id}/index.html`,source:String(shell).replace('<title>Workspace — AI PDF Toolkit</title>',`<title>${title.replaceAll('&','&amp;')} — AI PDF Toolkit</title><link rel="canonical" href="https://aipdf.valixis.tech/tools/${id}/">`)});
      this.emitFile({type:'asset',fileName:'404.html',source:String(shell)});
    } },
  };
}
function offlineShell() {
  return { name: 'offline-shell', generateBundle: { order: 'post', handler(_, bundle) {
    const urls = ['/', '/app.html', '/privacy.html', '/icon.png', '/material-symbols-subset.woff2', ...Object.keys(bundle).map(name => `/${name}`)];
    const cache = `aipdf-shell-${createHash('sha256').update(urls.join('|')).digest('hex').slice(0,12)}`;
    const script = `const CACHE=${JSON.stringify(cache)},ASSETS=${JSON.stringify([...new Set(urls)])};
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('aipdf-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==self.location.origin)return;
if(request.mode==='navigate'){event.respondWith(fetch(request).then(response=>{if(response.ok)caches.open(CACHE).then(cache=>cache.put(request,response.clone()));return response}).catch(()=>caches.match(request,{ignoreVary:true}).then(hit=>hit||caches.match('/',{ignoreVary:true}))));return}
event.respondWith(caches.match(request,{ignoreVary:true}).then(hit=>hit||fetch(request).then(response=>{if(response.ok)caches.open(CACHE).then(cache=>cache.put(request,response.clone()));return response})))})`;
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: script });
  }}};
}
export default defineConfig({
  base: '/',
  plugins: [toolRoutes(), offlineShell()],
  optimizeDeps: {
    entries: ['index.html', 'app.html', 'studio/*.js'],
    exclude: ['@arshad-shah/qpdf-wasm'],
  },
  worker: { format: 'es' },
  build: { rollupOptions: { input: { home: resolve(import.meta.dirname, 'index.html'), app: resolve(import.meta.dirname, 'app.html'), privacy: resolve(import.meta.dirname, 'privacy.html') } } }
});

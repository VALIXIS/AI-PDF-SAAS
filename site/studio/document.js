import * as pdfjs from 'pdfjs-dist/build/pdf.mjs';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { job } from './jobs.js';
import { esc } from './ui.js';
pdfjs.GlobalWorkerOptions.workerSrc=pdfWorker;
export class DocumentSession {
  constructor(){this.version=0;this.renders=new Set();}
  async open(file,password='',signal){
    const version=++this.version;this.disposeDocument();
    if(!file)throw Error('Choose a PDF first.');if(file.size>50*1024*1024)throw Error('The 50 MB browser limit was exceeded.');
    let bytes=new Uint8Array(await file.arrayBuffer());
    if(password)bytes=await job('decrypt',{bytes,password},signal);
    if(version!==this.version||signal?.aborted)throw new DOMException('Cancelled','AbortError');
    const task=pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false});this.loading=task;
    const abort=()=>task.destroy();signal?.addEventListener('abort',abort,{once:true});
    try{const doc=await task.promise;if(version!==this.version){await task.destroy();throw new DOMException('Cancelled','AbortError');}if(doc.numPages>500){await task.destroy();throw Error('This document exceeds the 500-page browser limit. Split it into smaller documents first.');}this.pdf=doc;this.bytes=bytes;this.file=file;this.count=doc.numPages;this.textCache=new Map();return this;}
    catch(error){if(error.name==='PasswordException')throw Error('This PDF needs a password. Open “Protected PDF”, enter its password and select it again.');throw error;}
    finally{signal?.removeEventListener('abort',abort);}
  }
  async render(number,scale=1,rotation){
    const version=this.version;if(!this.pdf)throw Error('Choose a PDF first.');if(number<1||number>this.count)throw Error('Choose a page within the document.');
    const page=await this.pdf.getPage(number);let viewport=page.getViewport({scale,rotation:rotation??page.rotate});
    if(viewport.width*viewport.height>12000000){scale*=Math.sqrt(12000000/(viewport.width*viewport.height));viewport=page.getViewport({scale,rotation:rotation??page.rotate});}
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.setAttribute('aria-label',`Document page ${number}`);
    const task=page.render({canvasContext:canvas.getContext('2d'),viewport});this.renders.add(task);
    try{await task.promise;if(version!==this.version)throw new DOMException('Cancelled','AbortError');return {canvas,viewport,page};}finally{this.renders.delete(task);}
  }
  async text(number){if(this.textCache.has(number))return this.textCache.get(number);const page=await this.pdf.getPage(number);const content=await page.getTextContent();const text=content.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('').trim();this.textCache.set(number,text);return text;}
  async extract(indexes,{ocr=false,signal,progress=()=>{}}={}){
    let worker;const results=[];
    try{for(let i=0;i<indexes.length;i++){signal?.throwIfAborted();const number=indexes[i]+1;progress(i/indexes.length,`Reading page ${number} (${i+1}/${indexes.length})`);let text=await this.text(number);
      if(!text&&ocr){if(!worker){const {createWorker}=await import('tesseract.js');worker=await createWorker('eng',1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr',langPath:'/ocr',workerBlobURL:false,gzip:false});}const abort=()=>worker.terminate();signal?.addEventListener('abort',abort,{once:true});try{const {canvas}=await this.render(number,1.6);text=(await worker.recognize(canvas)).data.text.trim();canvas.width=canvas.height=0;}finally{signal?.removeEventListener('abort',abort);}}
      results.push(`Page ${number}\n${text||'[No selectable text. Enable OCR to recognize scanned text.]'}`);
    }signal?.throwIfAborted();return results.join('\n\n');}finally{await worker?.terminate();}
  }
  disposeDocument(){for(const t of this.renders)t.cancel();this.renders.clear();this.loading?.destroy();this.pdf=null;this.bytes=null;this.textCache?.clear();}
  dispose(){this.version++;this.disposeDocument();}
}
export class Stage {
  constructor(root,session,{onPage=()=>{},overlay}={}){
    this.root=root;this.session=session;this.number=1;this.zoom='fit';this.version=0;this.onPage=onPage;this.overlay=overlay;
    root.innerHTML=`<div class="stage-toolbar" role="group" aria-label="Document navigation"><button data-prev aria-label="Previous page">←</button><label class="stage-page-label">Page <input class="stage-page" type="number" min="1" value="1" aria-label="Page number"> <span data-total></span></label><button data-next aria-label="Next page">→</button><select class="stage-zoom" aria-label="Zoom"><option value="fit">Fit page</option><option value="width">Fit width</option><option value="0.75">75%</option><option value="1">100%</option><option value="1.5">150%</option><option value="2">200%</option></select></div><div class="stage-scroll"><div class="stage-paper"></div></div><p class="stage-error" role="status"></p>`;
    this.paper=root.querySelector('.stage-paper');this.scroll=root.querySelector('.stage-scroll');
    root.querySelector('[data-prev]').onclick=()=>this.safeShow(this.number-1);root.querySelector('[data-next]').onclick=()=>this.safeShow(this.number+1);
    root.querySelector('.stage-page').onchange=e=>this.safeShow(Number(e.target.value));root.querySelector('.stage-zoom').onchange=e=>{this.zoom=e.target.value;this.safeShow(this.number);};
    this.resize=new ResizeObserver(()=>{clearTimeout(this.resizeTimer);this.resizeTimer=setTimeout(()=>{if(this.session.pdf&&['fit','width'].includes(this.zoom))this.safeShow(this.number);},150);});this.resize.observe(root);
  }
  safeShow(n){this.show(n).catch(e=>{if(e.name!=='RenderingCancelledException'&&e.name!=='AbortError')this.root.querySelector('.stage-error').textContent=e.message;});}
  async show(n=this.number){
    if(!this.session.pdf)return;const token=++this.version;this.number=Math.max(1,Math.min(this.session.count,Math.round(n)||1));this.root.querySelector('.stage-page').value=this.number;this.paper.setAttribute('aria-busy','true');
    const p=await this.session.pdf.getPage(this.number),view=p.getViewport({scale:1});let scale=Number(this.zoom);
    if(this.zoom==='fit'||this.zoom==='width'){const width=Math.max(200,this.root.clientWidth-48);scale=width/view.width;if(this.zoom==='fit')scale=Math.min(scale,600/view.height);}
    const rendered=await this.session.render(this.number,scale);if(token!==this.version){rendered.canvas.width=0;return;}
    this.viewport=rendered.viewport;this.paper.replaceChildren(rendered.canvas);this.paper.style.width=`${rendered.canvas.width}px`;this.paper.style.height=`${rendered.canvas.height}px`;
    this.root.querySelector('.stage-page').value=this.number;this.root.querySelector('.stage-page').max=this.session.count;this.root.querySelector('[data-total]').textContent=`/ ${this.session.count}`;
    this.root.querySelector('[data-prev]').disabled=this.number<=1;this.root.querySelector('[data-next]').disabled=this.number>=this.session.count;
    this.root.querySelector('.stage-error').textContent='';this.paper.setAttribute('aria-busy','false');this.overlay?.(this);this.onPage(this.number);return rendered;
  }
  point(x,y){return this.viewport.convertToPdfPoint(x*this.viewport.width,y*this.viewport.height);}
  dispose(){this.version++;clearTimeout(this.resizeTimer);this.resize.disconnect();this.paper.querySelectorAll('canvas').forEach(c=>c.width=c.height=0);}
}
export function sessionFor(ws){const session=new DocumentSession();ws.cleanups.push(()=>session.dispose());return session;}
export function selectionRange(text,count){const result=[];for(const part of text.split(',')){const m=part.trim().match(/^(\d+)(?:-(\d+))?$/);if(!m)throw Error('Use page numbers like 1-3,5.');const a=+m[1],b=+(m[2]||m[1]);if(a<1||b<a||b>count)throw Error(`Choose pages from 1 to ${count}.`);for(let n=a;n<=b;n++)if(!result.includes(n-1))result.push(n-1);}return result;}
export async function highlightStageMatches(stage, query) {
  stage.paper.querySelector('.pdf-highlight-layer')?.remove();
  const q = (query || '').trim().toLowerCase();
  if (!q || !stage.session?.pdf || !stage.viewport) return 0;
  const page = await stage.session.pdf.getPage(stage.number);
  const content = await page.getTextContent();
  const layer = document.createElement('div');
  layer.className = 'pdf-highlight-layer';
  let count = 0;
  for (const item of content.items) {
    if (!item.str) continue;
    const lower = item.str.toLowerCase();
    let idx = lower.indexOf(q);
    if (idx < 0) continue;
    const tx = pdfjs.Util.transform(stage.viewport.transform, item.transform);
    const fontH = Math.max(10, Math.hypot(tx[2], tx[3]) || (item.height || 12) * stage.viewport.scale);
    const totalW = Math.max(6, (item.width || 0) * stage.viewport.scale);
    const len = Math.max(1, item.str.length);
    while (idx >= 0) {
      const startRatio = idx / len;
      const matchRatio = q.length / len;
      const left = tx[4] + totalW * startRatio;
      const top = tx[5] - fontH * 0.88;
      const width = Math.max(8, totalW * matchRatio);
      const mark = document.createElement('mark');
      mark.className = 'pdf-search-highlight';
      Object.assign(mark.style, {
        left: `${(left / stage.viewport.width) * 100}%`,
        top: `${(top / stage.viewport.height) * 100}%`,
        width: `${(width / stage.viewport.width) * 100}%`,
        height: `${((fontH * 1.1) / stage.viewport.height) * 100}%`,
      });
      layer.append(mark);
      count++;
      idx = lower.indexOf(q, idx + q.length);
    }
  }
  if (count) stage.paper.append(layer);
  return count;
}
export async function thumbnailBoard(root,session,items,onChange,options={}){
  root.innerHTML='';let dragged;const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);const card=entry.target;const item=items[Number(card.dataset.pos)];if(item?.editedUrl){const img=new Image();img.src=item.editedUrl;img.alt=`Edited page ${item.index+1}`;img.className='edited-thumb';card.querySelector('.thumb-picture').replaceChildren(img);continue;}session.render(Number(card.dataset.page)+1,.22).then(({canvas})=>{if(card.isConnected){card.querySelector('.thumb-picture').replaceChildren(canvas);canvas.style.transform=`rotate(${Number(card.dataset.rotation)||0}deg)`;}}).catch(()=>{});}}, {rootMargin:'150px'});
  for(let pos=0;pos<items.length;pos++){
    const item=items[pos],card=document.createElement('article');card.className='page-card';card.dataset.page=item.index;card.dataset.pos=pos;card.dataset.rotation=item.rotation||0;card.draggable=!!options.reorder;
    card.innerHTML=`<label class="page-select"><input type="checkbox" aria-label="Select page ${item.index+1}" ${item.selected?'checked':''}><span>Page ${item.index+1}${item.editedBytes?' · Edited':''}</span></label><div class="thumb-picture" ${options.onInspect?'role="button" tabindex="0" title="Click to view larger, crop or edit"':''}><span>Loading page…</span></div><div class="page-actions">${options.reorder?'<button data-move="-1" aria-label="Move page earlier">←</button><button data-move="1" aria-label="Move page later">→</button>':''}${options.rotate?'<button data-rotate aria-label="Rotate page clockwise">↻</button>':''}${options.onInspect?'<button data-inspect aria-label="View, crop or edit page">✎</button>':''}${options.remove?'<button data-remove aria-label="Remove page">×</button>':''}</div><small>${item.rotation?`${item.rotation}° · `:''}Output ${pos+1}</small>`;
    card.querySelector('input').onchange=e=>onChange('select',pos,e.target.checked);
    card.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>onChange('move',pos,pos+Number(b.dataset.move)));
    card.querySelector('[data-rotate]')?.addEventListener('click',()=>onChange('rotate',pos));card.querySelector('[data-remove]')?.addEventListener('click',()=>onChange('remove',pos));
    if(options.onInspect){const tp=card.querySelector('.thumb-picture');tp.onclick=()=>options.onInspect(pos,item);tp.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();options.onInspect(pos,item);}};card.querySelector('[data-inspect]')?.addEventListener('click',()=>options.onInspect(pos,item));}
    card.ondragstart=e=>{if(e.target.closest('button,input')){e.preventDefault();return;}dragged=pos;card.classList.add('drag-source');};card.ondragend=()=>card.classList.remove('drag-source');card.ondragover=e=>e.preventDefault();card.ondrop=e=>{e.preventDefault();if(dragged!==undefined)onChange('move',dragged,pos);};root.append(card);observer.observe(card);
  }return ()=>observer.disconnect();
}

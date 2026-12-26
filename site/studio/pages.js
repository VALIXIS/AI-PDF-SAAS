import { uploader, bindUpload, sourcePassword } from './workspace.js';
import { sessionFor, Stage, thumbnailBoard, selectionRange, highlightStageMatches } from './document.js';
import { button, field, select, check, esc, bytesLabel } from './ui.js';
import { job } from './jobs.js';
import { openImageEditor } from './image-editor.js';
export async function mount(ws){
  if(ws.id==='merge')return mountMerge(ws);
  const id=ws.id,session=sessionFor(ws);let items=[],undo=[],boardCleanup,stage,activeQuery='';
  const isBoard=['organize','split','rotate','pdf-image'].includes(id);
  const action={organize:'Save arranged PDF',split:'Export selected pages',rotate:'Save rotated PDF','pdf-image':'Export page images',extract:'Extract text'}[id];
  const titles={organize:'Your page board',split:'Choose the pages you need',rotate:'Find the right orientation','pdf-image':'Turn pages into images',viewer:'A little room to read',extract:'From document to editable text'};
  let inspector='<h2>Source document</h2>'+sourcePassword()+uploader(ws)+'<div id="sourceInfo" class="source-info"></div>';
  if(isBoard)inspector+='<hr>'+field('range','Page selection','', 'text','placeholder="All pages, or 1-3,5"')+button('applyRange','Select range')+'<div class="button-row">'+button('selectAll','Select all','quiet')+button('selectNone','Clear','quiet')+'</div><p id="selectionCount" class="help">Select a document to begin.</p>';
  if(id==='split')inspector+=select('splitMode','Output',[['single','One PDF with selected pages'],['separate','Separate PDFs in a ZIP']]);
  if(id==='pdf-image')inspector+=select('resolution','Image resolution',[['1','72 dpi · small'],['2','144 dpi · balanced'],['3','216 dpi · detailed']],'2')+select('imageOutput','Download',[['zip','All selected pages as ZIP'],['single','One selected page as PNG']])+'<p class="help">Higher resolution takes more time and memory.</p>';
  if(id==='extract')inspector+=field('range','Pages to extract','','text','placeholder="All pages, or 1-3,5"')+check('ocr','Recognize scanned text with local OCR',true)+'<p class="help">English OCR runs on your device. Scanned documents may take longer.</p>';
  if(id==='viewer')inspector+='<hr>'+field('searchText','Find selectable text','','search')+button('findText','Find in document')+'<div id="searchResults" class="search-results"></div>';
  const boardToolbar=['organize','rotate'].includes(id)?`<div class="toolbar">${button('rotateSelected','↻ Rotate selected')}${id==='organize'?button('deleteSelected','Remove selected'):''}${button('undo','Undo','quiet')}${button('reset','Reset','quiet')}</div>`:'';
  const body=`<div class="surface-heading"><h2>${titles[id]}</h2><span class="subtle-tag">${id==='viewer'?'READ':isBoard?'PAGES':'EXTRACT'}</span></div>${boardToolbar}<div id="documentEmpty" class="canvas-empty"><span class="empty-glyph">${isBoard?'▤':'▱'}</span><p>Your document will appear here.</p><small>Choose a PDF to begin.</small></div>${isBoard?'<div id="pageBoard" class="page-board"></div>':'<div id="documentStage"></div>'}${id==='extract'?'<div class="text-output"><div class="surface-heading"><h2>Extracted text</h2><button id="copyText" class="quiet">Copy text</button></div><textarea id="extractedText" aria-label="Extracted text" placeholder="Text will appear here after extraction."></textarea></div>':''}`;
  ws.layout(isBoard?'board-workbench':id==='extract'?'extract-workbench':'reading-workbench',body,inspector,action?`<p>Adjust your selection, then review your output.</p><button id="run" data-process class="primary">${action} ↗</button>`:'');
  ws.cleanups.push(()=>boardCleanup?.());
  const snapshot=()=>{undo.push(structuredClone(items));if(undo.length>30)undo.shift();};
  const inspectPage=async(pos,item)=>{
    if(!session.pdf)return;
    let src=item.editedUrl;
    if(!src){
      const {canvas}=await session.render(item.index+1,id==='pdf-image'?ws.number('resolution'):1.5,undefined);
      const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
      canvas.width=canvas.height=0;
      src=URL.createObjectURL(blob);
    }
    openImageEditor({
      src,
      title:`Page ${item.index+1}`,
      angle:item.editedUrl?0:item.rotation,
      onSave:async blob=>{
        if(item.editedUrl)URL.revokeObjectURL(item.editedUrl);
        item.editedBytes=new Uint8Array(await blob.arrayBuffer());
        item.editedUrl=URL.createObjectURL(blob);
        ws.cleanups.push(()=>{if(item.editedUrl)URL.revokeObjectURL(item.editedUrl);});
        await draw();
        ws.status(`Saved edits for Page ${item.index+1}.`);
      }
    });
  };
  const draw=async()=>{if(!ws.alive)return;boardCleanup?.();boardCleanup=await thumbnailBoard(ws.el('pageBoard'),session,items,async(type,pos,value)=>{if(type!=='select')snapshot();if(type==='select')items[pos].selected=value;if(type==='move'&&value>=0&&value<items.length){const [item]=items.splice(pos,1);items.splice(value,0,item);}if(type==='rotate')items[pos].rotation=(items[pos].rotation+90)%360;if(type==='remove')items.splice(pos,1);await draw();},{reorder:id==='organize',rotate:['organize','rotate'].includes(id),remove:id==='organize',onInspect:inspectPage});ws.el('selectionCount').textContent=`${items.filter(x=>x.selected).length} selected · ${items.length} output pages`;};
  bindUpload(ws,async files=>{
    const opened=await ws.task('Opening your document…',async signal=>{await session.open(files[0],ws.value('sourcePassword'),signal);return true;});if(!opened||!ws.alive)return;
    items=Array.from({length:session.count},(_,index)=>({index,rotation:0,selected:true}));undo=[];activeQuery='';
    ws.el('documentEmpty').hidden=true;ws.el('uploadZone').classList.add('compact');ws.el('sourceInfo').textContent=`${files[0].name} · ${session.count} pages · ${bytesLabel(files[0].size)}`;
    if(isBoard)await draw();else{stage?.dispose();stage=new Stage(ws.el('documentStage'),session,{overlay:s=>{if(id==='viewer'&&activeQuery)highlightStageMatches(s,activeQuery);}});ws.cleanups.push(()=>stage.dispose());await stage.show(1);}ws.status('Document ready. Make it yours.');
  });
  ws.on('selectAll','click',()=>{items.forEach(x=>x.selected=true);return draw();});ws.on('selectNone','click',()=>{items.forEach(x=>x.selected=false);return draw();});
  ws.on('applyRange','click',()=>{if(!session.pdf)throw Error('Choose a PDF first.');const indexes=ws.value('range').trim()?selectionRange(ws.value('range'),session.count):items.map(x=>x.index);items.forEach(x=>x.selected=indexes.includes(x.index));return draw();});
  ws.on('rotateSelected','click',()=>{snapshot();items.filter(x=>x.selected).forEach(x=>x.rotation=(x.rotation+90)%360);return draw();});
  ws.on('deleteSelected','click',()=>{snapshot();items=items.filter(x=>!x.selected);return draw();});ws.on('undo','click',()=>{if(undo.length)items=undo.pop();return draw();});
  ws.on('reset','click',()=>{snapshot();items=Array.from({length:session.count||0},(_,index)=>({index,rotation:0,selected:true}));return draw();});
  ws.on('findText','click',async()=>{const query=ws.value('searchText').trim().toLowerCase();if(!query)throw Error('Enter text to find.');if(!session.pdf)throw Error('Choose a PDF first.');activeQuery=query;const found=await ws.task('Searching pages…',async(signal,progress)=>{const hits=[];for(let n=1;n<=session.count;n++){signal.throwIfAborted();const text=await session.text(n);const pos=text.toLowerCase().indexOf(query);if(pos>=0)hits.push({page:n,text:text.slice(Math.max(0,pos-35),pos+query.length+65)});progress(n/session.count,`Searching page ${n}`);}return hits;});if(!found)return;ws.el('searchResults').innerHTML=found.length?found.map(hit=>`<button class="search-hit" data-page="${hit.page}"><b>Page ${hit.page}</b><span>${esc(hit.text)}</span></button>`).join(''):'<p>No matching selectable text. Scanned pages need OCR in PDF to Text.</p>';ws.el('searchResults').querySelectorAll('button').forEach(b=>b.onclick=()=>stage.safeShow(+b.dataset.page));if(found.length)await stage.show(found[0].page);else await highlightStageMatches(stage,'');ws.status(`${found.length} matching pages.`);});
  ws.on('copyText','click',async()=>{await navigator.clipboard.writeText(ws.value('extractedText'));ws.status('Text copied.');});
  ws.on('run','click',async()=>{
    if(!session.pdf)throw Error('Choose a PDF first.');
    const indexes=items.filter(x=>x.selected).map(x=>x.index);let name=`${id}.pdf`,type='application/pdf';
    const result=await ws.task('Preparing your output…',async(signal,progress)=>{
      if(id==='organize'||id==='rotate')return job('arrange',{bytes:session.bytes,pages:items},signal,progress);
      if(id==='split'){const separate=ws.value('splitMode')==='separate';if(separate){name='split-pages.zip';type='application/zip';}return job('split',{bytes:session.bytes,indexes,separate},signal,progress);}
      if(id==='pdf-image'){
        if(!indexes.length)throw Error('Select at least one page.');const single=ws.value('imageOutput')==='single';if(single&&indexes.length!==1)throw Error('Select exactly one page for an individual PNG.');const files=[];
        for(let i=0;i<indexes.length;i++){signal.throwIfAborted();progress(i/indexes.length,`Rendering image ${i+1} of ${indexes.length}`);const item=items.find(x=>x.selected&&x.index===indexes[i]);if(item?.editedBytes){files.push({name:`page-${indexes[i]+1}.png`,data:item.editedBytes});continue;}const {canvas}=await session.render(indexes[i]+1,ws.number('resolution'));const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));files.push({name:`page-${indexes[i]+1}.png`,data:new Uint8Array(await blob.arrayBuffer())});canvas.width=canvas.height=0;}
        if(single){name=files[0].name;type='image/png';return files[0].data;}name='pdf-pages.zip';type='application/zip';return job('zip',{files},signal,progress);
      }
      if(id==='extract'){const selected=ws.value('range').trim()?selectionRange(ws.value('range'),session.count):Array.from({length:session.count},(_,n)=>n);name='extracted.txt';type='text/plain';return session.extract(selected,{ocr:ws.el('ocr').checked,signal,progress});}
    });
    if(result===undefined)return;if(id==='extract')ws.el('extractedText').value=result;ws.result(result,name,type);
  });
}
async function mountMerge(ws){
  let files=[],undo=[],dragged;
  ws.layout('merge-workbench','<div class="surface-heading"><h2>Build your document</h2><span class="subtle-tag">ASSEMBLE</span></div><p class="help">Drag files into order. Pages stay in their original order inside each file.</p><div id="mergeList" class="merge-list"><div class="canvas-empty">Add two or more PDFs to get started.</div></div>',`<h2>Add documents</h2>${sourcePassword()}${uploader(ws,{multiple:true,label:'Add PDFs to merge'})}<div id="mergeTotal" class="metric"></div>${button('undo','Undo order / removal','quiet')}`, '<p>Review the assembly order before merging.</p><button id="run" data-process class="primary">Merge PDFs ↗</button>');
  const draw=()=>{ws.el('mergeTotal').textContent=`${files.length} documents · ${files.reduce((n,f)=>n+f.session.count,0)} pages`;ws.el('mergeList').innerHTML=files.map((f,i)=>`<article class="merge-row" draggable="true" data-index="${i}"><span class="order-number">${i+1}</span><div class="merge-thumb" id="mergeThumb${i}"></div><div class="merge-info"><h3>${esc(f.name)}</h3><p>${f.session.count} pages · ${bytesLabel(f.size)}</p></div><div class="button-row"><button data-action="up" aria-label="Move ${esc(f.name)} earlier">↑</button><button data-action="down" aria-label="Move ${esc(f.name)} later">↓</button><button data-action="inspect">Inspect</button><button data-action="remove" aria-label="Remove ${esc(f.name)}">×</button></div><div class="merge-inspect" hidden></div></article>`).join('');
    ws.el('mergeList').querySelectorAll('article').forEach(row=>{const i=+row.dataset.index;files[i].session.render(1,.18).then(r=>{if(row.isConnected)row.querySelector('.merge-thumb').replaceChildren(r.canvas);}).catch(()=>{});row.onclick=async e=>{const action=e.target.dataset.action;if(!action)return;if(action==='inspect'){const region=row.querySelector('.merge-inspect');region.hidden=!region.hidden;if(!region.hidden){const stage=new Stage(region,files[i].session);ws.cleanups.push(()=>stage.dispose());await stage.show(1);}return;}undo.push([...files]);if(action==='remove')files.splice(i,1);else{const target=i+(action==='up'?-1:1);if(target>=0&&target<files.length)[files[i],files[target]]=[files[target],files[i]];}draw();};row.ondragstart=()=>dragged=i;row.ondragover=e=>e.preventDefault();row.ondrop=e=>{e.preventDefault();if(dragged===undefined)return;undo.push([...files]);const [f]=files.splice(dragged,1);files.splice(i,0,f);draw();};});};
  bindUpload(ws,async selected=>{const opened=await ws.task('Reading documents…',async(signal,progress)=>{const next=[];for(let i=0;i<selected.length;i++){const session=sessionFor(ws);await session.open(selected[i],ws.value('sourcePassword'),signal);next.push({session,name:selected[i].name,size:selected[i].size});progress((i+1)/selected.length,`Reading document ${i+1}`);}return next;});if(opened){files.push(...opened);ws.el('uploadZone').classList.add('compact');draw();ws.status('Documents ready. Arrange them in order.');}});
  ws.on('undo','click',()=>{if(undo.length)files=undo.pop();draw();});
  ws.on('run','click',async()=>{const result=await ws.task('Merging documents…',(signal,progress)=>job('merge',{files:files.map(f=>f.session.bytes)},signal,progress));if(result)ws.result(result,'merged.pdf');});
}

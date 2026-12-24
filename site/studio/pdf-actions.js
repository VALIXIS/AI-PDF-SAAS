import { PDFDocument, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField, degrees, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import regularUrl from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url';
import boldUrl from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url';

const color = hex => { const v = /^#[a-f\d]{6}$/i.test(hex || '') ? hex : '#14213a'; return rgb(...[1,3,5].map(i => parseInt(v.slice(i,i+2),16)/255)); };
async function font(doc, bold = false) { doc.registerFontkit(fontkit); return doc.embedFont(await (await fetch(bold ? boldUrl : regularUrl)).arrayBuffer(), {subset:true}); }
export function dimensions(o = {}) { let size = o.paper === 'letter' ? [612,792] : [595.28,841.89]; if (o.orientation === 'landscape') size.reverse(); return size; }
function pageIndexes(doc, indexes) { const list = indexes ?? doc.getPageIndices(); if (!list.length || list.some(n => !Number.isInteger(n) || n < 0 || n >= doc.getPageCount())) throw Error('Select at least one valid page.'); return list; }
async function qpdf() { const q = await import('@arshad-shah/qpdf-wasm'); const {default:url} = await import('@arshad-shah/qpdf-wasm/qpdf.wasm?url'); q.configure({wasmUrl:url}); return q; }
export async function processPdf(action, p, progress = () => {}) {
  if (action === 'decrypt') { const q = await qpdf(); return (await q.decrypt(p.bytes,p.password)).bytes; }
  if (action === 'compress') { const q = await qpdf(); const result = await q.optimize(p.bytes,{objectStreams:'generate',compressStreams:true,recompressFlate:true,removeUnreferenced:true}); return {bytes:result.bytes.length < p.bytes.length ? result.bytes : p.bytes,before:p.bytes.length,attempted:result.bytes.length}; }
  if (action === 'protect') {
    if (!p.user || !p.owner) throw Error('Enter both passwords.'); if (p.user === p.owner) throw Error('Use different open and owner passwords.');
    const q = await qpdf(); const result = await q.encrypt(p.bytes,{userPassword:p.user,ownerPassword:p.owner,permissions:{print:'full',extract:false,modify:'none'}});
    const state = await q.inspect(result.bytes); if (!state.encrypted || !state.needsPassword) throw Error('Password verification failed.');
    await q.decrypt(result.bytes,p.user); return result.bytes;
  }
  if (action === 'zip') { const {default:JSZip} = await import('jszip'); const zip = new JSZip(); p.files.forEach(f => zip.file(f.name,f.data)); return zip.generateAsync({type:'uint8array'}, m => progress(m.percent/100,'Packing your files…')); }
  if (action === 'write') return writeDocument(p, progress);
  if (action === 'images') {
    if (!p.images.length) throw Error('Add at least one image.');
    const doc = await PDFDocument.create(); const [w,h] = dimensions(p); const margin = Number(p.margin ?? 36);
    if (!(margin >= 0 && margin <= 100)) throw Error('Use margins between 0 and 100 points.');
    for (let i=0;i<p.images.length;i++) { const im = await doc.embedPng(p.images[i]); const scale = (p.fit==='cover'?Math.max:Math.min)((w-2*margin)/im.width,(h-2*margin)/im.height); const page = doc.addPage([w,h]); page.pushOperators(pushGraphicsState(),rectangle(margin,margin,w-2*margin,h-2*margin),clip(),endPath()); page.drawImage(im,{x:(w-im.width*scale)/2,y:(h-im.height*scale)/2,width:im.width*scale,height:im.height*scale}); page.pushOperators(popGraphicsState()); progress((i+1)/p.images.length,`Preparing image ${i+1} of ${p.images.length}`); } return doc.save();
  }
  if (action === 'rasterPdf') {
    const doc = await PDFDocument.create(); for (const item of p.pages) { const im = await doc.embedPng(item.bytes); const page=doc.addPage([item.width,item.height]); page.drawImage(im,{x:0,y:0,width:item.width,height:item.height}); } return doc.save();
  }
  if (action === 'merge') { if(p.files.length<2)throw Error('Add at least two PDFs.'); const out=await PDFDocument.create(); for(let i=0;i<p.files.length;i++){const doc=await PDFDocument.load(p.files[i]); (await out.copyPages(doc,doc.getPageIndices())).forEach(page=>out.addPage(page));progress((i+1)/p.files.length,`Merging document ${i+1}`);} return out.save(); }
  const doc = await PDFDocument.load(p.bytes);
  if (action === 'arrange') { const out=await PDFDocument.create(); const list=pageIndexes(doc,p.pages.map(x=>x.index)); const copied=await out.copyPages(doc,list); copied.forEach((page,i)=>{page.setRotation(degrees((page.getRotation().angle+(p.pages[i].rotation||0)+360)%360));out.addPage(page);});return out.save(); }
  if (action === 'split') {
    const indexes=pageIndexes(doc,p.indexes); const files=[];
    for (const group of p.separate ? indexes.map(n=>[n]) : [indexes]) { const out=await PDFDocument.create(); (await out.copyPages(doc,group)).forEach(page=>out.addPage(page)); files.push({name:`page-${group[0]+1}.pdf`,data:await out.save()}); }
    return p.separate ? processPdf('zip',{files},progress) : files[0].data;
  }
  if (action === 'fields') {
    return doc.getForm().getFields().map(f=>{
      const type=f instanceof PDFCheckBox?'checkbox':f instanceof PDFRadioGroup?'radio':f instanceof PDFDropdown||f instanceof PDFOptionList?'select':f instanceof PDFTextField?'text':'unsupported';
      const value=type==='checkbox'?f.isChecked():type==='radio'?f.getSelected():type==='select'?f.getSelected():type==='text'?f.getText():'';
      const widgets=f.acroField.getWidgets().map(widget=>{let pageIndex=doc.getPages().findIndex(page=>page.ref===widget.P()); if(pageIndex<0)pageIndex=0;return {page:pageIndex,rect:widget.getRectangle()};});
      return {name:f.getName(),type,value,options:typeof f.getOptions==='function'?f.getOptions():[],widgets,readonly:f.isReadOnly(),multi:typeof f.isMultiselect==='function'&&f.isMultiselect()};
    });
  }
  if (action === 'fill') {
    const form=doc.getForm(); for (const [name,value] of Object.entries(p.values)) { const f=form.getField(name);if(f.isReadOnly())continue; if(f instanceof PDFCheckBox)value?f.check():f.uncheck();else if(f instanceof PDFTextField)f.setText(String(value));else if(f instanceof PDFDropdown||f instanceof PDFOptionList||f instanceof PDFRadioGroup){if(!value || Array.isArray(value)&&!value.length)f.clear();else f.select(value);} }
    form.updateFieldAppearances(await font(doc)); return doc.save();
  }
  if (action === 'objects') {
    const regular=await font(doc);
    for(const item of p.objects){ const page=doc.getPage(item.page); if(!page)throw Error('Page not found.');
      if(item.kind==='signature'){const im=await doc.embedPng(item.bytes);page.drawImage(im,{x:item.px,y:item.py,width:item.pw,height:item.ph,rotate:degrees(item.angle)});}
      else {const size=Math.max(6,Math.min(96,item.fontSize||16));page.drawText(item.text,{x:item.px,y:item.py,size,font:regular,color:color(item.color),rotate:degrees(item.angle),maxWidth:item.pw,lineHeight:size*1.2});}
    } return doc.save();
  }
  if(action==='watermark'){
    if(!p.text.trim())throw Error('Enter watermark text.');const f=await font(doc,true);const indexes=pageIndexes(doc,p.indexes);
    const size=Number(p.size),opacity=Number(p.opacity),angle=Number(p.angle);if(!(size>=8&&size<=96&&opacity>=.05&&opacity<=1&&angle>=-90&&angle<=90))throw Error('Check the watermark appearance settings.');
    for(const i of indexes){const page=doc.getPage(i),{width,height}=page.getSize();const tw=f.widthOfTextAtSize(p.text,size);const a=angle*Math.PI/180;const x=width*p.x-(tw*Math.cos(a)-size*Math.sin(a))/2,y=height*p.y-(tw*Math.sin(a)+size*Math.cos(a))/2;page.drawText(p.text,{x,y,size,font:f,color:color(p.color),opacity,rotate:degrees(angle)});}return doc.save();
  }
  throw Error('Unknown document action.');
}
async function writeDocument(p, progress) {
  const doc=await PDFDocument.create(),regular=await font(doc),bold=await font(doc,true);const [width,height]=dimensions(p);const margin=Number(p.margin??36),base=Number(p.fontSize??12),leading=Number(p.leading??1.5);
  if(!(margin>=0&&margin<=100&&base>=8&&base<=32&&leading>=1&&leading<=2.5))throw Error('Check font size, spacing and margins.');
  let page=doc.addPage([width,height]),y=height-margin;const next=()=>{page=doc.addPage([width,height]);y=height-margin;};
  const blocks=[...(p.title?[{tag:'h1',text:p.title}]:[]),...(p.blocks||[{tag:'p',text:p.text||''}])];
  if(!blocks.some(b=>b.text.trim()))throw Error('Write some text before creating a PDF.');
  for(let i=0;i<blocks.length;i++) { const block=blocks[i],isHeading=/^h[1-6]$/.test(block.tag),size=isHeading?Math.max(base+2,26-Number(block.tag[1])*2):base,f=isHeading?bold:regular,lineHeight=size*leading;
    const raw=(block.tag==='li'?'• ':'')+block.text;const maxWidth=width-2*margin;
    for(const paragraph of raw.split(/\r?\n/)){let line='';const flush=()=>{if(y-lineHeight<margin)next();y-=lineHeight;if(line)page.drawText(line,{x:margin,y,font:f,size,color:rgb(.07,.1,.16)});line='';};
      for(const word of paragraph.split(/\s+/)){const trial=line?line+' '+word:word;if(f.widthOfTextAtSize(trial,size)<=maxWidth){line=trial;continue;}if(line)flush();for(const char of word){if(f.widthOfTextAtSize(line+char,size)>maxWidth)flush();line+=char;}}flush();}
    y-=size*.45;progress((i+1)/blocks.length,'Laying out document…');
  }return doc.save();
}

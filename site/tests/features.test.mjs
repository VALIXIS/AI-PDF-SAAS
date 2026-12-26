import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import JSZip from 'jszip';
import { server,fixtures,file,png,drawSignature } from './helpers.mjs';
const ids=['images','txt','markdown','html','merge','split','organize','rotate','viewer','pdf-image','extract','editor','sign','signature','form','watermark','page-numbers','redact','protect','compress','ai-pdf','refine','chat','summary'];
async function textOf(data){const task=pdfjs.getDocument({data:new Uint8Array(data)});const doc=await task.promise;let text='';for(let i=1;i<=doc.numPages;i++)text+=(await(await doc.getPage(i)).getTextContent()).items.map(x=>x.str).join(' ');await task.destroy();return text;}
test('24 tools: real inputs, reviewed downloads, password and redaction verification', {timeout:300000}, async()=>{
  const host=await server(4174,true);const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));const {pdf,form}=await fixtures();let encrypted;
  const image=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=400;c.height=240;const x=c.getContext('2d');x.fillStyle='#e03131';x.fillRect(0,0,400,240);x.fillStyle='white';x.font='30px Arial';x.fillText('Image test',35,120);return c.toDataURL('image/png');})).split(',')[1],'base64');
  await page.route(`${host.base}/ai`,r=>r.fulfill({contentType:'application/json',body:JSON.stringify({text:'Generated response for testing. Overview: sample document. Actions: review the facts.'})}));
  try{
    for(const id of ids){
      console.log(`Checking ${id}`);
      await page.goto(`${host.base}/tools/${id}/`);await page.locator('.work-surface').waitFor();
      if(id==='images')await page.locator('#upload').setInputFiles(file(image,'sample.png','image/png'));
      else if(id==='merge')await page.locator('#upload').setInputFiles([file(pdf,'one.pdf'),file(pdf,'two.pdf')]);
      else if(await page.locator('#upload').count())await page.locator('#upload').setInputFiles(file(id==='form'?form:pdf));
      if(['txt','markdown','html','ai-pdf','refine'].includes(id))await page.locator('#source').fill(id==='html'?'<h1>Report</h1><p>Content</p>':id==='markdown'?'# Report\n\nContent':'Simple test content');
      if(id==='images')await page.locator('.image-card').waitFor();if(id==='merge')await page.locator('.merge-row').nth(1).waitFor();
      if(['organize','split','rotate','pdf-image'].includes(id))await page.locator('.page-card').nth(1).waitFor();
      if(id==='organize'){await page.locator('.page-card').first().locator('[data-move="1"]').click();await page.locator('.page-card').first().locator('[data-rotate]').click();}
      if(id==='split'){await page.locator('#range').fill('1');await page.locator('#applyRange').click();}if(id==='rotate')await page.locator('#rotateSelected').click();
      if(id==='viewer'){await page.locator('.stage-paper canvas').waitFor();await page.locator('[data-next]').click();assert.equal(await page.locator('.stage-page').inputValue(),'2');await page.locator('.stage-zoom').selectOption('1.5');await page.locator('#searchText').fill('SECRET');await page.locator('#findText').click();await page.locator('.search-hit').nth(1).waitFor();await page.locator('.pdf-search-highlight').first().waitFor();continue;}
      if(id==='editor'){await page.locator('.stage-paper canvas').waitFor();await page.locator('#addObject').click();await page.locator('#annotation').fill('Added note');await page.locator('#annotation').blur();await page.locator('#textColorTrigger').click();await page.locator('.color-swatch-btn[data-swatch="#e03131"]').click();}
      if(['sign','signature'].includes(id)){if(id==='sign')await page.locator('.stage-paper canvas').waitFor();await drawSignature(page);if(id==='sign'){await page.locator('#addSignature').click();await page.locator('#addStamp').click();}}
      if(id==='form'){await page.locator('.form-field-row').first().waitFor();assert.equal(await page.locator('.inspector [aria-label="Full Name"]').inputValue(),'Original');await page.locator('.inspector [aria-label="Full Name"]').fill('Jane Example');await page.locator('.inspector [aria-label="Agreed"]').check();await page.locator('.inspector [aria-label="Category"]').selectOption('Business');await page.locator('.inspector [aria-label="Choice"]').selectOption('Two');}
      if(id==='redact'){await page.locator('.stage-paper canvas').waitFor();await page.locator('#addObject').click();await page.locator('.stage-paper').scrollIntoViewIfNeeded();const box=await page.locator('.stage-paper').boundingBox();await page.mouse.move(box.x+box.width*.08,box.y+box.height*.1);await page.mouse.down();await page.mouse.move(box.x+box.width*.9,box.y+box.height*.23,{steps:10});await page.mouse.up();await page.locator('#confirmRedact').check();}
      if(id==='protect'){await page.locator('#fileAnalysis').filter({hasText:'pages'}).waitFor();for(const [selector,value] of [['userPassword','readerpass'],['userConfirm','readerpass'],['ownerPassword','ownerpass'],['ownerConfirm','ownerpass']])await page.locator('#'+selector).fill(value);}
      if(id==='compress')await page.locator('#fileAnalysis').filter({hasText:'pages'}).waitFor();
      if(id==='watermark'||id==='page-numbers')await page.locator('#status').filter({hasText:'preview updated'}).waitFor({timeout:60000});
      if(id==='extract'||id==='chat')await page.locator('.stage-paper canvas').waitFor();
      if(id==='summary')await page.locator('.stage-paper canvas').waitFor({state:'attached'});
      if(['ai-pdf','refine','chat','summary'].includes(id)){await page.locator('#consent').check();if(id==='chat')await page.locator('#question').fill('What is this?');}
      await page.locator('#run').click();
      if(['ai-pdf','refine','chat','summary'].includes(id)){await page.locator('#status').filter({hasText:'Response ready'}).waitFor();await page.locator('#exportAnswer').click();}
      await page.waitForFunction(()=>document.querySelector('#downloadResult')||document.querySelector('#status.status-error'),{},{timeout:120000});
      if(!await page.locator('#downloadResult').count())throw Error(`${id} failed: ${await page.locator('#status').innerText()}; page errors: ${errors.join(';')}`);
      const pending=page.waitForEvent('download');await page.locator('#downloadResult').click();const item=await pending;const data=readFileSync(await item.path());assert.ok(data.length>0,id);
      if(['images','txt','markdown','html','merge','split','organize','rotate','editor','sign','form','watermark','page-numbers','redact','compress','ai-pdf'].includes(id)){
        const output=await PDFDocument.load(data);assert.ok(output.getPageCount()>0,id);if(id==='merge')assert.equal(output.getPageCount(),4);if(id==='split')assert.equal(output.getPageCount(),1);if(id==='rotate'||id==='organize')assert.equal(output.getPage(0).getRotation().angle,90);
        if(id==='editor')assert.match(await textOf(data),/Added note/);if(id==='sign')assert.match(await textOf(data),/APPROVED/);if(id==='watermark')assert.match(await textOf(data),/CONFIDENTIAL/);if(id==='page-numbers')assert.match(await textOf(data),/\b1\b/);if(id==='redact')assert.equal((await textOf(data)).trim(),'');if(id==='compress')assert.ok(data.length<=pdf.length);
        if(id==='form'){const f=output.getForm();assert.equal(f.getTextField('Full Name').getText(),'Jane Example');assert.ok(f.getCheckBox('Agreed').isChecked());assert.deepEqual(f.getDropdown('Category').getSelected(),['Business']);assert.equal(f.getRadioGroup('Choice').getSelected(),'Two');}
        if(['txt','html','markdown'].includes(id))assert.match(await textOf(data),id==='txt'?/Simple test content/:/Content/);
      }
      if(id==='protect'){encrypted=data;await assert.rejects(PDFDocument.load(data),/encrypted|password/i);}if(id==='pdf-image'){const zip=await JSZip.loadAsync(data);assert.deepEqual(Object.keys(zip.files),['page-1.png','page-2.png']);}if(id==='extract')assert.match(data.toString(),/TEST SECRET/);if(['refine','chat','summary'].includes(id))assert.match(data.toString(),/Generated response/);
    }
    await page.goto(`${host.base}/tools/viewer/`);await page.locator('#upload').setInputFiles(file(encrypted));await page.locator('#status.status-error').filter({hasText:/password/i}).waitFor();await page.locator('#studioAlertModal .modal-ok').click();await page.locator('.source-options summary').click();await page.locator('#sourcePassword').fill('readerpass');await page.locator('#upload').setInputFiles(file(encrypted));await page.locator('.stage-paper canvas').waitFor();
    await page.goto(`${host.base}/tools/rotate/`);await page.locator('#run').click();await page.locator('#studioAlertModal').waitFor();await page.locator('#studioAlertModal .modal-ok').click();
    await page.locator('#upload').setInputFiles(file(Buffer.from('not a PDF')));await page.locator('#status.status-error').waitFor();await page.locator('#studioAlertModal .modal-ok').click();
    await page.goto(`${host.base}/tools/images/`);await page.locator('#upload').setInputFiles(file(image,'sample.png','image/png'));await page.locator('.image-viewport').click();await page.locator('#imageEditorModal').waitFor();await page.locator('#imageEditorModal [data-ed="rotate"]').click();await page.locator('#imageEditorModal .modal-save').click();await page.locator('#status').filter({hasText:/Saved edits/i}).waitFor();
    await page.goto(`${host.base}/tools/watermark/`);await page.locator('#upload').setInputFiles(file(pdf));await page.locator('#status').filter({hasText:'preview updated'}).waitFor({timeout:60000});await page.locator('#run').click();await page.locator('#downloadResult').waitFor();const wmDl=page.waitForEvent('download');await page.locator('#downloadResult').click();const wmData=readFileSync(await (await wmDl).path());assert.match(await textOf(wmData),/CONFIDENTIAL/);
    await page.locator('#watermarkMode').selectOption('remove');await page.locator('#upload').setInputFiles(file(wmData,'wm.pdf'));await page.locator('#status').filter({hasText:'removal preview updated'}).waitFor({timeout:60000});await page.locator('#run').click();await page.locator('#downloadResult').waitFor();const cleanDl=page.waitForEvent('download');await page.locator('#downloadResult').click();const cleanData=readFileSync(await (await cleanDl).path());assert.doesNotMatch(await textOf(cleanData),/CONFIDENTIAL/);
    await page.goto(`${host.base}/tools/page-numbers/`);await page.locator('#upload').setInputFiles(file(pdf));await page.locator('#status').filter({hasText:'preview updated'}).waitFor({timeout:60000});await page.locator('#run').click();await page.locator('#downloadResult').waitFor();const pnDl=page.waitForEvent('download');await page.locator('#downloadResult').click();const pnData=readFileSync(await (await pnDl).path());await page.locator('#pnMode').selectOption('remove');await page.locator('#upload').setInputFiles(file(pnData,'pn.pdf'));await page.locator('#status').filter({hasText:'removal preview updated'}).waitFor({timeout:60000});await page.locator('#run').click();await page.locator('#downloadResult').waitFor();const pnCleanDl=page.waitForEvent('download');await page.locator('#downloadResult').click();const pnCleanData=readFileSync(await (await pnCleanDl).path());assert.ok(pnCleanData.length>0);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();host.close();}
});

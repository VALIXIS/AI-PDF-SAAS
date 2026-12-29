import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { tools } from '../catalog.js';
import { server,fixtures,file } from './helpers.mjs';
test('production routes, responsive layouts, themes and navigation', {timeout:240000},async()=>{
  const host=await server(4175,false,true);const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));const {pdf}=await fixtures();mkdirSync('qa',{recursive:true});
  try{
    for(const [id] of tools){const response=await page.goto(`${host.base}/tools/${id}/`);assert.equal(response.status(),200,id);await page.locator('.work-surface').waitFor();assert.ok((await page.title()).includes('AI PDF Toolkit'));}
    await page.goto(`${host.base}/app.html?tool=merge`);await page.waitForURL('**/tools/merge/');await page.locator('.back-link').click();await page.locator('[data-tool="editor"]').click();await page.goBack();await page.locator('.tool-grid').first().waitFor();await page.goForward();await page.locator('.editor-workbench').waitFor();
    for(const viewport of [{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
      await page.setViewportSize(viewport);await page.goto(`${host.base}/tools/organize/`);await page.locator('#upload').setInputFiles(file(pdf));await page.locator('.page-card canvas').nth(1).waitFor();
      for(const theme of ['light','dark']){await page.evaluate(t=>{localStorage.setItem('aipdf-theme',t);document.documentElement.dataset.theme=t;},theme);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`${viewport.width} ${theme} overflow`);await page.screenshot({path:`qa/organize-${viewport.width}x${viewport.height}-${theme}.png`,fullPage:true});}
    }
    await page.setViewportSize({width:390,height:844});for(const [id] of tools){await page.goto(`${host.base}/tools/${id}/`);await page.locator('.work-surface').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`${id} mobile overflow`);}
    await page.goto(`${host.base}/app.html`);await page.emulateMedia({reducedMotion:'reduce'});await page.keyboard.press('Tab');assert.ok(await page.locator(':focus').count());assert.equal(await page.locator('.tool-tile').first().evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    await page.goto(`${host.base}/tools/chat/`);await page.locator('.ai-disclosure').waitFor();assert.equal(await page.locator('#run').isDisabled(),false);assert.deepEqual(errors,[]);
  }finally{await browser.close();host.close();}
});

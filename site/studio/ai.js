import { uploader,bindUpload,sourcePassword } from './workspace.js';
import { DocumentSession,sessionFor,Stage } from './document.js';
import { button,field,select,check,esc,paperControls,getPaper } from './ui.js';
import { job } from './jobs.js';
import { describeToolCall,executeToolCall } from './ai-actions.js';
const aiUrl=import.meta.env.VITE_AI_URL||'https://nqmyccksjakwycyedgaj.supabase.co/functions/v1/ai-pdf-proxy';
const aiKey=import.meta.env.VITE_AI_KEY||'';
const MAX_AI_CHARS=29500;
const MAX_CHAT_CHARS=78000;
const AI_TIMEOUT_MS=55000;

function formatAiHtml(raw){
  const safe=esc(String(raw||'').replace(/\r\n/g,'\n').trim());
  const lines=safe.split('\n');
  const out=[];let inList=false;
  const closeList=()=>{if(inList){out.push('</ul>');inList=false;}};
  const inline=s=>s.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>');
  for(const line of lines){
    const t=line.trim();
    if(!t){closeList();continue;}
    const heading=t.match(/^#{1,4}\s+(.+)$/);
    if(heading){closeList();out.push(`<h3>${inline(heading[1])}</h3>`);continue;}
    const bullet=t.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if(bullet){if(!inList){out.push('<ul>');inList=true;}out.push(`<li>${inline(bullet[1])}</li>`);continue;}
    closeList();out.push(`<p>${inline(t)}</p>`);
  }
  closeList();
  return out.join('');
}

function smartTruncate(text,limit=MAX_AI_CHARS){
  if(text.length<=limit)return {text,truncated:false};
  const slice=text.slice(0,limit);
  const cut=Math.max(slice.lastIndexOf('\n'),slice.lastIndexOf(' '));
  return {text:(cut>limit*0.8?slice.slice(0,cut):slice).trim(),truncated:true};
}

function wordSet(text){
  return new Set(String(text||'').toLowerCase().replace(/[^\p{L}\p{N}\s'-]+/gu,' ').split(/\s+/).filter(Boolean));
}

async function callAi(payload,signal,progress){
  const headers={'Content-Type':'application/json'};
  if(aiUrl.includes('.supabase.co')&&aiKey)headers.apikey=aiKey;
  const body=JSON.stringify(payload);
  for(let attempt=0;attempt<2;attempt++){
    const timeout=new AbortController();
    const stop=()=>timeout.abort();
    signal.addEventListener('abort',stop,{once:true});
    const timer=setTimeout(()=>timeout.abort(),AI_TIMEOUT_MS);
    try{
      if(attempt>0)progress(null,'Retrying AI request…');
      const r=await fetch(aiUrl,{method:'POST',headers,body,signal:timeout.signal});
      if(!r.ok){
        if(r.status===429)throw Error('Daily AI allowance reached. Please try again tomorrow.');
        if(attempt===0&&r.status>=500){await new Promise(res=>setTimeout(res,900));continue;}
        let detail='';
        try{const err=await r.json();if(err?.error)detail=String(err.error);}catch{}
        if(detail.includes('hf-inference')||detail.includes('Model not supported'))throw Error('AI provider was momentarily busy. Please click retry in a moment.');
        throw Error(r.status===400?(detail||'Invalid request. Check your text and question.'):'AI is temporarily unavailable. Your input is preserved; please retry.');
      }
      const data=await r.json();
      const text=typeof data.text==='string'?data.text.trim():'';
      const toolCall=data?.toolCall?.name?{name:String(data.toolCall.name),args:data.toolCall.args&&typeof data.toolCall.args==='object'?data.toolCall.args:{}}:null;
      if(!text&&!toolCall){
        if(attempt===0){await new Promise(res=>setTimeout(res,600));continue;}
        throw Error('AI returned an empty response. Please retry.');
      }
      return {text,toolCall};
    }catch(e){
      if(timeout.signal.aborted&&!signal.aborted){
        if(attempt===0){continue;}
        throw Error('AI timed out. Your input is preserved. Please retry.');
      }
      throw e;
    }finally{
      clearTimeout(timer);
      signal.removeEventListener('abort',stop);
    }
  }
}

export async function mount(ws){
  const id=ws.id,documentTool=['chat','summary'].includes(id),isChat=id==='chat',session=documentTool?sessionFor(ws):null;let stage,answer='',conversation=[],attachedDocs=[],activeDocIdx=0;
  const consent=`<div class="ai-disclosure"><h3>Before you use AI</h3><p>Only your entered or extracted text is sent to the AI provider. PDF files remain on this device. Avoid private or confidential information.</p><a href="/privacy.html" target="_blank" rel="noopener">Read the data policy</a>${check('consent','I agree to send this text to AI')}</div>${!aiUrl?'<div class="service-notice" role="status"><b>AI is not connected yet</b><p>The document tools work locally. AI requests become available when the service is connected.</p></div>':''}`;
  let main,aside,action;
  if(id==='chat'){
    main='<div class="conversation-layout"><section class="document-pane"><div class="surface-heading"><h2>Your document</h2></div><div id="documentStage"></div></section><section class="chat-pane ai-chat-shell"><div class="surface-heading"><h2>Ask your document</h2><button id="clearChat" class="quiet">Clear conversation</button></div><div id="conversation" class="conversation" aria-live="polite"><div class="chat-welcome"><span>✦</span><h3>A second pair of eyes.</h3><p>Upload one or more PDFs to chat, compare, merge, watermark, rotate, or compress.</p></div></div><div class="prompt-chips"><button type="button" data-prompt="What are the key facts?">Key facts</button><button type="button" data-prompt="Compare these PDFs and highlight key differences.">Compare PDFs</button><button type="button" data-prompt="Merge these PDFs into one file.">Merge PDFs</button><button type="button" data-prompt="Compress this PDF.">Compress</button></div><div class="ai-composer"><label class="ai-composer-label" for="question"><span>✦</span> Enter your question or PDF command</label><textarea id="question" rows="2" placeholder="Ask a question, compare PDFs, or say “merge / rotate / watermark / compress”…"></textarea><div class="ai-composer-foot"><span class="ai-composer-hint" id="composerHint">Ctrl+Enter to send</span><button type="button" data-trigger-run data-process class="composer-send">Ask AI ↗</button></div></div></section></div>';
    aside='<h2>Choose PDFs</h2>'+sourcePassword()+uploader(ws,{multiple:true,label:'Add PDF file(s)',help:'Attach 1 or more PDFs (up to 50 MB each)'})+'<div id="attachedDocs" class="attached-docs"></div>'+consent;action='Ask question';
  }else if(id==='summary'){
    main='<div class="briefing-layout ai-chat-shell"><div class="surface-heading"><h2>Your document briefing</h2><span class="subtle-tag">SUMMARY</span></div><div id="brief" class="brief-sheet"><h3>The essentials, in one place.</h3><p>Choose a focus and generate a brief. Review important details against the original.</p></div><div class="ai-composer"><label class="ai-composer-label" for="question"><span>✦</span> Additional focus (optional)</label><textarea id="question" rows="2" placeholder="e.g. Highlight payment terms, risks, or deadlines…"></textarea><div class="ai-composer-foot"><span class="ai-composer-hint" id="composerHint">Uses the selected brief type</span><button type="button" data-trigger-run data-process class="composer-send">Generate brief ↗</button></div></div><details class="original-preview"><summary>View original PDF</summary><div id="documentStage"></div></details></div>';
    aside='<h2>Document & focus</h2>'+sourcePassword()+uploader(ws)+select('summaryFocus','Brief type',[['overview','Overview and key points'],['actions','Action items and responsibilities'],['dates','Dates and deadlines']])+consent;action='Generate brief';
  }else if(id==='refine'){
    main='<div class="comparison-layout"><section class="ai-chat-shell"><div class="surface-heading"><h2>Your original</h2><span class="subtle-tag">SOURCE</span></div><div class="ai-composer ai-composer-tall"><label class="ai-composer-label" for="source"><span>✦</span> Paste or write text to refine</label><textarea id="source" class="draft-editor" aria-label="Original text" placeholder="Paste your draft here…"></textarea><div class="ai-composer-foot"><span class="ai-composer-hint" id="composerHint">Refines using selected tone</span><button type="button" data-trigger-run data-process class="composer-send">Refine ↗</button></div></div></section><section><div class="surface-heading"><h2>Refined draft</h2><button id="acceptDraft" class="quiet">Use as original</button></div><textarea id="aiDraft" class="draft-editor" aria-label="Refined draft" placeholder="Your revised draft will appear here…"></textarea><div id="changePreview" class="change-preview"></div></section></div>';
    aside='<h2>Writing direction</h2>'+select('tone','Tone',['Professional','Clear and simple','Concise','Friendly'])+button('resetDraft','Reset revision','quiet')+consent;action='Refine draft';
  }else{
    main='<div class="ai-writing-layout"><section class="prompt-composer ai-chat-shell"><div class="surface-heading"><h2>What are we writing?</h2><span class="subtle-tag">AI COMPOSER</span></div><div class="prompt-chips"><button type="button" data-source="Create a clear project brief with goals, milestones and next steps.">Project brief</button><button type="button" data-source="Turn these notes into an organized study guide:">Study guide</button><button type="button" data-source="Write a concise executive memo covering context, key points and recommendations.">Executive memo</button></div><div class="ai-composer"><label class="ai-composer-label" for="source"><span>✦</span> Describe your document or paste notes</label><textarea id="source" rows="4" placeholder="Create a project brief from these notes…"></textarea><div class="ai-composer-foot"><span class="ai-composer-hint" id="composerHint">Ctrl+Enter to generate</span><button type="button" data-trigger-run data-process class="composer-send">Generate ↗</button></div></div></section><section class="generated-draft"><div class="surface-heading"><h2>Your editable draft</h2><span class="subtle-tag">REVIEW BEFORE EXPORT</span></div><textarea id="aiDraft" class="draft-editor" aria-label="Generated draft" placeholder="Your generated draft will appear here. You can edit it before export."></textarea><div id="draftPreview"></div></section></div>';
    aside='<h2>Document setup</h2>'+field('title','Document title','AI document')+paperControls()+consent;action='Generate draft';
  }
  ws.layout(`ai-workbench ${id}-workbench`,main,aside,`<p>${documentTool?'Only extracted text is shared after your consent.':'You decide when your text is shared.'}</p><button id="run" data-process class="primary" ${!aiUrl?'disabled':''}>${action} ✦</button><button id="copyAnswer" class="secondary">Copy result</button><button id="exportAnswer" class="secondary">${id==='ai-pdf'?'Export draft as PDF':'Export text'}</button>${documentTool?'<button id="exportPdf" class="secondary">Export as PDF</button>':''}`);

  const activeSession=()=>isChat?(attachedDocs[activeDocIdx]?.session||null):session;
  const showDocStage=async(sess)=>{
    if(!sess)return;
    stage?.dispose();
    stage=new Stage(ws.el('documentStage'),sess);
    ws.cleanups.push(()=>stage.dispose());
    await stage.show(1);
  };
  const updatePromptChips=()=>{
    if(!isChat)return;
    const bar=ws.root.querySelector('.prompt-chips');
    if(!bar)return;
    const chips=attachedDocs.length>=2
      ?[['Compare these PDFs and highlight key differences.','Compare PDFs'],['Merge these PDFs into one file.','Merge PDFs'],['What are the key facts across all attached PDFs?','Key facts']]
      :[['What are the key facts?','Key facts'],['Add a CONFIDENTIAL watermark on all pages.','Watermark'],['Compress this PDF.','Compress'],['Rotate page 1 by 90 degrees.','Rotate']];
    bar.innerHTML=chips.map(([p,l])=>`<button type="button" data-prompt="${esc(p)}">${esc(l)}</button>`).join('');
    bar.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{ws.el('question').value=b.dataset.prompt;ws.el('question').focus();});
  };
  const renderAttachedDocs=()=>{
    const box=ws.el('attachedDocs');
    if(!box)return;
    updatePromptChips();
    if(!attachedDocs.length){box.innerHTML='';return;}
    box.innerHTML=attachedDocs.map((d,i)=>`<div class="attached-doc${i===activeDocIdx?' active':''}"><button type="button" data-select-doc="${i}" class="doc-name" title="${esc(d.name)}">${esc(d.name)} <small>(${d.session.count}p)</small></button><button type="button" data-remove-doc="${i}" aria-label="Remove ${esc(d.name)}" class="doc-rm">×</button></div>`).join('');
    box.querySelectorAll('[data-select-doc]').forEach(b=>b.onclick=async()=>{activeDocIdx=Number(b.dataset.selectDoc);renderAttachedDocs();await showDocStage(attachedDocs[activeDocIdx]?.session);});
    box.querySelectorAll('[data-remove-doc]').forEach(b=>b.onclick=async()=>{
      const idx=Number(b.dataset.removeDoc);
      const removed=attachedDocs.splice(idx,1)[0];
      removed?.session.dispose();
      activeDocIdx=Math.max(0,Math.min(activeDocIdx,attachedDocs.length-1));
      renderAttachedDocs();
      if(attachedDocs.length)await showDocStage(attachedDocs[activeDocIdx].session);
      else{stage?.dispose();ws.el('documentStage').innerHTML='';ws.el('uploadZone').classList.remove('compact');}
    });
  };
  if(isChat){
    bindUpload(ws,async files=>{
      const added=await ws.task(`Opening ${files.length} document${files.length===1?'':'s'}…`,async signal=>{
        const list=[];
        for(const f of files){
          signal.throwIfAborted();
          const s=new DocumentSession();
          ws.cleanups.push(()=>s.dispose());
          await s.open(f,ws.value('sourcePassword'),signal);
          list.push({name:f.name,session:s});
        }
        return list;
      });
      if(!added?.length)return;
      attachedDocs.push(...added);
      activeDocIdx=attachedDocs.length-1;
      ws.el('uploadZone').classList.add('compact');
      renderAttachedDocs();
      await showDocStage(attachedDocs[activeDocIdx].session);
      if(attachedDocs.length>1)ws.status(`${attachedDocs.length} PDFs attached. Ask to compare, merge, or edit them!`);
      else ws.status(`PDF ready (${attachedDocs[0].session.count} page${attachedDocs[0].session.count===1?'':'s'}). Check consent and ask AI.`);
      if(!aiUrl)ws.el('run').disabled=true;
    });
  }else if(documentTool){
    bindUpload(ws,async files=>{
      const ok=await ws.task('Opening document…',async signal=>{await session.open(files[0],ws.value('sourcePassword'),signal);return true;});
      if(!ok)return;
      conversation=[];answer='';
      ws.el('uploadZone').classList.add('compact');
      await showDocStage(session);
      let firstText='';
      try{firstText=await session.text(1);}catch{}
      if(!firstText.trim()&&session.count===1){
        ws.status('This PDF looks scanned (no selectable text). Extract text with OCR first.',true);
      }else{
        ws.status(`PDF ready (${session.count} page${session.count===1?'':'s'}). Check consent and run AI.`);
      }
      if(!aiUrl)ws.el('run').disabled=true;
    });
  }

  ws.root.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{ws.el('question').value=b.dataset.prompt;ws.el('question').focus();});
  ws.root.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>{ws.el('source').value=b.dataset.source;ws.el('source').focus();});
  ws.root.querySelectorAll('[data-trigger-run]').forEach(b=>b.onclick=()=>ws.el('run').click());
  const inputTarget=documentTool?'question':'source';
  ws.on(inputTarget,'keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();ws.el('run').click();}});
  ws.on('clearChat','click',()=>{conversation=[];answer='';ws.el('conversation').innerHTML='<div class="chat-welcome"><span>✦</span><h3>Conversation cleared.</h3><p>Ask a new question about your document.</p></div>';});
  ws.on('resetDraft','click',()=>{ws.el('aiDraft').value='';answer='';ws.el('changePreview').replaceChildren();ws.status('Revision cleared.');});
  ws.on('acceptDraft','click',()=>{if(!ws.value('aiDraft').trim())throw Error('Generate a revision first.');ws.el('source').value=ws.value('aiDraft');ws.el('changePreview').replaceChildren();ws.status('Revision copied to the original editor.');});
  const resultText=()=>{
    if(ws.el('aiDraft'))return ws.value('aiDraft');
    if(id==='chat'&&conversation.length)return conversation.map(m=>`You: ${m.q}\nAI: ${m.a||(m.toolCall?`[${describeToolCall(m.toolCall)?.title||m.toolCall.name}]`:'')}`).join('\n\n');
    return answer;
  };
  ws.on('copyAnswer','click',async()=>{const text=resultText();if(!text.trim())throw Error('Generate a result first.');await navigator.clipboard.writeText(text);ws.status('Result copied.');});
  ws.on('exportAnswer','click',async()=>{const text=resultText();if(!text.trim())throw Error('Generate or enter a draft first.');if(id==='ai-pdf'){const bytes=await ws.task('Creating your PDF…',(signal,progress)=>job('write',{...getPaper(ws),title:ws.value('title'),text},signal,progress));if(bytes)ws.result(bytes,'ai-document.pdf');}else ws.result(text,`${id}.txt`,'text/plain');});
  if(documentTool){
    ws.on('exportPdf','click',async()=>{
      const text=resultText();
      if(!text.trim())throw Error('Generate a result first.');
      const title=id==='summary'?'AI Document Summary':'AI PDF Chat Transcript';
      const bytes=await ws.task('Creating your PDF…',(signal,progress)=>job('write',{paper:'a4',orientation:'portrait',margin:40,title,text},signal,progress));
      if(bytes)ws.result(bytes,`${id}-export.pdf`,'application/pdf','Formatted locally on your device.');
    });
  }

  ws.on('consent','change',()=>{if(ws.el('consent').checked)ws.root.querySelector('.ai-disclosure')?.classList.remove('attention');});

  ws.on('run','click',async()=>{
    if(!aiUrl)throw Error('AI service is not connected yet.');
    if(!ws.el('consent').checked){
      const box=ws.root.querySelector('.ai-disclosure');
      box?.classList.add('attention');
      box?.scrollIntoView({behavior:'smooth',block:'center'});
      ws.el('consent').focus();
      throw Error('Check "I agree to send this text to AI" before running.');
    }
    const currentQuestion=id==='chat'?ws.value('question').trim():'';
    const currentSource=documentTool?'':ws.value('source');
    let wasTruncated=false;
    const inlineBtn=ws.root.querySelector('.composer-send');
    const hintEl=ws.el('composerHint');
    const origBtn=inlineBtn?.textContent||'';
    const origHint=hintEl?.textContent||'';
    const prevBrief=id==='summary'?ws.el('brief').innerHTML:'';
    const setBusyUi=busy=>{
      if(inlineBtn)inlineBtn.textContent=busy?'Thinking…':origBtn;
      if(hintEl)hintEl.textContent=busy?'Waiting for AI…':origHint;
    };
    const renderActionCard=(tc,idx)=>{
      const desc=describeToolCall(tc);
      if(!desc)return '';
      const params=desc.details.map(([k,v])=>`<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
      if(desc.kind==='link'){
        return `<div class="ai-action-card" data-action-idx="${idx}"><div class="ai-action-head"><span>✦</span><strong>${esc(desc.title)}</strong></div><div class="ai-action-params">${params}</div><div class="ai-action-buttons"><a class="composer-send" href="/tools/${encodeURIComponent(desc.toolId)}/">${esc(desc.label)}</a></div></div>`;
      }
      const protectInputs=desc.kind==='protect'?'<div class="ai-protect-inputs"><input type="password" data-user-pw placeholder="Open password (stays on device)" autocomplete="new-password"><input type="password" data-owner-pw placeholder="Owner password (different)" autocomplete="new-password"></div>':'';
      return `<div class="ai-action-card${desc.destructive?' destructive':''}" data-action-idx="${idx}"><div class="ai-action-head"><span>✦</span><strong>${esc(desc.title)}</strong>${desc.destructive?'<em class="ai-action-warn">Modifies pages</em>':''}</div><div class="ai-action-params">${params}</div>${protectInputs}<div class="ai-action-buttons"><button type="button" class="composer-send" data-exec-action="${idx}">Run on this PDF ↗</button><button type="button" class="quiet" data-dismiss-action="${idx}">Dismiss</button></div></div>`;
    };
    const renderConversation=(pendingQ='')=>{
      const conv=ws.el('conversation');
      if(!conv)return;
      const html=conversation.map((m,idx)=>{
        const actionHtml=m.toolCall&&!m.dismissed?(m.actionDone?`<div class="ai-action-done"><span>✓ ${esc(m.actionDone)}</span>${m.outputPdf?`<button type="button" class="chain-btn" data-chain-action="${idx}">Use result in chat ↺</button>`:''}</div>`:renderActionCard(m.toolCall,idx)):'';
        const bodyHtml=m.a?`<div class="ai-formatted">${formatAiHtml(m.a)}</div>`:'';
        return `<article class="message user"><small>You</small><p>${esc(m.q)}</p></article><article class="message assistant"><small>AI assistant</small>${bodyHtml}${actionHtml}</article>`;
      }).join('')+(pendingQ?`<article class="message user"><small>You</small><p>${esc(pendingQ)}</p></article><article class="message assistant thinking"><small>AI assistant</small><div class="ai-typing" aria-label="Thinking"><span></span><span></span><span></span><em>Thinking…</em></div></article>`:'');
      conv.innerHTML=html||'<div class="chat-welcome"><span>✦</span><h3>Document ready.</h3><p>Ask your first question below.</p></div>';
      conv.querySelectorAll('[data-dismiss-action]').forEach(btn=>btn.onclick=()=>{
        const i=Number(btn.dataset.dismissAction);
        if(conversation[i])conversation[i].dismissed=true;
        renderConversation();
      });
      conv.querySelectorAll('[data-chain-action]').forEach(btn=>btn.onclick=async()=>{
        const i=Number(btn.dataset.chainAction);
        const item=conversation[i];
        if(!item?.outputPdf)return;
        const f=new File([item.outputPdf.bytes],item.outputPdf.filename,{type:'application/pdf'});
        const s=new DocumentSession();
        ws.cleanups.push(()=>s.dispose());
        await s.open(f,'');
        attachedDocs.push({name:f.name,session:s});
        activeDocIdx=attachedDocs.length-1;
        ws.el('uploadZone').classList.add('compact');
        renderAttachedDocs();
        await showDocStage(s);
        ws.status(`Loaded "${f.name}" into chat. Ready for your next step!`);
      });
      conv.querySelectorAll('[data-exec-action]').forEach(btn=>btn.onclick=async()=>{
        const i=Number(btn.dataset.execAction);
        const item=conversation[i];
        if(!item?.toolCall)return;
        const card=btn.closest('.ai-action-card');
        const extra=item.toolCall.name==='protect_pdf'?{user:card?.querySelector('[data-user-pw]')?.value||'',owner:card?.querySelector('[data-owner-pw]')?.value||''}:{docs:attachedDocs};
        btn.disabled=true;btn.textContent='Running locally…';
        try{
          const out=await ws.task(`Running ${describeToolCall(item.toolCall)?.title||'PDF action'} locally…`,(signal,progress)=>executeToolCall(item.toolCall,activeSession(),signal,progress,extra));
          if(!out){btn.disabled=false;btn.textContent='Run on this PDF ↗';return;}
          item.actionDone=out.note||'Completed locally. Download below.';
          if(out.type==='application/pdf'&&item.toolCall.name!=='protect_pdf')item.outputPdf={bytes:out.bytes,filename:out.filename};
          ws.result(out.bytes,out.filename,out.type,out.note);
          renderConversation();
          ws.el('result')?.scrollIntoView({behavior:'smooth',block:'nearest'});
        }catch(err){
          btn.disabled=false;btn.textContent='Run on this PDF ↗';
          ws.status(err.message||'Unable to execute PDF action.',true);
        }
      });
      conv.scrollTop=conv.scrollHeight;
    };
    if(id==='chat'&&currentQuestion&&activeSession()?.pdf){
      renderConversation(currentQuestion);
      ws.el('question').value='';
    }else if(id==='summary'&&session?.pdf){
      ws.el('brief').innerHTML='<div class="ai-skeleton"><div class="sk-line short"></div><div class="sk-line"></div><div class="sk-line"></div><div class="sk-line mid"></div><p class="sk-label">Generating your document briefing…</p></div>';
    }
    setBusyUi(true);

    let response;
    try{
      response=await ws.task('Preparing text for AI…',async(signal,progress)=>{
        let text,totalPages=1,docCount=1;
        if(isChat){
          if(!attachedDocs.length)throw Error('Choose at least one PDF first.');
          docCount=attachedDocs.length;
          totalPages=attachedDocs.reduce((sum,d)=>sum+d.session.count,0);
          const blocks=[];
          const perDocCap=Math.max(8000,Math.floor(MAX_CHAT_CHARS/docCount));
          for(let idx=0;idx<docCount;idx++){
            const d=attachedDocs[idx];
            const pieces=[];
            for(let n=1;n<=d.session.count;n++){
              signal.throwIfAborted();
              pieces.push(await d.session.text(n));
              if(pieces.join('\n').length>perDocCap+500)break;
            }
            const t=smartTruncate(pieces.join('\n'),perDocCap);
            if(t.truncated)wasTruncated=true;
            blocks.push(docCount>1?`=== DOCUMENT ${idx+1}: ${d.name} (${d.session.count} pages) ===\n${t.text}`:t.text);
          }
          const combined=smartTruncate(blocks.join('\n\n'),MAX_CHAT_CHARS);
          text=combined.text;
          if(combined.truncated)wasTruncated=true;
        }else if(documentTool){
          if(!session.pdf)throw Error('Choose a PDF first.');
          const pieces=[];
          for(let n=1;n<=session.count;n++){
            signal.throwIfAborted();
            pieces.push(await session.text(n));
            if(pieces.join('\n').length>MAX_AI_CHARS+1000)break;
          }
          const trimmed=smartTruncate(pieces.join('\n'),MAX_AI_CHARS);
          text=trimmed.text;wasTruncated=trimmed.truncated;
        }else{
          const trimmed=smartTruncate(currentSource,MAX_AI_CHARS);
          text=trimmed.text;wasTruncated=trimmed.truncated;
        }
        if(!text.trim())throw Error(documentTool?'No selectable text found in this PDF. Run “PDF to Text” with OCR first.':'Enter text or a prompt first.');
        if(id==='chat'){
          if(!currentQuestion)throw Error('Enter a question.');
          if(currentQuestion.length>1000)throw Error('Keep the question below 1,000 characters.');
          const history=conversation.slice(-2).map(m=>`User: ${m.q}\nAssistant: ${m.a||m.toolCall?.name||''}`).join('\n');
          progress(null,'Waiting for AI…');
          return callAi({action:'agentChat',text,question:currentQuestion,pageCount:totalPages,docCount,history},signal,progress);
        }
        let question;
        if(id==='refine')question=`Rewrite this text in a ${ws.value('tone')} style, preserving meaning. Return only the revised text.`;
        else if(id==='summary'){
          const extra=ws.value('question').trim();
          question=`Create a concise ${ws.value('summaryFocus')} brief with clear sections Overview, Key points, Dates and Actions. State when information is absent.${extra?' Extra focus: '+extra:''}`;
        }else question='Create a well-structured document draft from this request. Return the editable draft text.';
        if(!question.trim())throw Error('Enter a question.');
        if(question.length>1000)throw Error('Keep the question below 1,000 characters.');
        progress(null,'Waiting for AI…');
        return callAi({text,question},signal,progress);
      });
    }finally{
      setBusyUi(false);
    }
    if(response===undefined){
      if(id==='chat'&&currentQuestion&&activeSession()?.pdf){renderConversation();ws.el('question').value=currentQuestion;}
      else if(id==='summary'&&session?.pdf&&prevBrief)ws.el('brief').innerHTML=prevBrief;
      return;
    }
    const respText=response.text||'';
    const respTool=response.toolCall||null;
    answer=respText||(respTool?describeToolCall(respTool)?.title||'':'');
    if(id==='chat'){
      conversation.push({q:currentQuestion,a:respText,toolCall:respTool});
      renderConversation();
    }else if(id==='summary'){
      const labels={overview:'Overview brief',actions:'Action items brief',dates:'Dates & deadlines brief'};
      ws.el('brief').innerHTML=`<p class="eyebrow">YOUR BRIEF</p><h2>${esc(labels[ws.value('summaryFocus')]||'Document summary')}</h2><div class="brief-content ai-formatted">${formatAiHtml(respText)}</div><p class="help">AI can make mistakes. Check important details against your PDF.</p>`;
    }else{
      ws.el('aiDraft').value=respText;
      if(id==='refine'){
        const beforeWords=currentSource.trim().split(/\s+/).filter(Boolean);
        const afterWords=respText.trim().split(/\s+/).filter(Boolean);
        const beforeSet=wordSet(currentSource),afterSet=wordSet(respText);
        const removed=[...beforeSet].filter(w=>!afterSet.has(w)).slice(0,40);
        const added=[...afterSet].filter(w=>!beforeSet.has(w)).slice(0,40);
        ws.el('changePreview').innerHTML=`<h3>Changes (${beforeWords.length} → ${afterWords.length} words)</h3>${removed.length?`<p><del>${esc(removed.join(', '))}</del></p>`:''}${added.length?`<p><ins>${esc(added.join(', '))}</ins></p>`:''}<small>Word-level summary; review the full revision above.</small>`;
      }
    }
    ws.status(wasTruncated?'Response ready (long input was trimmed to fit AI limit). Review before exporting.':'Response ready. Review it before copying or exporting.');
  });
}

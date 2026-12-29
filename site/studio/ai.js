import { uploader,bindUpload,sourcePassword } from './workspace.js';
import { sessionFor,Stage } from './document.js';
import { button,field,select,check,esc,paperControls,getPaper } from './ui.js';
import { job } from './jobs.js';
const aiUrl=import.meta.env.VITE_AI_URL||'https://nqmyccksjakwycyedgaj.supabase.co/functions/v1/ai-pdf-proxy';
const aiKey=import.meta.env.VITE_AI_KEY||'';
const MAX_AI_CHARS=29500;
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

async function callAi(text,question,signal,progress){
  const headers={'Content-Type':'application/json'};
  if(aiUrl.includes('.supabase.co')&&aiKey)headers.apikey=aiKey;
  const body=JSON.stringify({text,question});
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
      if(typeof data.text!=='string'||!data.text.trim()){
        if(attempt===0){await new Promise(res=>setTimeout(res,600));continue;}
        throw Error('AI returned an empty response. Please retry.');
      }
      return data.text.trim();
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
  const id=ws.id,documentTool=['chat','summary'].includes(id),session=documentTool?sessionFor(ws):null;let stage,answer='',conversation=[];
  const consent=`<div class="ai-disclosure"><h3>Before you use AI</h3><p>Only your entered or extracted text is sent to the AI provider. PDF files remain on this device. Avoid private or confidential information.</p><a href="/privacy.html" target="_blank" rel="noopener">Read the data policy</a>${check('consent','I agree to send this text to AI')}</div>${!aiUrl?'<div class="service-notice" role="status"><b>AI is not connected yet</b><p>The document tools work locally. AI requests become available when the service is connected.</p></div>':''}`;
  let main,aside,action;
  if(id==='chat'){
    main='<div class="conversation-layout"><section class="document-pane"><div class="surface-heading"><h2>Your document</h2></div><div id="documentStage"></div></section><section class="chat-pane ai-chat-shell"><div class="surface-heading"><h2>Ask your document</h2><button id="clearChat" class="quiet">Clear conversation</button></div><div id="conversation" class="conversation" aria-live="polite"><div class="chat-welcome"><span>✦</span><h3>A second pair of eyes.</h3><p>Upload a PDF and ask about facts, definitions or action items.</p></div></div><div class="prompt-chips"><button type="button" data-prompt="What are the key facts?">Key facts</button><button type="button" data-prompt="What actions are required?">Action items</button><button type="button" data-prompt="Summarize this document in 5 bullet points.">Quick summary</button></div><div class="ai-composer"><label class="ai-composer-label" for="question"><span>✦</span> Enter your question</label><textarea id="question" rows="2" placeholder="Ask anything about your PDF… (Ctrl+Enter to send)"></textarea><div class="ai-composer-foot"><span class="ai-composer-hint" id="composerHint">Ctrl+Enter to send</span><button type="button" data-trigger-run data-process class="composer-send">Ask AI ↗</button></div></div></section></div>';
    aside='<h2>Choose your PDF</h2>'+sourcePassword()+uploader(ws)+consent;action='Ask question';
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
  ws.layout(`ai-workbench ${id}-workbench`,main,aside,`<p>${documentTool?'Only extracted text is shared after your consent.':'You decide when your text is shared.'}</p><button id="run" data-process class="primary" ${!aiUrl?'disabled':''}>${action} ✦</button><button id="copyAnswer" class="secondary">Copy result</button><button id="exportAnswer" class="secondary">${id==='ai-pdf'?'Export draft as PDF':'Export text'}</button>`);

  if(documentTool){
    bindUpload(ws,async files=>{
      const ok=await ws.task('Opening document…',async signal=>{await session.open(files[0],ws.value('sourcePassword'),signal);return true;});
      if(!ok)return;
      conversation=[];answer='';
      if(id==='chat')ws.el('conversation').innerHTML='<div class="chat-welcome"><span>✦</span><h3>Document ready.</h3><p>Ask your first question below.</p></div>';
      ws.el('uploadZone').classList.add('compact');
      stage?.dispose();
      stage=new Stage(ws.el('documentStage'),session);
      ws.cleanups.push(()=>stage.dispose());
      await stage.show(1);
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
  const resultText=()=>ws.el('aiDraft')?ws.value('aiDraft'):answer;
  ws.on('copyAnswer','click',async()=>{const text=resultText();if(!text.trim())throw Error('Generate a result first.');await navigator.clipboard.writeText(text);ws.status('Result copied.');});
  ws.on('exportAnswer','click',async()=>{const text=resultText();if(!text.trim())throw Error('Generate or enter a draft first.');if(id==='ai-pdf'){const bytes=await ws.task('Creating your PDF…',(signal,progress)=>job('write',{...getPaper(ws),title:ws.value('title'),text},signal,progress));if(bytes)ws.result(bytes,'ai-document.pdf');}else ws.result(text,`${id}.txt`,'text/plain');});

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
    const renderConversation=(pendingQ='')=>{
      const conv=ws.el('conversation');
      if(!conv)return;
      const html=conversation.map(m=>`<article class="message user"><small>You</small><p>${esc(m.q)}</p></article><article class="message assistant"><small>AI assistant</small><div class="ai-formatted">${formatAiHtml(m.a)}</div></article>`).join('')+(pendingQ?`<article class="message user"><small>You</small><p>${esc(pendingQ)}</p></article><article class="message assistant thinking"><small>AI assistant</small><div class="ai-typing" aria-label="Thinking"><span></span><span></span><span></span><em>Thinking…</em></div></article>`:'');
      conv.innerHTML=html||'<div class="chat-welcome"><span>✦</span><h3>Document ready.</h3><p>Ask your first question below.</p></div>';
      conv.scrollTop=conv.scrollHeight;
    };
    if(id==='chat'&&currentQuestion&&session?.pdf){
      renderConversation(currentQuestion);
      ws.el('question').value='';
    }else if(id==='summary'&&session?.pdf){
      ws.el('brief').innerHTML='<div class="ai-skeleton"><div class="sk-line short"></div><div class="sk-line"></div><div class="sk-line"></div><div class="sk-line mid"></div><p class="sk-label">Generating your document briefing…</p></div>';
    }
    setBusyUi(true);

    let response;
    try{
      response=await ws.task('Preparing text for AI…',async(signal,progress)=>{
        let text;
        if(documentTool){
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
        let question;
        if(id==='chat'){
          if(!currentQuestion)throw Error('Enter a question.');
          if(currentQuestion.length>700)throw Error('Keep the question below 700 characters.');
          question=`[Context: You are inside AI PDF Toolkit by VALIXIS (free, Web & Android). Never mention competing PDF tools (Adobe, Sejda, Smallpdf, etc.). For editing/signing/forms/redact/merge/split/compress/convert, point users to our built-in local tools.]\n\n${currentQuestion}`;
        }
        else if(id==='refine')question=`Rewrite this text in a ${ws.value('tone')} style, preserving meaning. Return only the revised text.`;
        else if(id==='summary'){
          const extra=ws.value('question').trim();
          question=`Create a concise ${ws.value('summaryFocus')} brief with clear sections Overview, Key points, Dates and Actions. State when information is absent.${extra?' Extra focus: '+extra:''}`;
        }else question='Create a well-structured document draft from this request. Return the editable draft text.';
        if(!question.trim())throw Error('Enter a question.');
        if(question.length>1000)throw Error('Keep the question below 1,000 characters.');
        if(id==='chat'&&conversation.length){
          const history=conversation.slice(-2).map(m=>`Previous question: ${m.q}\nPrevious answer: ${m.a}`).join('\n');
          if(text.length+history.length+30<=30000)text+=`\n\nConversation context:\n${history}`;
        }
        progress(null,'Waiting for AI…');
        return callAi(text,question,signal,progress);
      });
    }finally{
      setBusyUi(false);
    }
    if(response===undefined){
      if(id==='chat'&&currentQuestion&&session?.pdf){renderConversation();ws.el('question').value=currentQuestion;}
      else if(id==='summary'&&session?.pdf&&prevBrief)ws.el('brief').innerHTML=prevBrief;
      return;
    }
    answer=response;
    if(id==='chat'){
      conversation.push({q:currentQuestion,a:response});
      renderConversation();
    }else if(id==='summary'){
      const labels={overview:'Overview brief',actions:'Action items brief',dates:'Dates & deadlines brief'};
      ws.el('brief').innerHTML=`<p class="eyebrow">YOUR BRIEF</p><h2>${esc(labels[ws.value('summaryFocus')]||'Document summary')}</h2><div class="brief-content ai-formatted">${formatAiHtml(response)}</div><p class="help">AI can make mistakes. Check important details against your PDF.</p>`;
    }else{
      ws.el('aiDraft').value=response;
      if(id==='refine'){
        const beforeWords=currentSource.trim().split(/\s+/).filter(Boolean);
        const afterWords=response.trim().split(/\s+/).filter(Boolean);
        const beforeSet=wordSet(currentSource),afterSet=wordSet(response);
        const removed=[...beforeSet].filter(w=>!afterSet.has(w)).slice(0,40);
        const added=[...afterSet].filter(w=>!beforeSet.has(w)).slice(0,40);
        ws.el('changePreview').innerHTML=`<h3>Changes (${beforeWords.length} → ${afterWords.length} words)</h3>${removed.length?`<p><del>${esc(removed.join(', '))}</del></p>`:''}${added.length?`<p><ins>${esc(added.join(', '))}</ins></p>`:''}<small>Word-level summary; review the full revision above.</small>`;
      }
    }
    ws.status(wasTruncated?'Response ready (long input was trimmed to fit AI limit). Review before exporting.':'Response ready. Review it before copying or exporting.');
  });
}

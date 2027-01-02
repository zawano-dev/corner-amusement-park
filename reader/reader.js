'use strict';
const $=id=>document.getElementById(id), app=$('app');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arr=v=>Array.isArray(v)?v:[];
const tags=o=>Array.isArray(o?.tagList)?arr(o.tagList).filter(t=>typeof t==='string'&&t.trim()):String(o?.tags||'').split(/[、,，\n]/).map(x=>x.trim()).filter(Boolean);
const restricted=o=>['限制級','限制向','R18'].includes(o?.rating);
const rating=(w,c)=>restricted(w)||restricted(c)?'<span class="r18">R18</span>':'';
const num=n=>Number(n).toLocaleString('zh-TW');
const date=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('zh-TW',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Taipei'}).format(new Date(v)):'';
const stamp=v=>Date.parse(v)||0;
const safeURL=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
let client,owner,archive=null,mode='published',tagFilter='',list=false,locked=true,loadSeq=0,accepted=false,navCollapsed=false,desktopNavCollapsed=false,scrollCleanup=()=>{},prefs={font:'sans',size:18,line:'1.7',bg:'cool',direction:'horizontal'};
let currentProgress=null;
const readLocal=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('corner-reader:'+owner+':'+key))??fallback}catch{return fallback}};
const saveLocal=(key,v)=>{try{localStorage.setItem('corner-reader:'+owner+':'+key,JSON.stringify(v))}catch{}};
function loadPrefs(){const p=readLocal('prefs',{});prefs={font:p.font==='serif'?'serif':'sans',size:Math.max(14,Math.min(30,Number(p.size)||18)),line:p.spacingVersion===2&&['1.5','1.7','1.9'].includes(p.line)?p.line:({'1.5':'1.5','1.9':'1.7','2.3':'1.9'}[p.line]||'1.7'),spacingVersion:2,bg:['cool','warm','dark'].includes(p.bg)?p.bg:'cool',direction:p.direction==='vertical'?'vertical':'horizontal'};list=readLocal('list',false)===true;desktopNavCollapsed=readLocal('desktopNavCollapsed',false)===true}
const cleanTags=new Set(['B','STRONG','I','EM','U','S','STRIKE','DIV','P','BR','OL','UL','LI','BLOCKQUOTE','HR','H2','H3','SPAN','FONT']);
const dropTags=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','TEMPLATE','VIDEO','AUDIO','LINK','META','NOSCRIPT','FORM','INPUT','BUTTON','TEXTAREA','SELECT']);
function sanitized(html,rich=false){
 const t=document.createElement('template');t.innerHTML=String(html||'');const out=document.createElement('div');
 function walk(from,to){for(const c of from.childNodes){
  if(c.nodeType===3){to.append(document.createTextNode(c.data));continue}
  if(c.nodeType!==1||dropTags.has(c.tagName))continue;
  if(c.hasAttribute('data-note-id')||c.hasAttribute('data-setting-id')||c.hasAttribute('data-setting-ref')){walk(c,to);continue}
  if(c.tagName==='IMG'){if(rich){const u=safeURL(c.getAttribute('src'));if(u){const b=document.createElement('button');b.className='extimage';b.type='button';b.dataset.image=u;b.textContent='載入外部圖片'+(c.getAttribute('alt')?'：'+c.getAttribute('alt'):'');to.append(b)}}continue}
  if(c.tagName==='A'&&rich){const u=safeURL(c.getAttribute('href'));if(u){const n=document.createElement('a');n.href=u;n.target='_blank';n.rel='noopener noreferrer';walk(c,n);to.append(n);continue}}
  if(!cleanTags.has(c.tagName)){walk(c,to);continue}
  const n=document.createElement(c.tagName==='FONT'?'span':c.tagName.toLowerCase());
  for(const k of ['color','backgroundColor','fontWeight','fontStyle','textDecoration','textAlign',...(rich?['fontSize']:[])]){
   const v=c.style[k];if(v&&!/url|var\(|expression/i.test(v))n.style[k]=v;
  }
  if(c.tagName==='FONT'&&c.color)n.style.color=c.color;
  if(c.tagName==='FONT'&&rich&&/^[1-7]$/.test(c.size))n.style.fontSize=({1:'12px',2:'14px',3:'16px',4:'18px',5:'24px',6:'32px',7:'40px'})[c.size];
  walk(c,n);to.append(n)
 }}
 walk(t.content,out);return out
}
function introCard(o){const root=sanitized(o?.introHTML||'',true);for(const n of root.querySelectorAll('a,button'))n.replaceWith(...(n.tagName==='A'?n.childNodes:[]));return typeof o?.introHTML==='string'?root.innerHTML:esc(o?.intro||'').replace(/\r?\n/g,'<br>')}
function rich(o){return typeof o?.introHTML==='string'?sanitized(o.introHTML,true).innerHTML:esc(o?.intro||'').replace(/\r?\n/g,'<br>')}
const counts=new WeakMap();
function wordCount(c){if(counts.has(c))return counts.get(c);const n=[...sanitized(c.html).textContent.replace(/\s/gu,'')].length;counts.set(c,n);return n}
function bodyMarkup(html){
 const root=sanitized(html),out=document.createElement('div');let line=document.createElement('div');line.className='para';let align='';
 function flush(force=false){if(!line.childNodes.length&&!force)return;const text=line.textContent;if(/^(?:[\u3000\u00a0\t]| {2,})/.test(text))line.classList.add('manual');if(/^\s*(?:[*＊\-—－・•·~～#＃=＝\s]{2,}|End)\s*$/i.test(text)&&text.trim())line.classList.add('separator');if(align){line.style.textAlign=align;if(align!=='left'&&align!=='start')line.classList.add('aligned')}if(!line.childNodes.length)line.append(document.createElement('br'));out.append(line);line=document.createElement('div');line.className='para'}
 function append(text,chain){if(!text)return;let node=document.createTextNode(text);for(let i=chain.length-1;i>=0;i--){const n=chain[i].cloneNode(false);n.append(node);node=n}line.append(node)}
 function walk(n,chain=[]){if(n.nodeType===3){n.data.split(/\r\n|\r|\n/).forEach((t,i)=>{if(i)flush(true);append(t,chain)});return}if(n.nodeType!==1)return;if(n.tagName==='BR'){flush(true);return}if(['P','DIV'].includes(n.tagName)){flush();const old=align;align=n.style.textAlign||old;const before=out.childNodes.length;const span=document.createElement('span');span.style.cssText=n.style.cssText;span.style.textAlign='';for(const c of n.childNodes)walk(c,span.style.length?[...chain,span]:chain);if(line.childNodes.length)flush();else if(out.childNodes.length===before)flush(true);align=old;return}
 if(['OL','UL','LI','H2','H3','HR','BLOCKQUOTE'].includes(n.tagName)){flush();out.append(n.cloneNode(true));return}for(const c of n.childNodes)walk(c,[...chain,n])}
 for(const c of root.childNodes)walk(c);flush();return out.innerHTML
}
function chapterList(p){return arr(p.chapters).flatMap(c=>{if(mode==='published'){const pub=c.published;return pub&&typeof pub.html==='string'?[{id:c.id,source:pub,first:c.firstPublished||pub.at,published:true}]:[]}return typeof c.html==='string'?[{id:c.id,source:c,first:c.firstPublished,published:!!c.published}]:[]})}
function parts(w){return arr(w.parts).map(p=>({p,chs:chapterList(p)})).filter(x=>mode!=='published'||x.chs.length>0)}
function works(){return arr(archive?.works).filter(w=>mode!=='published'||w.isPublic===true).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||workTime(b)-workTime(a))}
function workTime(w){return stamp(w.updatedAt)||Math.max(0,...arr(w.parts).flatMap(p=>arr(p.chapters).map(c=>stamp(c.modified||c.saved||c.created))))}
function workCounts(w){let ps=parts(w),cs=ps.flatMap(x=>x.chs);return (ps.some(x=>!x.p.unsectioned)?num(ps.filter(x=>!x.p.unsectioned).length)+' 卷 · ':'')+num(cs.length)+' 章 · '+num(cs.reduce((s,c)=>s+wordCount(c.source),0))+' 字'}
const path=(...ids)=>'#/'+ids.map(encodeURIComponent).join('/');
function route(){try{return location.hash.replace(/^#\/?/,'').split('/').filter(Boolean).map(decodeURIComponent)}catch{return []}}
function chip(t){return '<span class="tag">'+esc(t)+'</span>'}
function workTags(w){return tags(w).map(chip).join('')}
function workTitle(w){return (w.pinned?'<span class="pin" title="置頂">⚑</span>':'')+(w.year?'<span class="year">'+esc(w.year)+'</span>':'')+esc(w.title)+rating(w)}
function workStatus(w){return [w.serialStatus,mode==='author'?(w.isPublic===true?'已設定公開':'未公開'):''].filter(Boolean).map(esc).join(' · ')}
function status(){return '<div class="statusbar row between"><span>私人閱讀 · '+(mode==='published'?'讀者預覽（僅已公開版本）':'作者閱覽（包含草稿）')+'</span><div class="row"><button id="mode">'+(mode==='published'?'查看全部草稿':'返回讀者預覽')+'</button><button id="refresh">重新整理</button></div></div>'}
function crumb(w=null,c=null){return '<nav class="breadcrumb" aria-label="頁面位置"><a href="#/">劇場入口</a>'+(w?' › '+(c?'<a href="'+path(w.id)+'">'+esc(w.title)+'</a>':esc(w.title)):'')+(c?' › '+esc(c.source.title):'')+'</nav>'}
let workTagsExpanded=false;
function fitFilterTags(){
 const box=document.getElementById('workTagFilters'),button=document.getElementById('workTagToggle');if(!box||!button)return;
 const chips=[...box.querySelectorAll('[data-filter]')];
 for(const chip of chips){chip.hidden=false;chip.style.order=''}
 const first=chips[0];if(!first)return;
 const active=chips.find(c=>c.dataset.filter===tagFilter);
 const overflow=()=>chips.some(c=>c.getBoundingClientRect().top>first.getBoundingClientRect().top+2);
 const hasMore=overflow();
 if(!workTagsExpanded&&hasMore){
  if(active&&active!==first&&active.getBoundingClientRect().top>first.getBoundingClientRect().top+2){first.style.order='-2';active.style.order='-1'}
  const top=first.getBoundingClientRect().top;
  const hidden=chips.filter(c=>c.getBoundingClientRect().top>top+2);
  for(const c of hidden)c.hidden=true;
 }
 button.setAttribute('aria-expanded',String(workTagsExpanded));
 button.textContent='所有tag '+(workTagsExpanded?'▴':'▾');
 // Keep the control visible even for a single row, but disable when nothing is hidden.
 button.disabled=!hasMore&&!workTagsExpanded;
}
function bindFilterTags(){
 const button=document.getElementById('workTagToggle');if(!button)return;
 button.onclick=()=>{workTagsExpanded=!workTagsExpanded;fitFilterTags()};
 fitFilterTags();requestAnimationFrame(fitFilterTags);document.fonts?.ready.then(fitFilterTags);
}
window.addEventListener('resize',fitFilterTags);
function renderHome(){const all=works(),available=[...new Set(all.flatMap(tags))];if(!available.includes(tagFilter))tagFilter='';const visible=tagFilter?all.filter(w=>tags(w).includes(tagFilter)):all;
 app.innerHTML=status()+'<section class="panel"><div class="row between"><div class="worklistheading"><h1><a class="theater-home" href="#/">故事劇場．夜間遊行</a></h1><small id="workTotal">共 '+num(all.length)+' 部作品</small></div><div class="row"><button id="workTagToggle" type="button" aria-controls="workTagFilters" aria-expanded="false">所有tag ▾</button><button id="cardView" class="'+(!list?'active':'')+'" aria-pressed="'+(!list)+'">作品卡</button><button id="listView" class="'+(list?'active':'')+'" aria-pressed="'+list+'">條列式</button></div></div><div class="tools" id="workTagFilters"><button class="tag '+(!tagFilter?'active':'')+'" data-filter="">全部作品</button>'+available.map(t=>'<button class="tag '+(t===tagFilter?'active':'')+'" data-filter="'+esc(t)+'">'+esc(t)+'</button>').join('')+'</div><div class="grid '+(list?'list':'')+'">'+visible.map(w=>'<a class="book" href="'+path(w.id)+'"><h2>'+workTitle(w)+'</h2><div class="counts">'+workCounts(w)+'</div>'+(workStatus(w)?'<div class="bookstatus">'+workStatus(w)+'</div>':'')+'<div class="tags">'+workTags(w)+'</div>'+(w.intro||w.introHTML?'<div class="introbox rich clip">'+introCard(w)+'</div>':'')+'</a>').join('')+'</div>'+(visible.length?'':'<div class="empty">'+(mode==='published'?'目前沒有符合條件的公開作品。':'目前沒有作品。')+'</div>')+'</section>';
 bindFilterTags();$('cardView').onclick=()=>{list=false;saveLocal('list',list);renderHome();bindCommon()};$('listView').onclick=()=>{list=true;saveLocal('list',list);renderHome();bindCommon()};app.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{tagFilter=b.dataset.filter;renderHome();bindCommon()})
}
function renderWork(w){const ps=parts(w),refs=arr(w.characterRefs).length?arr(w.characterRefs).map(x=>x.name+(x.world?'（'+x.world+'）':'')).join('、'):w.characters;
 app.innerHTML=status()+'<section class="panel">'+crumb(w)+'<div class="worklayout"><div class="workdetails"><div class="workinfo"><h1>'+workTitle(w)+'</h1><div class="chaptermeta">'+[w.type,restricted(w)?'限制向':'一般向',w.serialStatus,workCounts(w)].filter(Boolean).map(esc).join(' · ')+'</div><div class="tags" style="margin-top:10px">'+workTags(w)+'</div>'+(refs?'<p class="chaptermeta">關聯角色：'+esc(refs)+'</p>':'')+'</div><div class="introsection"><div class="row between"><h3>作品簡介</h3><button id="introToggle" class="textbtn" aria-expanded="false" hidden>展開</button></div><div class="introbox rich clip" id="intro">'+(rich(w)||'尚無簡介')+'</div></div></div><div class="workchapters"><h2 style="margin-bottom:10px">章節目錄</h2><div class="parts">'+ps.map(({p,chs},i)=>{const rows=chs.map((c,j)=>'<a class="chapterlink" href="'+path(w.id,p.id,c.id)+'"><span>'+esc(c.source.title)+rating(w,c.source)+(mode==='author'&&!c.published?' <small>草稿</small>':'')+'</span><small>'+num(wordCount(c.source))+' 字</small></a>').join('');return p.unsectioned?(rows?'<div class="part chaptergrid">'+rows+'</div>':''):'<details class="part" open><summary>'+esc(p.title)+' <small>'+chs.length+' 章</small></summary><div class="partbody">'+(p.intro||p.introHTML?'<details class="partIntroDetails" open><summary>分卷簡介</summary><div class="partintro rich">'+rich(p)+'</div></details>':'')+'<div class="chaptergrid">'+rows+'</div></div></details>'}).join('')+'</div>'+(ps.some(x=>x.chs.length)?'':'<div class="empty">尚無'+(mode==='published'?'已發布的':'')+'章節。</div>')+'</div></div></section>';
 const intro=$('intro'),toggle=$('introToggle'),mq=matchMedia('(max-width:700px)');let state='preview';
 function syncIntro(){if(!mq.matches&&state==='closed')state='preview';intro.hidden=state==='closed';intro.classList.toggle('clip',state!=='full');intro.setAttribute('aria-expanded',String(state==='full'));toggle.hidden=!mq.matches;toggle.textContent=state==='closed'?'＋ 展開':'－ 收合';toggle.setAttribute('aria-expanded',String(state!=='closed'))}
 intro.tabIndex=0;intro.setAttribute('aria-label','切換簡介摘要與全文');const flip=()=>{state=state==='full'?'preview':'full';syncIntro()};intro.onclick=e=>{if(!e.target.closest('a,button')&&!getSelection()?.toString())flip()};intro.onkeydown=e=>{if(e.target===intro&&['Enter',' '].includes(e.key)){e.preventDefault();flip()}};toggle.onclick=()=>{state=state==='closed'?'preview':'closed';syncIntro()};mq.addEventListener('change',syncIntro);syncIntro();const prior=scrollCleanup;scrollCleanup=()=>{mq.removeEventListener('change',syncIntro);prior()};

}
function authorNote(c,k){const n=c.source[k];if(!n?.enabled||typeof n.html!=='string')return '';const html=sanitized(n.html,true);return html.textContent.trim()||html.querySelector('.extimage')?'<section class="authornote rich"><b>作者的話</b><div>'+html.innerHTML+'</div></section>':''}
function settings(){const button=(k,v,label,extra='')=>`<button type="button" data-pref="${k}" data-value="${v}" ${extra}>${label}</button>`;return `<dialog class="prefdialog" id="prefDialog" aria-labelledby="prefHeading"><div class="row between"><h3 id="prefHeading">閱讀設定</h3><button id="prefClose" aria-label="關閉閱讀設定">×</button></div><div class="prefrow"><span>字體</span>${button('font','sans','黑體')}${button('font','serif','宋體')}</div><div class="prefrow"><span>閱讀方向</span>${button('direction','horizontal','橫排')}${button('direction','vertical','直排')}</div><div class="prefrow"><span>字級</span><button id="sizeDown">A−</button><output id="sizeValue"></output><button id="sizeUp">A+</button></div><div class="prefrow"><span>行距</span>${['1.5','1.7','1.9'].map((v,i)=>button('line',v,`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 ${12-4-i*3} H21 M3 12 H21 M3 ${16+i*3} H21"/></svg>`,`aria-label="${['緊密','標準','寬鬆'][i]}"`)).join('')}</div><div class="prefrow"><span>底色</span>${[['cool','#F5F8F8','原色'],['warm','#fff8ea','米白'],['dark','#263539','深色']].map(([v,c,l])=>button('bg',v,'',`class="swatch" style="background:${c}" aria-label="${l}"`)).join('')}</div></dialog>`}
function bindPrefs(calc,pager){
 const d=$('prefDialog'),buttons=[$('prefToggle'),$('desktopPrefToggle')];
 const sync=()=>{d.querySelectorAll('[data-pref]').forEach(b=>b.setAttribute('aria-pressed',String(String(prefs[b.dataset.pref])===b.dataset.value)));$('sizeValue').textContent=prefs.size;$('sizeDown').disabled=prefs.size<=14;$('sizeUp').disabled=prefs.size>=30};
 const update=()=>{const saved=pager.snapshot();saveLocal('prefs',prefs);applyPrefs();sync();pager.reflow(saved,true);calc()};
 buttons.forEach(t=>t.onclick=()=>{if(d.open)d.close();else{d.showModal();buttons.forEach(b=>b.setAttribute('aria-expanded','true'))}});
 d.onclose=()=>buttons.forEach(b=>b.setAttribute('aria-expanded','false'));$('prefClose').onclick=()=>d.close();
 d.onclick=e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}};
 d.querySelectorAll('[data-pref]').forEach(b=>b.onclick=()=>{prefs[b.dataset.pref]=b.dataset.value;update()});
 $('sizeDown').onclick=()=>{prefs.size=Math.max(14,prefs.size-2);update()};$('sizeUp').onclick=()=>{prefs.size=Math.min(30,prefs.size+2);update()};sync()
}
function applyPrefs(){const r=$('reader'),b=$('bodytext');if(!r||!b)return;r.classList.toggle('warm',prefs.bg==='warm');r.classList.toggle('dark',prefs.bg==='dark');b.classList.toggle('serif',prefs.font==='serif');b.classList.toggle('vertical',prefs.direction==='vertical');$('pageViewport').classList.toggle('paged',prefs.direction==='vertical');r.classList.toggle('vertical-reading',prefs.direction==='vertical');b.style.setProperty('--readsize',prefs.size+'px');b.style.setProperty('--leading',prefs.line);b.style.setProperty('--paragraph-gap',({'1.5':'0em','1.7':'.25em','1.9':'.5em'}[prefs.line]||'.25em'));const j=$('readerJump');if(j)j.hidden=prefs.direction==='vertical'}
function saveProgress(){if(currentProgress){saveLocal(currentProgress.key,currentProgress.value);if(Number.isFinite(currentProgress.anchor))saveLocal(currentProgress.key+':anchor',currentProgress.anchor);else saveLocal(currentProgress.key+':anchor',null)}}
function setupProgress(w,p,c,pager){
 const body=$('bodytext'),nav=$('navProgress'),desktop=$('desktopProgress'),key='progress:'+w.id+':'+p.id+':'+c.id+':'+mode,saved=Number(readLocal(key,0)),savedAnchor=readLocal(key+':anchor',null);
 const calc=()=>{if(!body.isConnected)return;let fraction;
  if(prefs.direction==='vertical')fraction=pager.percent()/100;
  else{const box=body.getBoundingClientRect(),start=box.top+scrollY,range=Math.max(0,body.offsetHeight-innerHeight*.65);fraction=range>1?(scrollY+innerHeight*.25-start)/range:box.top<innerHeight?1:0}
  const percent=Math.min(100,Math.max(0,Math.round(fraction*100)));nav.textContent=desktop.textContent='本章已讀 '+percent+'%';
  currentProgress={key,value:percent,anchor:prefs.direction==='vertical'?pager.offset():null}
 };
 if(Number.isFinite(saved)&&saved>0&&saved<100){
  const resume=document.createElement('button'),another=document.createElement('button');
  for(const b of [resume,another]){b.className='textbtn resume-progress';b.textContent='繼續閱讀 '+Math.round(saved)+'%';b.onclick=()=>{pager.seek(Number.isFinite(savedAnchor)?savedAnchor:NaN,saved);resume.remove();another.remove();calc()}}
  nav.after(resume);desktop.after(another)
 }
 const event=()=>calc();window.addEventListener('scroll',event,{passive:true});window.addEventListener('resize',event);
 pager.onChange(calc);scrollCleanup=()=>{window.removeEventListener('scroll',event);window.removeEventListener('resize',event);saveProgress();currentProgress=null};return calc
}
const partStates=new Map();
const titleSegmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh-TW',{granularity:'grapheme'}):null;
function shortTitle(title){const a=titleSegmenter?[...titleSegmenter.segment(String(title??''))].map(x=>x.segment):Array.from(String(title??''));return a.length>4?a.slice(0,4).join('')+'…':a.join('')}
function adjacentChapter(w,p,item,forward){
 if(!item)return '';
 const volume=item.p.id!==p.id&&!item.p.unsectioned;
 const label=forward?(volume?'下一卷 ›':'下一章 ›'):(volume?'‹ 上一卷':'‹ 上一章');
 return '<a href="'+path(w.id,item.p.id,item.c.id)+'">'+label+(volume?'｜'+esc(item.p.title):'')+'<br>'+esc(item.c.source.title)+'</a>';
}
// Page boundaries are determined from actual rendered vertical text columns.
// The source DOM stays intact; each page exposes only its own complete columns.
function createPager(){
 const viewport=$('pageViewport'),mask=$('pageMask'),body=$('bodytext'),controls=$('pageControls'),foot=$('readfoot'),endNote=$('endNote'),label=$('pageNumber');
 let pages=[],index=0,anchor=0,textLength=0,runs=[],geometryKey='',frame=0,disposed=false,onChange=()=>{},wheelTimer=0,wheelLocked=false,touch=null;
 const vertical=()=>body.classList.contains('vertical');
 const nodes=()=>{const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);let all=[],start=0,n;while(n=walker.nextNode()){if(!n.length)continue;all.push({node:n,start,length:n.length});start+=n.length}return {all,length:start}};
 const range=document.createRange();
 function rectAt(run,offset){
  const node=run.node;let i=Math.max(0,Math.min(run.length-1,offset));
  if(i>0&&/[\uDC00-\uDFFF]/.test(node.data[i]))i--;
  range.setStart(node,i);range.setEnd(node,Math.min(run.length,i+(node.data.codePointAt(i)>65535?2:1)));
  const rects=range.getClientRects();return rects[0]||range.getBoundingClientRect();
 }
 function rectsOf(run){range.selectNodeContents(run.node);return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0)}
 function centerOf(run,offset,axis){const r=rectAt(run,offset);return axis==='x'?body.getBoundingClientRect().right-(r.left+r.right)/2:(r.top+r.bottom)/2}
 function firstAt(run,target,axis){
  let lo=0,hi=run.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(centerOf(run,mid,axis)<target)lo=mid+1;else hi=mid}
  if(lo>0&&/[\uDC00-\uDFFF]/.test(run.node.data[lo]))lo--;
  return run.start+lo;
 }
 function locateText(offset,all){if(!all.length)return null;let pos=Math.max(0,Math.min(offset,all[all.length-1].start+all[all.length-1].length-1));return all.find(r=>pos<r.start+r.length)||all[all.length-1]}
 function positionOf(offset,axis,all){const run=locateText(offset,all);return run?centerOf(run,offset-run.start,axis):0}
 function findPage(offset){
  if(!pages.length)return 0;if(offset>=textLength&&textLength)return pages.length-1;
  const pos=positionOf(offset,'x',runs);
  const hit=pages.findIndex(p=>pos<p.end+.01);return hit<0?pages.length-1:hit;
 }
 function anchorFor(page){
  if(!page||!runs.length)return 0;
  // Text-node order, then a binary search within the first run on this page.
  for(const run of runs){
   if(!run.intervals.some(r=>r.mid>=page.start&&r.mid<page.end))continue;
   const at=firstAt(run,page.start,'x');
   return Math.max(0,Math.min(textLength,at));
  }
  // A page containing only an intentional blank or rule.
  const after=runs.find(r=>r.intervals.some(x=>x.mid>=page.end));
  return after?after.start:textLength;
 }
 function show(){
  if(!vertical())return;
  const p=pages[index]||{start:0,end:viewport.clientWidth};
  const width=Math.max(1,Math.min(viewport.clientWidth,p.end-p.start));
  mask.style.width=width+'px';body.style.transform='translateX('+p.start+'px)';
  controls.hidden=false;label.textContent=(index+1)+'／'+Math.max(1,pages.length)+' 頁';
  $('pageNext').disabled=index>=pages.length-1;$('pagePrev').disabled=index===0;
  const last=index>=pages.length-1;foot.hidden=!last;endNote.hidden=!last;
  viewport.dataset.page=String(index+1);viewport.dataset.pages=String(Math.max(1,pages.length));viewport.dataset.anchor=String(anchor);
  onChange();
 }
 function measure(keep=anchor){
  if(disposed||!vertical()||!viewport.isConnected)return;
  const W=viewport.clientWidth,H=viewport.clientHeight;if(!W||!H)return;
  geometryKey=[W,H,prefs.size,prefs.font,prefs.line].join(':');
  mask.style.width=W+'px';body.style.width=W+'px';body.style.transform='none';
  // Force layout once, then group inline fragments with overlapping horizontal extents.
  const right=body.getBoundingClientRect().right,all=nodes();runs=all.all;textLength=all.length;
  const spans=[];
  function interval(r){return {a:right-r.right,b:right-r.left,mid:right-(r.left+r.right)/2}}
  for(const run of runs){run.intervals=rectsOf(run).map(interval);spans.push(...run.intervals)}
  for(const el of body.querySelectorAll('hr,.para')){
   if(el.tagName==='HR'||!el.textContent.trim()){
    const r=el.getBoundingClientRect();if(r.width>0&&r.height>0)spans.push(interval(r))
   }
  }
  spans.sort((x,y)=>x.a-y.a||x.b-y.b);
  const groups=[];
  for(const s of spans){const last=groups[groups.length-1];if(last&&s.a<last.b-.15){last.b=Math.max(last.b,s.b)}else if(last&&Math.abs(s.a-last.a)<.5){last.b=Math.max(last.b,s.b)}else groups.push({a:s.a,b:s.b})}
  if(!groups.length)pages=[{start:0,end:W}];
  else{
   // Use the whitespace between columns as the only permitted boundary.
   const boundaries=[Math.min(0,groups[0].a-1.5)];
   for(let i=1;i<groups.length;i++)boundaries.push((groups[i-1].b+groups[i].a)/2);
   boundaries.push(groups[groups.length-1].b+1.5);
   pages=[];let i=0;
   while(i<boundaries.length-1){
    let j=i+1;while(j+1<boundaries.length&&boundaries[j+1]-boundaries[i]<=W+.01)j++;
    // An unusually wide whitespace gap need not consume an otherwise empty page.
    let start=boundaries[i],end=boundaries[j];
    if(end-start>W){start=Math.min(groups[i].a-1,Math.max(start,end-W));end=Math.min(end,start+W)}
    if(j===i+1&&groups[i]&&groups[i].b>end){end=groups[i].b+1;start=Math.max(start,end-W)}
    pages.push({start,end});i=j
   }
  }
  anchor=Math.max(0,Math.min(textLength,Number.isFinite(keep)?keep:0));index=findPage(anchor);show()
 }
 function move(next){
  if(!vertical()||!pages.length)return false;
  next=Math.max(0,Math.min(pages.length-1,next));if(next===index)return false;
  index=next;anchor=anchorFor(pages[index]);show();return true
 }
 function horizontalAnchor(){
  const rect=body.getBoundingClientRect();if(rect.top>=0)return 0;if(rect.bottom<=0)return nodes().length;
  const target=Math.min(innerHeight-1,Math.max(0,document.querySelector('.navpanel')?.getBoundingClientRect().bottom||0));
  // Desktop sidebar does not occlude the main column.
  const y=matchMedia('(max-width:700px)').matches?target:Math.max(0,$('desktopReaderTools').getBoundingClientRect().bottom);
  const all=nodes();
  for(const run of all.all){if(rectsOf(run).some(r=>r.bottom>y))return firstAt(run,y,'y')}
  return all.length
 }
 function snapshot(){return {vertical:vertical(),offset:vertical()?anchor:horizontalAnchor(),y:scrollY,inBody:body.getBoundingClientRect().top<0&&body.getBoundingClientRect().bottom>0}}
 function scrollHorizontal(offset){
  if(!offset)return;
  const all=nodes().all,run=locateText(offset,all);if(!run)return;
  const r=rectAt(run,offset-run.start);
  const inset=matchMedia('(max-width:700px)').matches?Math.min(innerHeight*.45,$('navpanel').offsetHeight+14):65;
  window.scrollTo(0,Math.max(0,r.top+scrollY-inset))
 }
 function reflow(saved,force=false){
  if(disposed)return;
  if(vertical()){
   const keep=saved?.offset??anchor;measure(keep);
   if(saved&&!saved.vertical&&saved.inBody){window.scrollTo(0,viewport.getBoundingClientRect().top+scrollY-80)}
  }else{
   body.style.width='';body.style.transform='';mask.style.width='';controls.hidden=true;foot.hidden=false;endNote.hidden=false;
   if(saved&&(saved.vertical||saved.inBody)&&saved.offset>0)scrollHorizontal(saved.offset);
   else if(saved)window.scrollTo(0,saved.y);
   onChange()
  }
 }
 function queueMeasure(force=false){
  if(disposed||!vertical())return;
  const key=[viewport.clientWidth,viewport.clientHeight,prefs.size,prefs.font,prefs.line].join(':');
  if(!force&&key===geometryKey)return;
  cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!disposed&&vertical())measure(anchor)})
 }
 const observe=typeof ResizeObserver==='function'?new ResizeObserver(()=>queueMeasure()):null;
 observe?.observe(viewport);window.addEventListener('resize',queueResize);
 function queueResize(){queueMeasure()}
 const fontLoaded=()=>queueMeasure(true);
 document.fonts?.addEventListener?.('loadingdone',fontLoaded);document.fonts?.ready.then(()=>{if(!disposed)fontLoaded()});
 const atEdge=delta=>delta>0?index>=pages.length-1:index===0;
 function wheel(e){
  if(!vertical()||!matchMedia('(min-width:701px) and (pointer:fine)').matches||e.ctrlKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
  const dir=Math.sign(e.deltaY);
  if(wheelLocked){e.preventDefault();clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>wheelLocked=false,220);return}
  if(atEdge(dir))return;
  e.preventDefault();wheelLocked=true;clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>wheelLocked=false,220);move(index+dir)
 }
 function keydown(e){
  if(!vertical()||!matchMedia('(min-width:701px)').matches||$('prefDialog').open||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.repeat||e.target.closest('input,textarea,select,[contenteditable]')||!['ArrowLeft','ArrowRight'].includes(e.key)||getSelection()?.toString())return;
  e.preventDefault();move(index+(e.key==='ArrowLeft'?1:-1))
 }
 function touchStart(e){if(!vertical()||e.touches.length!==1){touch=null;return}const t=e.touches[0];touch={x:t.clientX,y:t.clientY,id:t.identifier}}
 function touchEnd(e){if(!touch||!vertical())return;const t=[...e.changedTouches].find(t=>t.identifier===touch.id);if(t){const dx=t.clientX-touch.x,dy=t.clientY-touch.y;if(Math.abs(dx)>=40&&Math.abs(dx)>Math.abs(dy)*1.35){if(e.cancelable)e.preventDefault();move(index+(dx>0?1:-1))}}touch=null}
 const touchCancel=()=>{touch=null};
 viewport.addEventListener('wheel',wheel,{passive:false});window.addEventListener('keydown',keydown);
 viewport.addEventListener('touchstart',touchStart,{passive:true});viewport.addEventListener('touchend',touchEnd,{passive:false});viewport.addEventListener('touchcancel',touchCancel);
 $('pageNext').onclick=()=>move(index+1);$('pagePrev').onclick=()=>move(index-1);
 function seek(offset,percent){
  if(vertical()){
   if(!pages.length)measure(0);
   if(Number.isFinite(offset)){anchor=Math.max(0,Math.min(textLength,offset));index=findPage(anchor);show()}
   else{index=Math.max(0,Math.min(pages.length-1,Math.round((pages.length-1)*percent/100)));anchor=anchorFor(pages[index]);show()}
  }else if(Number.isFinite(offset)){if(offset===0)window.scrollTo(0,0);else scrollHorizontal(offset)}
  else window.scrollTo(0,body.getBoundingClientRect().top+scrollY+Math.max(0,body.offsetHeight-innerHeight*.65)*percent/100-innerHeight*.25)
 }
 function jump(end){if(vertical()){index=end?Math.max(0,pages.length-1):0;anchor=end?anchorFor(pages[index]):0;show()}window.scrollTo(0,end?document.documentElement.scrollHeight:0)}
 function dispose(){disposed=true;cancelAnimationFrame(frame);clearTimeout(wheelTimer);observe?.disconnect();window.removeEventListener('resize',queueResize);document.fonts?.removeEventListener?.('loadingdone',fontLoaded);viewport.removeEventListener('wheel',wheel);window.removeEventListener('keydown',keydown);viewport.removeEventListener('touchstart',touchStart);viewport.removeEventListener('touchend',touchEnd);viewport.removeEventListener('touchcancel',touchCancel)}
 return {snapshot,reflow,seek,jump,dispose,onChange(fn){onChange=fn},percent:()=>pages.length<=1?100:Math.round(index*100/(pages.length-1)),offset:()=>vertical()?anchor:horizontalAnchor(),pageIndex:()=>index};
}

function renderChapter(w,p,c){
 const flat=parts(w).flatMap(x=>x.chs.map(ch=>({p:x.p,c:ch}))),index=flat.findIndex(x=>x.p.id===p.id&&x.c.id===c.id),prev=flat[index-1],next=flat[index+1],ps=parts(w),first=date(c.first),updated=date(c.source.at||c.source.modified),dates=[first?'發布日期：'+first:'',updated&&updated!==first?'更新日期：'+updated:'','字數：'+num(wordCount(c.source))].filter(Boolean).join('｜');
 app.innerHTML=status()+crumb(w,c)+'<div class="reading '+(desktopNavCollapsed?'desktop-collapsed':'')+'" id="readingLayout"><aside class="navpanel '+(navCollapsed?'collapsed':'')+'" id="navpanel"><div class="row between"><a class="navtitle" href="'+path(w.id)+'">'+esc(w.title)+'</a><button class="mobile-nav" id="navToggle" aria-expanded="'+(!navCollapsed)+'">'+(navCollapsed?'展開':'收合')+'</button><button class="textbtn" id="prefToggle" aria-expanded="false" aria-controls="prefDialog">閱讀設定</button></div><div class="navcontents"><nav class="chapter-nav" id="chapterNav" aria-label="章節導覽">'+ps.map(({p:part,chs},partIndex)=>((chs.length&&ps.slice(0,partIndex).some(x=>x.chs.length))?'<span class="volume-divider" role="separator" aria-label="分卷區隔"></span>':'')+'<section data-part="'+esc(part.id)+'" class="navpart'+(part.unsectioned?' unsectioned':'')+'">'+(part.unsectioned?'':'<button type="button" class="navparttitle" aria-expanded="true">'+esc(part.title)+'</button>')+'<div class="navpartchapters">'+(chs.length?chs.map(x=>'<a class="'+(part.id===p.id&&x.id===c.id?'current':'')+'" '+(part.id===p.id&&x.id===c.id?'aria-current="page"':'')+' title="'+esc(x.source.title)+'" aria-label="'+esc(x.source.title)+(restricted(w)||restricted(x.source)?' R18':'')+'" href="'+path(w.id,part.id,x.id)+'"><span class="desktop-chapter-label">'+esc(x.source.title)+'</span><span class="mobile-chapter-label">'+esc(shortTitle(x.source.title))+'</span>'+rating(w,x.source)+'</a>').join(''):'<small class="navempty">尚無章節</small>')+'</div></section>').join('')+'</nav><div class="navprogressrow"><p id="navProgress" class="muted"></p><div class="mobile-jumps"><button type="button" id="mobileStart">置頂</button><button type="button" id="mobileEnd">置底</button></div></div></div></aside><article class="reader" id="reader"><div class="desktop-reader-tools" id="desktopReaderTools"><button class="textbtn" id="desktopNavToggle" type="button" aria-controls="navpanel" aria-expanded="'+(!desktopNavCollapsed)+'">'+(desktopNavCollapsed?'▸ 展開目錄':'◂ 收合目錄')+'</button><div class="desktop-reading-status"><span id="desktopProgress" class="muted"></span><button type="button" class="textbtn" id="desktopPrefToggle" aria-expanded="false" aria-controls="prefDialog">閱讀設定</button></div></div><div class="readtitle"><h1>'+esc(c.source.title)+rating(w,c.source)+'</h1></div><small class="dates">'+esc(dates)+'</small><div class="row between"><div class="tags">'+tags(c.source).map(chip).join('')+'</div>'+(mode==='author'&&!c.published?'<small>草稿</small>':'')+'</div><hr class="chapter-divider">'+settings()+authorNote(c,'authorStart')+'<div id="pageViewport"><div id="pageMask"><div class="bodytext" id="bodytext">'+(bodyMarkup(c.source.html)||'<p class="muted">尚無正文</p>')+'</div></div></div><div class="page-controls" id="pageControls" hidden aria-label="直排翻頁"><button class="textbtn" id="pageNext" type="button">‹ 下一頁</button><span id="pageNumber" aria-live="polite"></span><button class="textbtn" id="pagePrev" type="button">上一頁 ›</button></div><div id="endNote">'+authorNote(c,'authorEnd')+'</div><nav class="readfoot" id="readfoot" aria-label="上下章"><div>'+adjacentChapter(w,p,prev,false)+'</div><div class="progress"><a href="'+path(w.id)+'" class="back-work">回作品首頁</a></div><div class="next">'+adjacentChapter(w,p,next,true)+'</div></nav><div id="readerJump" class="reader-jump" role="group" aria-label="章節快捷捲動"><button type="button" id="jumpStart" aria-label="回到本章開頭" title="回到本章開頭">▲</button><button type="button" id="jumpEnd" aria-label="跳至本章底部" title="跳至本章底部">▼</button></div></article></div>';
 applyPrefs();applyPangu(app);const pager=createPager(),calc=setupProgress(w,p,c,pager);pager.reflow();bindPrefs(calc,pager);
 function jumpChapter(end){pager.jump(end);requestAnimationFrame(calc)}
 $('jumpStart').onclick=$('mobileStart').onclick=()=>jumpChapter(false);$('jumpEnd').onclick=$('mobileEnd').onclick=()=>jumpChapter(true);
 function syncParts(){const mobile=matchMedia('(max-width:700px)').matches;document.querySelectorAll('#chapterNav .navpart:not(.unsectioned)').forEach(el=>{const key=w.id+':'+el.dataset.part,btn=el.querySelector('button');const open=mobile||(partStates.get(key)??(el.dataset.part===p.id));el.classList.toggle('partclosed',!open);btn.setAttribute('aria-expanded',String(open));btn.onclick=()=>{if(mobile)return;partStates.set(key,!open);syncParts()}})}
 partStates.set(w.id+':'+p.id,true);syncParts();
 $('desktopNavToggle').onclick=()=>{const saved=pager.snapshot();desktopNavCollapsed=!desktopNavCollapsed;saveLocal('desktopNavCollapsed',desktopNavCollapsed);$('readingLayout').classList.toggle('desktop-collapsed',desktopNavCollapsed);$('desktopNavToggle').textContent=desktopNavCollapsed?'▸ 展開目錄':'◂ 收合目錄';$('desktopNavToggle').setAttribute('aria-expanded',String(!desktopNavCollapsed));pager.reflow(saved,true);if(!desktopNavCollapsed)requestAnimationFrame(revealCurrent)};
 $('navToggle').onclick=()=>{navCollapsed=!navCollapsed;$('navpanel').classList.toggle('collapsed',navCollapsed);$('navToggle').textContent=navCollapsed?'展開':'收合';$('navToggle').setAttribute('aria-expanded',String(!navCollapsed));if(!navCollapsed)requestAnimationFrame(revealCurrent)};
 function revealCurrent(){const n=$('chapterNav'),a=n?.querySelector('.current');if(!n||!a||!n.clientHeight)return;const box=n.getBoundingClientRect(),item=a.getBoundingClientRect();if(matchMedia('(max-width:700px)').matches){if(item.left<box.left)n.scrollLeft+=item.left-box.left;else if(item.right>box.right)n.scrollLeft+=item.right-box.right}else{if(item.top<box.top)n.scrollTop+=item.top-box.top;else if(item.bottom>box.bottom)n.scrollTop+=item.bottom-box.bottom}}
 requestAnimationFrame(revealCurrent);
 const layoutQuery=matchMedia('(max-width:700px)'),layoutChange=()=>{syncParts();requestAnimationFrame(revealCurrent)};
 layoutQuery.addEventListener('change',layoutChange);
 const priorCleanup=scrollCleanup;scrollCleanup=()=>{layoutQuery.removeEventListener('change',layoutChange);pager.dispose();priorCleanup()};
}
function showWarning(w){app.inert=true;$('warning').hidden=false;const s=Array(36).fill('Warning!').join(' ');document.querySelectorAll('.warnstripe').forEach(el=>el.textContent=s+'\n'+s);$('leave').onclick=()=>{closeWarning();location.hash=path(w.id)};$('enter').onclick=()=>{accepted=true;closeWarning();render()};$('enter').focus()}
function closeWarning(){$('warning').hidden=true;app.inert=false}
function render(){scrollCleanup();scrollCleanup=()=>{};closeWarning();if(locked||!archive)return;const [wid,pid,cid]=route();const w=works().find(w=>w.id===wid);if(!wid){renderHome()}else if(!w){app.innerHTML=status()+'<div class="panel empty">找不到此作品，或目前未公開。<p><a href="#/">返回劇場入口</a></p></div>'}else if(!pid||!cid){renderWork(w)}else{const p=parts(w).find(x=>x.p.id===pid),c=p?.chs.find(x=>x.id===cid);if(!c){app.innerHTML=status()+'<div class="panel empty">找不到此章節，或目前未發布。<p><a href="'+path(w.id)+'">返回作品目錄</a></p></div>'}else if((restricted(w)||restricted(c.source))&&!accepted){renderWork(w);showWarning(w)}else renderChapter(w,p.p,c)}bindCommon();window.scrollTo(0,0)}
// 顯示用間距：不修改正文、資料庫、字數或實際複製文字。
function applyPangu(root){
 const han=c=>/\p{Script=Han}/u.test(c),latin=c=>/[0-9\p{Script=Latin}]/u.test(c);
 const block=new Set(['DIV','P','SECTION','ARTICLE','H1','H2','H3','H4','LI','UL','OL','BR','HR','BLOCKQUOTE','NAV','ASIDE']);
 const targets=[...root.querySelectorAll('.bodytext,.rich,.book h2,.bookstatus,.counts,.chapterlink,.chapter-nav,.readtitle,.chaptermeta,.tag,.navtitle,.breadcrumb,.dates,.readfoot,.workinfo h1,.part summary')];
 for(const target of targets.filter(t=>!targets.some(p=>p!==t&&p.contains(t)))){
  if(target.dataset.panguApplied)continue;target.dataset.panguApplied='1';let previous='';
  function walk(n){if(n.nodeType===3){const chars=[...n.data];if(!chars.length)return;const cuts=[];for(let i=0;i<chars.length;i++){const c=chars[i];if(previous&&((han(previous)&&latin(c))||(latin(previous)&&han(c))))cuts.push(i);previous=c}if(!cuts.length)return;const f=document.createDocumentFragment();let start=0;for(const i of cuts){f.append(chars.slice(start,i).join(''));const span=document.createElement('span');span.className='pangu-gap';span.textContent=chars[i];f.append(span);start=i+1}f.append(chars.slice(start).join(''));n.replaceWith(f);return}if(n.nodeType!==1)return;if(['SCRIPT','STYLE','INPUT','SELECT','IMG'].includes(n.tagName)||(n.tagName==='BUTTON'&&n!==target)){previous='';return}if(block.has(n.tagName))previous='';for(const child of [...n.childNodes])walk(child);if(block.has(n.tagName))previous=''}
  walk(target)
 }
}
function bindCommon(){applyPangu(app);if($('mode'))$('mode').onclick=()=>{mode=mode==='published'?'author':'published';tagFilter='';location.hash='#/';render()};if($('refresh'))$('refresh').onclick=()=>refresh();app.querySelectorAll('[data-image]').forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();const img=document.createElement('img');img.src=b.dataset.image;img.referrerPolicy='no-referrer';img.alt='外部圖片';b.replaceWith(img)})}
function gate(msg,error=false){$('studioLink').hidden=true;$('studioDot').hidden=true;locked=true;archive=null;accepted=false;scrollCleanup();owner=null;scrollCleanup=()=>{};closeWarning();app.innerHTML='<section class="panel gate"><h2>私人小說閱讀</h2><p class="'+(error?'error':'')+'">'+esc(msg)+'</p><div class="row" style="justify-content:center"><a href="../">返回遊樂園登入</a><button id="retry">重新連線</button></div></section>';$('retry').onclick=()=>location.reload()}
function bounded(p){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('連線逾時，請確認網路後重新連線。')),15000)})]).finally(()=>clearTimeout(timer))}
async function refresh(){const seq=++loadSeq,id=owner;if(!id||locked)return;const button=$('refresh');if(button){button.disabled=true;button.textContent='讀取中…'}try{const {data:s,error:e}=await bounded(client.auth.getUser());if(e||s?.user?.id!==id){gate('登入已失效，請重新登入。');return}const {data:r,error}=await bounded(client.from('studio_archive').select('content,revision,updated_at').eq('owner',id).maybeSingle());if(error)throw error;if(seq!==loadSeq||locked||owner!==id)return;let content=r?.content||{works:[]};if(!Array.isArray(content.works))throw Error('後台資料格式不相容。');archive=content;$('studioLink').hidden=false;$('studioDot').hidden=false;render()}catch(e){if(seq===loadSeq)gate('無法讀取雲端資料：'+(e?.message||'未知錯誤'),true)}}
async function boot(){try{const cfg=window.OC_CONFIG||{};if(!cfg.url||!cfg.key)throw Error('找不到原網站 config.js。');const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');client=createClient(cfg.url.trim(),cfg.key.trim());const {data:s,error}=await bounded(client.auth.getSession());if(error)throw error;if(!s.session){gate('請先使用原網站帳號登入。');return}owner=s.session.user.id;locked=false;loadPrefs();client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||!session||session.user.id!==owner){++loadSeq;gate('登入已失效，請重新登入。')}});await refresh()}catch(e){gate('連線失敗：'+(e?.message||'未知錯誤'),true)}}
window.addEventListener('hashchange',render);window.addEventListener('pagehide',saveProgress);window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});window.addEventListener('focus',()=>{if(locked||!owner)return;client.auth.getSession().then(({data})=>{if(data?.session?.user?.id!==owner){++loadSeq;gate('登入已失效，請重新登入。')}}).catch(()=>{})});
if(!location.hash)history.replaceState(null,'',location.pathname+location.search+'#/');boot();

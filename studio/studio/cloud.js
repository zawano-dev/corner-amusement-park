// Studio private cloud preview. No public reading or character archive access.
const EMPTY=()=>({version:1,works:[],prefs:{font:'sans',size:'17',line:'1.9',bg:'cool'}});
let client=null, ownerId=null, journalKey='', ready=false, revision=0, baseline='', cloudTime=null;
let remoteAvailable=false, syncPromise=null, pending=false, sending=false, conflict=false, cloudError='', cloudTimer=null, checking=false, locked=false;
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const snapshot=()=>canonical(data);
function downloadData(value,name='Corner-Studio-backup'){const blob=new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type:'application/json'});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000)}
function statusCloud(){
 const msg=locked?'登入已失效，請重新登入':!ready?(cloudError||'正在確認登入與雲端資料…'):conflict?'版本衝突：本機草稿已保留，暫停同步':cloudError?'同步失敗：'+cloudError:sending?'正在同步雲端…':dirty?'正在編輯，尚未存檔':pending?'本機已儲存，等待雲端同步':remoteAvailable?'其他裝置已有新版，請立即同步或回到作品頁面':revision?'雲端已同步 · v'+revision+' · '+dt(cloudTime):'雲端尚無草稿';
 $('cloudState').textContent=msg;if(conflict||cloudError||locked)$('cloudPanel').open=true;$('cloudState').classList.toggle('error',!!(cloudError||conflict||locked));
 $('syncNow').disabled=!ready||sending||checking||locked||conflict;$('worksHome').disabled=!ready||locked;
 $('resolveCloud').hidden=!conflict;
 $('recoverLocal').hidden=!ready||locked;
 $('backup').disabled=!ready||locked;$('restore').disabled=!ready||locked||conflict||sending||checking;
}
function persistJournal(){
 if(!journalKey)return false;
 try{
  if(pending||conflict)localStorage.setItem(journalKey,JSON.stringify({revision,content:data,saved:now(),owner:ownerId}));
  else localStorage.removeItem(journalKey);
  storageError='';return true;
 }catch(e){storageError='本機備援寫入失敗，請先匯出備份；不要關閉頁面。';return false}
}
function cloudStore(){
 if(!ready||locked)return false;
 pending=snapshot()!==baseline;
 const ok=persistJournal();showStatus();
 if(pending&&!conflict&&!locked){clearTimeout(cloudTimer);cloudTimer=setTimeout(flushCloud,1000)}
 return ok;
}
function errorText(e){return e?.code==='42P01'||e?.code==='PGRST202'||e?.code==='PGRST205'?'尚未建立 Studio 資料表或函式，請先執行 SQL 設定檔。':e?.message||'連線中斷，請稍後重試。'}
async function getRemote(){
 const {data:r,error}=await bounded(client.from('studio_archive').select('content,revision,updated_at').eq('owner',ownerId).maybeSingle());
 if(error)throw error;
 if(!r)return {content:EMPTY(),revision:0,updated_at:null};
 const rev=Number(r.revision);
 if(!Number.isSafeInteger(rev)||rev<1)throw Error('雲端版本格式錯誤');
 return {...r,revision:rev,content:validate(r.content)};
}
function adopt(r,keep=false){
 const oldWork=workId,oldPart=partId,oldChapter=activeChapter,wasEditing=mode==='edit',oldHome=homeView,oldNew=newEditorId,wasFocus=document.body.classList.contains('focus'),oldContent=wasEditing?canonical(current()):null,oldScroll=$('editor')?.scrollTop||0;remoteAvailable=false;
 revision=r.revision;cloudTime=r.updated_at;data=r.content;captureWorkSignatures();baseline=snapshot();pending=false;dirty=false;conflict=false;cloudError='';persistJournal();
 workId=keep?oldWork:null;partId=keep?oldPart:null;homeView=keep?oldHome:true;clearTimeout(timer);const same=keep&&wasEditing&&current()&&canonical(current())===oldContent;if(same){renderSide();showStatus();updateRecoveryNote();return}renderList();if(keep&&wasEditing){const dest=work()?.parts.find(p=>p.chapters.some(c=>c.id===oldChapter));if(dest){partId=dest.id;newEditorId=oldNew;openEditor(oldChapter,true,true);if(wasFocus){document.body.classList.add('focus');$('focusMode').textContent='離開專注模式'}$('editor').scrollTop=oldScroll}}updateRecoveryNote();showStatus();
}
function flushCloud(){if(syncPromise)return syncPromise;syncPromise=doFlush().finally(()=>{syncPromise=null});return syncPromise}
async function doFlush(){
 if(!ready||locked||sending||checking||conflict||!pending)return;
 clearTimeout(cloudTimer);sending=true;cloudError='';statusCloud();
 const sent=structuredClone(data), sentStr=canonical(sent), expected=revision;
 try{
  const {data:rows,error}=await bounded(client.rpc('studio_save',{p_expected:expected,p_content:sent}));
  if(error)throw error;
  if(locked)return;
  if(!Array.isArray(rows)||!rows.length){
   const r=await getRemote();
   if(locked)return;
   // Network response lost, or identical content from another device.
   if(canonical(r.content)===sentStr){revision=r.revision;cloudTime=r.updated_at;baseline=sentStr}
   else{conflict=true;return}
  }else{
   const next=Number(rows[0].revision);
   if(next!==expected+1)throw Error('未收到有效的雲端版本確認');
   revision=next;cloudTime=rows[0].updated_at;baseline=sentStr;remoteAvailable=false;
  }
 }catch(e){cloudError=errorText(e)}
 finally{
  sending=false;
  if(!locked){pending=snapshot()!==baseline;persistJournal();updateRecoveryNote();showStatus();}
  if(pending&&!conflict&&!locked&&!cloudError){clearTimeout(cloudTimer);cloudTimer=setTimeout(flushCloud,300)}
 }
}
function bounded(p,ms=18000){let t;return Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('連線逾時，請重新同步')),ms)})]).finally(()=>clearTimeout(t))}
async function flushUntilCurrent(){
 clearTimeout(cloudTimer);
 if(checking){const until=Date.now()+19000;while(checking&&Date.now()<until)await new Promise(r=>setTimeout(r,100))}
 // Await any existing request, then send the latest changed snapshot.
 if(syncPromise)await syncPromise;
 if(ready&&!locked&&!conflict&&pending)await flushCloud();
 if(!pending&&!dirty&&!conflict&&!cloudError&&remoteAvailable)await syncNow(true);
}
async function syncNow(force=false){
 if(!ready||locked||sending||checking||conflict)return;
 if(mode==='edit'&&dirty&&!composing&&(!$('exitPanel')||$('exitPanel').hidden))save(false);
 if(pending){if(force||!cloudError)await flushCloud();return}
 if(dirty||composing||uiBusy()||($('exitPanel')&&!$('exitPanel').hidden))return;
 checking=true;cloudError='';statusCloud();
 try{
  // Read just the revision first, avoiding download of the complete manuscript on every check.
  const {data:meta,error}=await bounded(client.from('studio_archive').select('revision,updated_at').eq('owner',ownerId).maybeSingle());if(error)throw error;if(locked)return;
  const rv=Number(meta?.revision||0);if(rv!==revision){
   if(dirty||pending){conflict=true;persistJournal()}
   else if(composing)remoteAvailable=true;
   else {const r=await getRemote();if(locked)return;if(dirty||pending||composing||uiBusy()){if(dirty||pending){conflict=true;persistJournal()}else remoteAvailable=true}else adopt(r,true)}
  }else remoteAvailable=false;
 }catch(e){cloudError=errorText(e)}
 finally{checking=false;showStatus();if(pending&&!conflict&&!cloudError&&!locked)flushCloud()}
}
function listRecovery(){
 const found=[];
 try{
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   if(!key||key===journalKey||!key.startsWith('corner-studio-pending:'+ownerId+':'))continue;
   const raw=localStorage.getItem(key);try{const j=JSON.parse(raw);if(j.owner!==ownerId||!Number.isSafeInteger(j.revision)||j.revision<0)continue;found.push({key,raw,content:validate(j.content),revision:j.revision,saved:j.saved})}catch{}
  }
  const old=localStorage.getItem(KEY);
  if(old)try{found.push({key:KEY,raw:old,content:validate(JSON.parse(old)),revision:null,saved:null})}catch{found.push({key:KEY,raw:old,invalid:true})}
 }catch(e){storageError='無法讀取本機舊草稿，請確認瀏覽器儲存功能。'}
 return found;
}
function updateRecoveryNote(){
 if(!ready||locked)return;const found=listRecovery().filter(r=>r.invalid||canonical(r.content)!==baseline);
 $('recoveryNote').hidden=!found.length;$('recoveryNote').textContent=found.length?'有 '+found.length+' 份內容不同的本機救援紀錄，可先下載或比對。':'';
}
function describeSnapshot(x){let chapters=x.works.flatMap(w=>w.parts.flatMap(p=>p.chapters)),last=chapters.map(c=>c.saved||c.modified||c.created||'').sort().at(-1),words=chapters.reduce((n,c)=>n+count(plain(c.html)).total,0);return x.works.length+' 部作品 · '+chapters.length+' 章 · '+words.toLocaleString()+' 字（含標點） · 最近存檔 '+dt(last)}
function recoveryDialog(){
 if(!ready||locked)return;
 if(mode==='edit'&&dirty)save(false);
 const found=listRecovery();
 dialog('<h2>本機草稿救援</h2><div class="stack"><p>舊試作版及未完成同步的草稿不會自動覆蓋雲端。先下載備份，再選擇是否取代目前工作區。</p><small>目前工作區：'+esc(describeSnapshot(data))+'</small>'+(!found.length?'<p>沒有其他本機草稿。</p>':found.map((r,i)=>'<div class="card"><b>'+ (r.key===KEY?'舊版試作草稿':'未同步草稿 · '+esc(dt(r.saved)))+'</b><small>'+(r.invalid?'格式異常，仍可下載原始內容':esc(describeSnapshot(r.content))+(r.revision===null?'':' · 原雲端 v'+r.revision))+'</small><div class="row"><button data-download="'+i+'">下載備份</button>'+(!r.invalid?'<button data-recover="'+i+'">還原到目前工作區</button>':'')+'</div></div>').join(''))+'<button data-close>關閉</button></div>');
 $('dialogBody').querySelectorAll('[data-download]').forEach(b=>b.onclick=()=>downloadData(found[Number(b.dataset.download)].raw&&found[Number(b.dataset.download)].key===KEY?found[Number(b.dataset.download)].raw:found[Number(b.dataset.download)].content,'Corner-Studio-local-recovery'));
 $('dialogBody').querySelectorAll('[data-recover]').forEach(b=>b.onclick=()=>{const r=found[Number(b.dataset.recover)];if(conflict||sending||checking){notifyError('請先完成同步或處理版本衝突。');return}restoreConfirm(r.content,r)});
}
function restoreConfirm(next,source=null){
 dialog('<h2>還原到目前工作區</h2><div class="stack"><p>讀取到 '+next.works.length+' 部作品。還原會取代目前整個工作區，並同步到雲端。若其他裝置已更新，會暫停同步，保留兩份內容。</p><button id="saveBeforeImport">先匯出目前資料</button><label class="check"><input type="checkbox" id="importCheck">我確認要取代目前工作區。</label><div class="row" style="justify-content:flex-end"><button data-close>取消</button><button class="primary" id="doImport" disabled>確定還原</button></div></div>');
 $('saveBeforeImport').onclick=exportBackup;$('importCheck').onchange=e=>$('doImport').disabled=!e.target.checked;
 $('doImport').onclick=()=>{
  if(!ready||locked||conflict||sending||checking)return notifyError('請先完成同步或處理版本衝突。');
  const old=data,oldPending=pending;data=next;captureWorkSignatures();pending=snapshot()!==baseline;
  if(source&&source.revision!==null&&source.revision!==revision&&pending)conflict=true;
  if(!persistJournal()){data=old;pending=oldPending;conflict=false;showStatus();return}
  clearTimeout(timer);dirty=false;workId=null;partId=null;close();renderList();cloudStore();
  // The source remains untouched even after migrating. Recovery copies may be downloaded anytime.
 };
}
async function resolveDialog(){
 if(!conflict||locked||sending||checking)return;
 if(mode==='edit'&&dirty)save(false);
 checking=true;statusCloud();
 try{
  const r=await getRemote();if(locked)return;
  const local=structuredClone(data);
  dialog('<h2>雲端版本衝突</h2><div class="stack"><p>目前工作區以 v'+revision+' 為基礎，雲端目前為 v'+r.revision+'。系統不會自動合併或覆蓋。</p><small>本機：'+esc(describeSnapshot(local))+'</small><small>雲端：'+esc(describeSnapshot(r.content))+' · '+esc(dt(r.updated_at))+'</small><button id="downloadMine">下載本機草稿</button><button id="downloadTheirs">下載雲端版本</button><label class="check"><input type="checkbox" id="conflictCheck">我已備份要保留的內容，確認選擇下方版本。</label><button id="takeRemote" class="primary" disabled>載入雲端版本</button><button id="takeLocal" disabled>保留本機版本並同步（取代雲端）</button><button data-close>繼續保留本機草稿（暫停同步）</button></div>');
  $('downloadMine').onclick=()=>downloadData(local,'Corner-Studio-conflict-local');$('downloadTheirs').onclick=()=>downloadData(r.content,'Corner-Studio-conflict-cloud');
  $('conflictCheck').onchange=e=>{$('takeRemote').disabled=!e.target.checked;$('takeLocal').disabled=!e.target.checked};$('takeLocal').onclick=()=>{if(!persistJournal())return notifyError('本機備援失敗，請先下載草稿。');revision=r.revision;cloudTime=r.updated_at;baseline=canonical(r.content);conflict=false;pending=snapshot()!==baseline;close();cloudStore();flushCloud()};
  $('takeRemote').onclick=()=>{
   // Preserve a separate recovery copy before switching.
   if(!persistJournal()){showStatus();return notifyError('本機備援失敗，請先下載草稿。')}
   journalKey='corner-studio-pending:'+ownerId+':'+uid();close();adopt(r);
  };
 }catch(e){cloudError=errorText(e)}
 finally{checking=false;showStatus()}
}
function gateCloud(message){
 locked=true;ready=false;closeNoteBox();characterCache=null;localPrefs=null;clearTimeout(cloudTimer);clearTimeout(timer);
 if($('dialog').open)close();$('sidebar').innerHTML='';
 $('main').innerHTML='<div class="empty"><h2>私人作者工作室</h2><p>'+esc(message)+'</p><div class="row" style="justify-content:center;margin-top:16px"><a class="homeLink" href="../">返回遊樂園登入</a><button id="retryBoot">重新連線</button></div></div>';
 $('retryBoot').onclick=()=>location.reload();data=EMPTY();mode='list';activeChapter=null;homeView=true;document.body.classList.remove('editing','focus','subpage');document.body.classList.add('works-home');statusCloud();
}
async function bootCloud(){
 try{
  const cfg=window.OC_CONFIG||{};if(!cfg.url||!cfg.key)throw Error('找不到既有 config.js，請確認上傳位置。');
  const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  client=createClient(cfg.url.trim(),cfg.key.trim());const {data:s,error}=await bounded(client.auth.getSession());if(error)throw error;
  if(!s.session){gateCloud('請先使用原網站帳號登入。');return}
  ownerId=s.session.user.id;journalKey='corner-studio-pending:'+ownerId+':'+uid();
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||!session||session.user.id!==ownerId){if(ready&&mode==='edit'&&dirty)save(false);if(ready)persistJournal();gateCloud('登入已失效，未同步內容仍保留在本機。')}});
  const remote=await getRemote();if(locked)return;ready=true;adopt(remote);
  updateRecoveryNote();
 }catch(e){cloudError=errorText(e);gateCloud(cloudError)}
}
$('syncNow').onclick=()=>syncNow(true);$('resolveCloud').onclick=resolveDialog;$('recoverLocal').onclick=recoveryDialog;
window.addEventListener('online',()=>{if(ready&&!conflict)syncNow(true)});
window.addEventListener('focus',()=>{if(ready&&!conflict&&!sending&&!checking)syncNow()});
document.addEventListener('visibilitychange',()=>{if(!ready)return;if(document.visibilityState==='hidden'){if(mode==='edit'&&dirty&&(!$('exitPanel')||$('exitPanel').hidden))save(false);if(pending&&!conflict)flushCloud()}else if(!conflict)syncNow()});
window.addEventListener('pagehide',()=>{if(ready&&mode==='edit'&&dirty)save(false)});
window.addEventListener('beforeunload',e=>{if(!ready||allowUnload)return;if(mode==='edit'&&(dirty||composing)||pending||sending||conflict||storageError){e.preventDefault();e.returnValue=''}});
setInterval(()=>{if(document.visibilityState==='visible'&&ready&&!locked&&!conflict&&!dirty&&!composing&&!manualBusy)syncNow()},15000);
statusCloud();bootCloud();

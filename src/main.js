import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import JSZip from 'jszip';
import './style.css';

const $ = (id) => document.getElementById(id);
const state = { files: [], ffmpeg: null, loading: null, busy: false };
const MAX_LOCAL_BYTES = 50 * 1024 * 1024;
const formats = ['mp3','wav','m4a','aac','flac','ogg','opus','aiff','wma','amr','ac3','mp2','caf','webm','mka'];
const mime = {mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',aac:'audio/aac',flac:'audio/flac',ogg:'audio/ogg',opus:'audio/opus',aiff:'audio/aiff',wma:'audio/x-ms-wma',amr:'audio/amr',ac3:'audio/ac3',mp2:'audio/mpeg',caf:'audio/x-caf',webm:'audio/webm',mka:'audio/x-matroska'};
const encoders = {mp3:'libmp3lame',wav:'pcm_s16le',m4a:'aac',aac:'aac',flac:'flac',ogg:'libvorbis',opus:'libopus',aiff:'pcm_s16be',wma:'wmav2',amr:'libopencore_amrnb',ac3:'ac3',mp2:'mp2',caf:'pcm_s16le',webm:'libopus',mka:'libopus'};
const muxers = {mp3:'mp3',wav:'wav',m4a:'ipod',aac:'adts',flac:'flac',ogg:'ogg',opus:'opus',aiff:'aiff',wma:'asf',amr:'amr',ac3:'ac3',mp2:'mp2',caf:'caf',webm:'webm',mka:'matroska'};
const OPUS_RATES = [8000,12000,16000,24000,48000];
function fixRate(format, sr) {
  if (!sr) return 0;
  if (['opus','webm','mka'].includes(format)) return OPUS_RATES.includes(sr) ? sr : (sr <= 24000 ? 24000 : 48000);
  if (['mp3','mp2','ac3','wma'].includes(format)) return Math.min(sr, 48000);
  return sr;
}
const ext = (name) => (name.split('.').pop() || '').toLowerCase();
const fmtSize = (n) => n < 1024*1024 ? `${(n/1024).toFixed(0)} KB` : `${(n/1024/1024).toFixed(1)} MB`;
const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g,'_').replace(/\.[^.]+$/,'');
const toast = (msg) => { const el=$('toast'); el.textContent=msg; el.classList.add('show'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove('show'),2800); };

function addFiles(list) {
  const accepted = [...list].filter(f => formats.includes(ext(f.name)) || ['mp4','mov','mkv','webm'].includes(ext(f.name)) || f.type.startsWith('audio/'));
  const rejected = list.length - accepted.length;
  for (const file of accepted) state.files.push({ id: crypto.randomUUID(), file, status:'Ready', progress:0, result:null, error:null });
  if (rejected) toast(`${rejected} ไฟล์ไม่ใช่รูปแบบที่รองรับ`);
  render();
}
function render() {
  $('fileCount').textContent=state.files.length;
  $('emptyQueue').style.display=state.files.length?'none':'flex';
  $('fileList').innerHTML='';
  state.files.forEach(item=>{
    const row=document.createElement('div'); row.className='file-item';
    const icon=document.createElement('div'); icon.className='file-icon'; icon.textContent='♫';
    const info=document.createElement('div'); info.className='file-info';
    const name=document.createElement('b'); name.textContent=item.file.name;
    const meta=document.createElement('small'); meta.textContent=`${fmtSize(item.file.size)} · ${ext(item.file.name).toUpperCase() || 'AUDIO'}`;
    const bar=document.createElement('div'); bar.className='progress'; const fill=document.createElement('span'); fill.style.width=`${item.progress}%`; bar.append(fill);
    info.append(name,meta,bar);
    if(item.status==='Error'&&item.error){ const err=document.createElement('small'); err.style.color='var(--danger)'; err.style.whiteSpace='normal'; err.style.wordBreak='break-word'; err.textContent=item.error; info.append(err); }
    const status=document.createElement('div'); status.className='file-status'+(item.status==='Done'?' done':item.status==='Error'?' error':''); status.textContent=item.status==='Error'?'Failed':item.status==='Done'?'Ready ↓':item.status==='Converting'?`${item.progress}%`:item.status;
    row.append(icon,info,status); $('fileList').append(row);
  });
  const done=state.files.filter(f=>f.status==='Done').length;
  $('queueSummary').textContent=state.files.length?`${done} / ${state.files.length} converted`:'ยังไม่มีไฟล์ในคิว';
  $('convertBtn').disabled=!state.files.some(f=>f.status==='Ready'||f.status==='Error')||state.busy;
  $('zipBtn').disabled=!state.files.some(f=>f.status==='Done')||state.busy;
  $('convertBtn').innerHTML=state.busy?'Converting… <span>◌</span>':'Convert files <span>→</span>';
}

async function loadEngine() {
  if (state.ffmpeg?.loaded) return state.ffmpeg;
  if (state.loading) return state.loading;
  state.loading=(async()=>{
    toast('กำลังโหลด Audio Engine ครั้งแรก อาจใช้เวลาสักครู่…');
    const ffmpeg=new FFmpeg();
    ffmpeg.on('progress', ({progress})=>{ if(state.current) { state.current.progress=Math.max(1,Math.min(99,Math.round(progress*100))); render(); }});
    const base='https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
    await ffmpeg.load({coreURL:await toBlobURL(`${base}/ffmpeg-core.js`,'text/javascript'),wasmURL:await toBlobURL(`${base}/ffmpeg-core.wasm`,'application/wasm')});
    state.ffmpeg=ffmpeg; return ffmpeg;
  })();
  try{return await state.loading;}finally{state.loading=null;}
}
function outputArgs(format) {
  const args=['-vn'];
  let sr=Number($('sampleRate').value); let ch=Number($('channels').value);
  if(format==='amr'){ sr=8000; ch=1; } else sr=fixRate(format,sr);
  if(sr) args.push('-ar',String(sr));
  if(ch) args.push('-ac',String(ch));
  if($('normalize').checked) args.push('-af','loudnorm=I=-16:TP=-1.5:LRA=11');
  const start=Number($('startAt').value); const end=Number($('endAt').value);
  if(Number.isFinite(start)&&start>0) args.push('-ss',String(start));
  if(Number.isFinite(end)&&end>0&&end>start) args.push('-t',String(end-start));
  const bitrate=$('bitrate').value;
  if(format==='mp3'||format==='m4a'||format==='aac'||format==='ogg'||format==='opus'||format==='wma'||format==='ac3'||format==='mp2'||format==='webm'||format==='mka') {
    if(bitrate!=='Auto') args.push('-b:a',`${bitrate}k`);
  }
  if(format==='mp3') args.push('-id3v2_version','3');
  args.push('-c:a',encoders[format],'-f',muxers[format]);
  return args;
}
async function convertLocal(item, format) {
  const ff=await loadEngine(); state.current=item;
  const input=`input_${item.id.replaceAll('-','')}.${ext(item.file.name)||'dat'}`;
  const output=`output_${item.id.replaceAll('-','')}.${format}`;
  await ff.writeFile(input,await fetchFile(item.file));
  const args=['-i',input,...outputArgs(format),output];
  const code=await ff.exec(args);
  if(code!==0) { await ff.deleteFile(input).catch(()=>{}); await ff.deleteFile(output).catch(()=>{}); throw new Error('ไฟล์นี้อาจใช้ codec ที่ Audio Engine ในเบราว์เซอร์ไม่รองรับ ลองใช้ Audio Worker'); }
  const data=await ff.readFile(output);
  const blob=new Blob([data],{type:mime[format]||'application/octet-stream'});
  await ff.deleteFile(input).catch(()=>{}); await ff.deleteFile(output).catch(()=>{});
  return blob;
}
function convertServer(item, format, workerUrl) {
  return new Promise((resolve, reject) => {
    const url=workerUrl.replace(/\/$/,'')+'/convert';
    const form=new FormData(); form.append('file',item.file); form.append('format',format);
    form.append('bitrate',$('bitrate').value); form.append('sampleRate',$('sampleRate').value); form.append('channels',$('channels').value);
    form.append('normalize',$('normalize').checked?'true':'false'); form.append('startAt',$('startAt').value||''); form.append('endAt',$('endAt').value||'');
    const xhr=new XMLHttpRequest(); xhr.open('POST',url); xhr.responseType='blob';
    xhr.upload.onprogress=(e)=>{ if(e.lengthComputable){ item.progress=Math.max(1,Math.min(90,Math.round(e.loaded/e.total*90))); render(); } };
    xhr.upload.onload=()=>{ item.progress=95; render(); };
    xhr.onload=async()=>{
      if(xhr.status>=200&&xhr.status<300) return resolve(xhr.response);
      let message=`Audio Worker error (${xhr.status})`;
      try{ const j=JSON.parse(await xhr.response.text()); message=j.error||message; }catch{}
      reject(new Error(message));
    };
    xhr.onerror=()=>reject(new Error('เชื่อมต่อ Audio Worker ไม่ได้ (ตรวจสอบ URL, HTTPS และ CORS)'));
    xhr.ontimeout=()=>reject(new Error('Audio Worker ใช้เวลานานเกินไป'));
    xhr.send(form);
  });
}
async function runConversions() {
  if(state.busy)return; state.busy=true; render();
  const format=$('format').value; const worker=$('workerUrl').value.trim(); const mode=$('mode').value;
  if(mode==='server'&&!worker){ toast('กรุณาใส่ Audio Worker URL ก่อนใช้โหมด Server'); state.busy=false; render(); return; }
  for(const item of state.files.filter(f=>f.status==='Ready'||f.status==='Error')) {
    item.status='Converting'; item.progress=1; item.error=null; render();
    try {
      const useServer=!!worker&&(mode==='server'||(mode==='auto'&&item.file.size>MAX_LOCAL_BYTES));
      if(mode!=='server'&&item.file.size>MAX_LOCAL_BYTES&&!worker) toast('ไฟล์เกิน 50 MB: กำลังลองแปลงในเครื่อง อาจใช้หน่วยความจำสูง');
      item.result=useServer?await convertServer(item,format,worker):await convertLocal(item,format);
      item.outputName=`${safeName(item.file.name)}.${format}`; item.status='Done'; item.progress=100;
      saveHistory(item,format);
    } catch(err) { item.status='Error'; item.error=(err?.message||String(err)||'Conversion failed').slice(0,300); console.error('Conversion failed:',err); }
    render();
  }
  state.current=null; state.busy=false; render();
  const failed=state.files.filter(f=>f.status==='Error').length;
  toast(failed?`แปลงเสร็จ แต่มี ${failed} ไฟล์ที่ไม่สำเร็จ`:'แปลงไฟล์เสร็จแล้ว');
  state.files.filter(f=>f.status==='Done'&&!f.downloaded).forEach((f)=>{ f.downloaded=true; download(f.result,f.outputName); });
}
function download(blob,name) { const a=document.createElement('a');const url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000); }
function saveHistory(item,format) { try { const key='audio-studio-history';const old=JSON.parse(localStorage.getItem(key)||'[]');old.unshift({name:item.file.name,format,size:item.file.size,date:new Date().toISOString()});localStorage.setItem(key,JSON.stringify(old.slice(0,30))); }catch{} }

$('browseBtn').addEventListener('click',e=>{e.stopPropagation();$('fileInput').click();});
$('dropzone').addEventListener('click',e=>{if(e.target.closest('button'))return;$('fileInput').click();});
$('dropzone').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('fileInput').click();}});
$('fileInput').addEventListener('change',e=>{addFiles(e.target.files);e.target.value='';});
$('dropzone').addEventListener('dragover',e=>{e.preventDefault();$('dropzone').classList.add('dragover');});
$('dropzone').addEventListener('dragleave',()=>$('dropzone').classList.remove('dragover'));
$('dropzone').addEventListener('drop',e=>{e.preventDefault();$('dropzone').classList.remove('dragover');addFiles(e.dataTransfer.files);});
$('convertBtn').addEventListener('click',runConversions);
$('zipBtn').addEventListener('click',async()=>{const completed=state.files.filter(f=>f.status==='Done'&&f.result);if(!completed.length)return;const zip=new JSZip();const used=new Set(); completed.forEach(f=>{ let n=f.outputName,i=1; while(used.has(n)) n=f.outputName.replace(/(\.[^.]+)$/,`_${i++}$1`); used.add(n); zip.file(n,f.result); });const blob=await zip.generateAsync({type:'blob'});download(blob,'audio-studio-converted.zip');toast('สร้าง ZIP เรียบร้อยแล้ว');});
$('clearBtn').addEventListener('click',()=>{if(state.busy)return;state.files=[];render();});
$('themeToggle').addEventListener('click',()=>document.body.classList.toggle('light'));
$('year').textContent=new Date().getFullYear();
render();

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const app=express();
const PORT=process.env.PORT||8080;
const MAX_MB=Number(process.env.MAX_FILE_MB||1024);
const TIMEOUT_MS=Number(process.env.FFMPEG_TIMEOUT_SEC||900)*1000;
const MAX_JOBS=Number(process.env.MAX_CONCURRENT||2);
let activeJobs=0;
const ALLOWED_ORIGIN=(process.env.ALLOWED_ORIGIN||'*').split(',').map(s=>s.trim());
const formats=new Set(['mp3','wav','m4a','aac','flac','ogg','opus','aiff','wma','amr','ac3','mp2','caf','webm','mka']);
const muxers={mp3:'mp3',wav:'wav',m4a:'ipod',aac:'adts',flac:'flac',ogg:'ogg',opus:'opus',aiff:'aiff',wma:'asf',amr:'amr',ac3:'ac3',mp2:'mp2',caf:'caf',webm:'webm',mka:'matroska'};
const OPUS_RATES=[8000,12000,16000,24000,48000];
function fixRate(f,sr){if(!sr)return 0;if(['opus','webm','mka'].includes(f))return OPUS_RATES.includes(sr)?sr:(sr<=24000?24000:48000);if(['mp3','mp2','ac3','wma'].includes(f))return Math.min(sr,48000);return sr;}
const encoders={mp3:'libmp3lame',wav:'pcm_s16le',m4a:'aac',aac:'aac',flac:'flac',ogg:'libvorbis',opus:'libopus',aiff:'pcm_s16be',wma:'wmav2',amr:'libopencore_amrnb',ac3:'ac3',mp2:'mp2',caf:'pcm_s16le',webm:'libopus',mka:'libopus'};
app.use(cors({origin:(origin,cb)=>{if(!origin||ALLOWED_ORIGIN.includes('*')||ALLOWED_ORIGIN.includes(origin))return cb(null,true);const e=new Error('Origin not allowed');e.status=403;cb(e);}}));
const uploadDir=await mkdtemp(path.join(tmpdir(),'audio-studio-up-'));
const upload=multer({storage:multer.diskStorage({destination:uploadDir,filename:(_r,_f,cb)=>cb(null,randomUUID())}),limits:{fileSize:MAX_MB*1024*1024}});
app.get('/health',(_req,res)=>res.json({ok:true,service:'audio-studio-worker',maxFileMB:MAX_MB}));
function runFFmpeg(args){return new Promise((resolve,reject)=>{const p=spawn('ffmpeg',args,{stdio:['ignore','ignore','pipe']});let err='';const timer=setTimeout(()=>{p.kill('SIGKILL');reject(new Error('FFmpeg timeout'));},TIMEOUT_MS);p.stderr.on('data',d=>{err+=d.toString();if(err.length>12000)err=err.slice(-12000);});p.on('error',e=>{clearTimeout(timer);reject(e);});p.on('close',code=>{clearTimeout(timer);return code===0?resolve():reject(new Error(err.slice(-1800)||`FFmpeg exited with ${code}`));});});}
app.post('/convert',(req,res,next)=>{if(activeJobs>=MAX_JOBS)return res.status(429).json({error:'เซิร์ฟเวอร์กำลังประมวลผลเต็ม ลองใหม่ภายหลัง'});next();},upload.single('file'),async(req,res)=>{
  if(!req.file)return res.status(400).json({error:'กรุณาเลือกไฟล์'});
  const input=req.file.path;
  const format=String(req.body.format||'mp3').toLowerCase();
  if(!formats.has(format)){await rm(input,{force:true});return res.status(400).json({error:'รูปแบบไฟล์ปลายทางไม่รองรับ'});}
  activeJobs++;
  const dir=await mkdtemp(path.join(tmpdir(),'audio-studio-'));
  const output=path.join(dir,`output.${format}`);
  try{
    const args=['-hide_banner','-loglevel','error','-nostdin','-y','-i',input,'-vn'];
    let sr=Number(req.body.sampleRate);let ch=Number(req.body.channels);
    sr=[22050,44100,48000,96000].includes(sr)?sr:0; ch=[1,2].includes(ch)?ch:0;
    if(format==='amr'){sr=8000;ch=1;}else sr=fixRate(format,sr);
    if(sr)args.push('-ar',String(sr));
    if(ch)args.push('-ac',String(ch));
    if(req.body.normalize==='true')args.push('-af','loudnorm=I=-16:TP=-1.5:LRA=11');
    const start=Number(req.body.startAt);const end=Number(req.body.endAt);
    if(Number.isFinite(start)&&start>0)args.push('-ss',String(start));
    if(Number.isFinite(end)&&end>0&&end>(Number.isFinite(start)&&start>0?start:0))args.push('-t',String(end-(start>0?start:0)));
    const bitrate=String(req.body.bitrate||'Auto');if(['64','96','128','160','192','224','256','320'].includes(bitrate)&&!['wav','flac','aiff','caf','amr'].includes(format))args.push('-b:a',`${bitrate}k`);
    if(format==='mp3')args.push('-id3v2_version','3');
    args.push('-c:a',encoders[format],'-f',muxers[format],output);
    await runFFmpeg(args);
    const {size}=await stat(output);
    res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Disposition',`attachment; filename="converted.${format}"`);res.setHeader('Content-Length',size);
    await new Promise((resolve,reject)=>{const rs=createReadStream(output);rs.on('error',reject);res.on('close',resolve);rs.pipe(res);});
  }catch(error){console.error(error);if(!res.headersSent)res.status(422).json({error:'แปลงไฟล์ไม่สำเร็จ: '+(error.message||'ตรวจสอบ codec และไฟล์ต้นฉบับ')});else res.destroy();}
  finally{activeJobs--;await rm(dir,{recursive:true,force:true}).catch(()=>{});await rm(input,{force:true}).catch(()=>{});}
});
app.use((err,_req,res,_next)=>{if(err instanceof multer.MulterError&&err.code==='LIMIT_FILE_SIZE')return res.status(413).json({error:`ไฟล์ใหญ่เกิน ${MAX_MB} MB`});res.status(err.status||500).json({error:err.message||'Internal server error'});});
app.listen(PORT,()=>console.log(`Audio Studio Worker listening on ${PORT}`));

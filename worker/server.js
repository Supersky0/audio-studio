import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const app=express();
const PORT=process.env.PORT||8080;
const MAX_MB=Number(process.env.MAX_FILE_MB||1024);
const ALLOWED_ORIGIN=(process.env.ALLOWED_ORIGIN||'*').split(',').map(s=>s.trim());
const formats=new Set(['mp3','wav','m4a','aac','flac','ogg','opus','aiff','wma','amr','ac3','mp2','caf','webm','mka']);
const encoders={mp3:'libmp3lame',wav:'pcm_s16le',m4a:'aac',aac:'aac',flac:'flac',ogg:'libvorbis',opus:'libopus',aiff:'pcm_s16be',wma:'wmav2',amr:'libopencore_amrnb',ac3:'ac3',mp2:'mp2',caf:'pcm_s16le',webm:'libopus',mka:'libopus'};
app.use(cors({origin:(origin,cb)=>{if(!origin||ALLOWED_ORIGIN.includes('*')||ALLOWED_ORIGIN.includes(origin))return cb(null,true);cb(new Error('Origin not allowed'));}}));
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:MAX_MB*1024*1024}});
app.get('/health',(_req,res)=>res.json({ok:true,service:'audio-studio-worker',maxFileMB:MAX_MB}));
function runFFmpeg(args){return new Promise((resolve,reject)=>{const p=spawn('ffmpeg',args,{stdio:['ignore','ignore','pipe']});let err='';p.stderr.on('data',d=>{err+=d.toString();if(err.length>12000)err=err.slice(-12000);});p.on('error',reject);p.on('close',code=>code===0?resolve():reject(new Error(err.slice(-1800)||`FFmpeg exited with ${code}`)));});}
app.post('/convert',upload.single('file'),async(req,res)=>{
  if(!req.file)return res.status(400).json({error:'กรุณาเลือกไฟล์'});
  const format=String(req.body.format||'mp3').toLowerCase();
  if(!formats.has(format))return res.status(400).json({error:'รูปแบบไฟล์ปลายทางไม่รองรับ'});
  const dir=await mkdtemp(path.join(tmpdir(),'audio-studio-'));
  const id=randomUUID(); const input=path.join(dir,`input-${id}`); const output=path.join(dir,`output.${format}`);
  try{
    const {writeFile}=await import('node:fs/promises'); await writeFile(input,req.file.buffer);
    const args=['-hide_banner','-loglevel','error','-y','-i',input,'-vn'];
    const sr=Number(req.body.sampleRate);if([22050,44100,48000,96000].includes(sr))args.push('-ar',String(sr));
    const ch=Number(req.body.channels);if([1,2].includes(ch))args.push('-ac',String(ch));
    if(req.body.normalize==='true')args.push('-af','loudnorm=I=-16:TP=-1.5:LRA=11');
    const start=Number(req.body.startAt);const end=Number(req.body.endAt);
    if(Number.isFinite(start)&&start>0)args.push('-ss',String(start));
    if(Number.isFinite(end)&&end>start)args.push('-t',String(end-start));
    const bitrate=String(req.body.bitrate||'Auto');if(bitrate!=='Auto'&&['64','96','128','160','192','224','256','320'].includes(bitrate)&&!['wav','flac','aiff','caf'].includes(format))args.push('-b:a',`${bitrate}k`);
    if(format==='mp3')args.push('-id3v2_version','3');
    args.push('-c:a',encoders[format],'-f',format==='m4a'?'ipod':format,output);
    await runFFmpeg(args);
    const data=await readFile(output);res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Disposition',`attachment; filename="converted.${format}"`);res.setHeader('Content-Length',data.length);res.send(data);
  }catch(error){console.error(error);if(!res.headersSent)res.status(422).json({error:'แปลงไฟล์ไม่สำเร็จ: '+(error.message||'ตรวจสอบ codec และไฟล์ต้นฉบับ')});}
  finally{await rm(dir,{recursive:true,force:true}).catch(()=>{});}
});
app.use((err,_req,res,_next)=>{if(err instanceof multer.MulterError&&err.code==='LIMIT_FILE_SIZE')return res.status(413).json({error:`ไฟล์ใหญ่เกิน ${MAX_MB} MB`});res.status(500).json({error:err.message||'Internal server error'});});
app.listen(PORT,()=>console.log(`Audio Studio Worker listening on ${PORT}`));

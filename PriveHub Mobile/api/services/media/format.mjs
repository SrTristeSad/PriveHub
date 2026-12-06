// Header recognition only. Full decoding, malware scanning and content review are separate controls.
export const MIME_TYPES=['image/jpeg','image/png','image/webp','video/mp4','video/webm'];
export function detectMime(b){
  if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
  if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')return 'image/webp';
  if(b.length>=16&&b.toString('ascii',4,8)==='ftyp'&&b.readUInt32BE(0)>=16&&['isom','iso2','mp41','mp42','avc1','M4V ','dash','iso5','iso6'].includes(b.toString('ascii',8,12)))return 'video/mp4';
  if(b.length>=16&&b.subarray(0,4).equals(Buffer.from([26,69,223,163]))&&b.subarray(0,4096).includes(Buffer.from([0x42,0x82,0x84,0x77,0x65,0x62,0x6d])))return 'video/webm';
  return null;
}
export function byteRange(value,size){
  if(!Number.isSafeInteger(size)||size<1)return null;
  if(value===undefined)return {start:0,end:size-1,partial:false};
  if(typeof value!=='string')return null;
  const m=/^bytes=(\d{0,16})-(\d{0,16})$/.exec(value);
  if(!m||(!m[1]&&!m[2]))return null;
  if(!m[1]){const n=Number(m[2]);if(!Number.isSafeInteger(n)||n<1)return null;return {start:Math.max(0,size-n),end:size-1,partial:true};}
  const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),size-1):size-1;
  if(!Number.isSafeInteger(start)||m[2]&&!Number.isSafeInteger(Number(m[2]))||start>=size||end<start)return null;
  return {start,end,partial:true};
}

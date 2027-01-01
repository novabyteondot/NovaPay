import http from 'node:http';
import { createHash,randomBytes,timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { config } from './config.mjs';
import { openStore } from './store.mjs';
import { ASSETS,paymentURL,rpcCall,findConfirmedPayment } from './payment.mjs';

const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const hash=s=>createHash('sha256').update(s).digest();
const expires=8*60*60*1000;
const idPattern=/^[a-f0-9]{32}$/;
const securityHeaders={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
function json(res,status,data,extra={}){res.writeHead(status,{...securityHeaders,'Content-Type':'application/json; charset=utf-8',...extra});res.end(JSON.stringify(data));}
function error(res,status,message){json(res,status,{error:message});}
async function body(req){
  if(!req.headers['content-type']?.startsWith('application/json'))throw Error('Expected JSON.');
  const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>8192)throw Error('Request too large.');chunks.push(c);}
  const data=JSON.parse(Buffer.concat(chunks).toString());if(!data||Array.isArray(data)||typeof data!=='object')throw Error('Invalid JSON.');return data;
}
function cookieToken(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('novapay_session='))?.slice(16)||'';}
function safeInvoice(i,cfg){
  const data={id:i.id,title:i.title,amount_cents:i.amount_cents,mode:i.mode,network:i.network,status:i.status,created_at:i.created_at,due:i.due,paid_at:i.paid_at,signature:i.mode==='demo'?null:i.signature,recipient:i.mode==='demo'?null:i.recipient,label:cfg.label};
  if(i.status==='pending'&&i.mode!=='demo')data.payment_url=paymentURL(i,cfg.label);
  return data;
}
export function makeServer(cfg,{store=openStore(cfg.dbPath),rpc=(m,p)=>rpcCall(cfg.rpcUrl,m,p)}={}){
  const sessions=new Map(),loginAttempts=new Map(),checks=new Map();
  function authorized(req){if(cfg.mode==='demo'&&!cfg.adminSecret)return true;const key=hash(cookieToken(req)).toString('hex');const until=sessions.get(key);if(until&&until>Date.now())return true;sessions.delete(key);return false;}
  function sameOrigin(req){return req.headers.origin===cfg.publicOrigin||(!req.headers.origin&&req.headers['sec-fetch-site']==='same-origin');}
  function limited(map,key,seconds,max){const now=Date.now(),old=map.get(key);if(map.size>10000){for(const [k,v] of map)if(v.until<now)map.delete(k);if(map.size>10000&&!map.has(key))return true;}if(!old||old.until<now){map.set(key,{count:1,until:now+seconds*1000});return false;}old.count++;return old.count>max;}
  const server=http.createServer(async(req,res)=>{
    try{
      const path=new URL(req.url,'http://localhost').pathname,method=req.method;
      const isAPI=path.startsWith('/api/');
      if(!['GET','POST'].includes(method))return error(res,405,'Method not allowed.');
      if(method==='POST'&&!sameOrigin(req))return error(res,403,'Cross-origin requests not allowed.');
      if(path==='/api/config'&&method==='GET')return json(res,200,{mode:cfg.mode,network:cfg.network,label:cfg.label,authenticated:authorized(req)});
      if(path==='/api/login'&&method==='POST'){
        if(!cfg.adminSecret)return error(res,400,'No password configured for this local demo.');
        if(limited(loginAttempts,req.socket.remoteAddress||'local',60,8))return error(res,429,'Too many login attempts. Try again later.');
        const {password}=await body(req);if(typeof password!=='string'||password.length>1024||!timingSafeEqual(hash(password),hash(cfg.adminSecret)))return error(res,401,'Incorrect password.');
        const token=randomBytes(32).toString('base64url');for(const [k,v] of sessions)if(v<Date.now())sessions.delete(k);
        if(sessions.size>=1000)return error(res,503,'Session capacity reached.');
        sessions.set(hash(token).toString('hex'),Date.now()+expires);
        return json(res,200,{ok:true},{'Set-Cookie':'novapay_session='+token+'; Path=/; Max-Age=28800; HttpOnly; SameSite=Strict'+(cfg.secureCookie?'; Secure':'')});
      }
      if(path==='/api/logout'&&method==='POST'){sessions.delete(hash(cookieToken(req)).toString('hex'));return json(res,200,{ok:true},{'Set-Cookie':'novapay_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict'+(cfg.secureCookie?'; Secure':'')});}
      if(path==='/api/admin/invoices'){
        if(!authorized(req))return error(res,401,'Sign in to your merchant dashboard.');
        if(method==='GET')return json(res,200,{invoices:store.all(cfg.mode).map(i=>({...safeInvoice(i,cfg),client:i.client}))});
        let i;try{i=store.create(await body(req),cfg);}catch(e){return error(res,400,e.message.includes('SQLite')?'Could not create invoice.':e.message);}
        return json(res,201,{invoice:{...safeInvoice(i,cfg),client:i.client}});
      }
      const m=path.match(/^\/api\/invoice\/([a-f0-9]{32})(?:\/(qr|check|simulate))?$/);
      if(m){
        const [,id,operation]=m;const i=store.get(id,cfg.mode);if(!i)return error(res,404,'Invoice not found.');
        if(!operation&&method==='GET')return json(res,200,{invoice:safeInvoice(i,cfg)});
        if(operation==='qr'&&method==='GET'){
          if(i.mode==='demo'||i.status!=='pending')return error(res,404,'No active crypto payment request.');
          const image=await QRCode.toBuffer(paymentURL(i,cfg.label),{width:340,margin:2,errorCorrectionLevel:'M'});
          res.writeHead(200,{...securityHeaders,'Content-Type':'image/png'});return res.end(image);
        }
        if(operation==='simulate'&&method==='POST'){
          if(cfg.mode!=='demo')return error(res,404,'Unavailable outside demo mode.');
          store.settle(i.id,cfg.mode,'demo-'+i.id);
          return json(res,200,{invoice:safeInvoice(store.get(id,cfg.mode),cfg)});
        }
        if(operation==='check'&&method==='POST'){
          if(i.mode==='demo'||i.status==='paid')return json(res,200,{invoice:safeInvoice(i,cfg)});
          if(limited(checks,id,12,1))return error(res,429,'Wait a moment before checking again.');
          let signature;try{signature=await findConfirmedPayment(i,rpc,sig=>store.seen(sig));}catch{return error(res,503,'Network verification is temporarily unavailable. Your invoice remains pending.');}
          if(signature)store.settle(id,cfg.mode,signature);
          return json(res,200,{invoice:safeInvoice(store.get(id,cfg.mode),cfg)});
        }
        return error(res,405,'Method not allowed.');
      }
      if(isAPI)return error(res,404,'Not found.');
      if(method!=='GET')return error(res,405,'Method not allowed.');
      const staticMap={'/app.js':['app.js','text/javascript; charset=utf-8'],'/styles.css':['styles.css','text/css; charset=utf-8']};
      const asset=staticMap[path]||(path==='/'||(/^\/pay\//.test(path)&&idPattern.test(path.slice(5)))?['index.html','text/html; charset=utf-8']:null);
      if(!asset)return error(res,404,'Not found.');
      const data=await readFile(publicDir+asset[0]);res.writeHead(200,{...securityHeaders,'Content-Type':asset[1]});res.end(data);
    }catch(err){if(!res.headersSent)error(res,500,'Request failed safely. Try again later.');else res.end();}
  });
  server.on('close',()=>store.close());return server;
}
async function main(){
  const cfg=config();
  if(cfg.mode!=='demo'){
    const asset=ASSETS[cfg.mode];const genesis=await rpcCall(cfg.rpcUrl,'getGenesisHash');
    if(typeof genesis!=='string'||(asset.genesis?genesis!==asset.genesis:!genesis.startsWith(asset.genesisPrefix)))throw Error('RPC network mismatch. Refusing to start.');
  }
  const server=makeServer(cfg);
  server.listen(cfg.port,cfg.host,()=>console.log('NovaPay '+cfg.mode+' listening on '+cfg.host+':'+server.address().port));
  for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>server.close(()=>process.exit(0)));
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main().catch(e=>{console.error('Startup refused:',e.message);process.exitCode=1;});

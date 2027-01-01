import { createClient } from "npm:@supabase/supabase-js@2.95.0";
const alphabet="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const assets={devnet:{mint:"4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",rpc:"https://api.devnet.solana.com",genesis:"EtWTRABZaYq6iMfeYKouRu166VU2xqa1"},live:{mint:"EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",rpc:"https://api.mainnet-beta.solana.com",genesis:"5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"}};
const env=(name:string)=>Deno.env.get(name)||"";
const mode=env("NOVAPAY_MODE")||"demo";
const asset=mode==="devnet"?assets.devnet:mode==="live"?assets.live:null;
const label=(env("NOVAPAY_MERCHANT_NAME")||"NovaByte Studio").slice(0,80);
const origin=env("NOVAPAY_FRONTEND_ORIGIN");
const buyerOrigin="https://novabyteondot.github.io";
const projectUrl=env("SUPABASE_URL");
function defaultKey(name:string,legacy:string){
  try{return JSON.parse(env(name)||"{}").default||env(legacy);}catch{return env(legacy);}
}
const secret=defaultKey("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
const publishable=defaultKey("SUPABASE_PUBLISHABLE_KEYS","SUPABASE_ANON_KEY");
const admin=secret&&projectUrl?createClient(projectUrl,secret,{auth:{persistSession:false,autoRefreshToken:false}}):null;
const auth=publishable&&projectUrl?createClient(projectUrl,publishable,{auth:{persistSession:false,autoRefreshToken:false}}):null;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function base58(bytes:Uint8Array){let n=0n;for(const b of bytes)n=n*256n+BigInt(b);let s="";while(n){s=alphabet[Number(n%58n)]+s;n/=58n;}for(const b of bytes){if(b!==0)break;s="1"+s;}return s;}
function address(s:string|null){if(!s||s.length<32||s.length>44)return false;let n=0n;for(const c of s){const i=alphabet.indexOf(c);if(i<0)return false;n=n*58n+BigInt(i);}const nz=n!==0n;let len=0;while(n){len++;n>>=8n;}for(const c of s){if(c!=="1")break;len++;}return nz&&len===32;}
function ref(){return base58(crypto.getRandomValues(new Uint8Array(32)));}
function validConfig(){return (mode==="demo"||!!asset)&&(mode!=="live"||env("NOVAPAY_ALLOW_MAINNET")==="true");}
function cents(value:unknown){if(typeof value!=="string"||!/^\d{1,6}(\.\d{1,2})?$/.test(value))return null;const [a,b=""]=value.split(".");const n=Number(a)*100+Number(b.padEnd(2,"0"));return n>=1&&n<=10000000?n:null;}
type Row={id:string,owner_id:string,title:string,client:string,amount_cents:number,mode:string,recipient:string|null,mint:string|null,reference:string,created_at:string,due:string|null,status:"pending"|"paid",signature:string|null,paid_at:string|null,last_checked_at:string|null};
function safe(i:Row,merchant=false){return {id:i.id,title:i.title,...(merchant?{client:i.client}:{}),amount_cents:i.amount_cents,mode:i.mode,network:i.mode==="live"?"mainnet-beta":i.mode==="devnet"?"devnet":"simulation",status:i.status,created_at:i.created_at,due:i.due,signature:i.mode==="demo"?null:i.signature,paid_at:i.paid_at,recipient:i.recipient,label,...(i.status==="pending"&&i.mode!=="demo"?{payment_url:"solana:"+i.recipient+"?"+new URLSearchParams({amount:(i.amount_cents/100).toFixed(2),"spl-token":i.mint!,reference:i.reference,label,message:"Invoice "+i.id})}:{})};}
async function rpc(method:string,params:unknown[]=[]){if(!asset)throw Error("No chain configured");const endpoint=env("NOVAPAY_RPC_URL")||asset.rpc;if(new URL(endpoint).protocol!=="https:")throw Error("Invalid RPC");const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("RPC unavailable");const j=await r.json();if(j.error||!("result"in j))throw Error("RPC unavailable");return j.result;}
function balance(b:any[],i:Row):bigint|null{if(!Array.isArray(b))return null;let n=0n;for(const t of b){if(t.owner===i.recipient&&t.mint===i.mint){if(t.uiTokenAmount?.decimals!==6||!/^\d+$/.test(t.uiTokenAmount?.amount??""))return null;n+=BigInt(t.uiTokenAmount.amount);}}return n;}
function verifies(tx:any,i:Row,sig:string){if(!tx?.meta||tx.meta.err!==null||tx.transaction?.signatures?.[0]!==sig||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<Math.floor(Date.parse(i.created_at)/1000))return false;const keys=tx.transaction?.message?.accountKeys;if(!Array.isArray(keys)||!keys.some((k:any)=>k.pubkey===i.reference&&k.signer===false&&k.writable===false))return false;const before=balance(tx.meta.preTokenBalances,i),after=balance(tx.meta.postTokenBalances,i),want=BigInt(i.amount_cents)*10000n;if(before===null||after===null||after-before!==want)return false;const targets=new Set(tx.meta.postTokenBalances.filter((t:any)=>t.owner===i.recipient&&t.mint===i.mint).map((t:any)=>keys[t.accountIndex]?.pubkey));return (tx.transaction.message.instructions||[]).some((ix:any)=>{const p=ix.parsed,info=p?.info,a=info?.tokenAmount?.amount??info?.amount;return ix.programId==="TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"&&["transfer","transferChecked"].includes(p?.type)&&targets.has(info?.destination)&&(!info?.mint||info.mint===i.mint)&&typeof a==="string"&&/^\d+$/.test(a)&&BigInt(a)===want;});}
async function owner(req:Request){if(!auth||!admin)return null;const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];if(!token||token.length>8192)return null;const {data,error}=await auth.auth.getUser(token);if(error||!data.user?.email_confirmed_at)return null;const {data:merchant,error:err}=await admin.from("novapay_merchants").select("user_id").eq("user_id",data.user.id).maybeSingle();return !err&&merchant?data.user.id:null;}
async function get(id:string){const {data,error}=await admin!.from("novapay_invoices").select("*").eq("id",id).eq("mode",mode).maybeSingle();if(error)throw Error("Database unavailable");return data as Row|null;}
async function settle(i:Row,sig:string){const {error}=await admin!.from("novapay_invoices").update({status:"paid",signature:sig,paid_at:new Date().toISOString()}).eq("id",i.id).eq("mode",mode).eq("status","pending");if(error&&error.code!=="23505")throw Error("Database unavailable");return get(i.id);}
Deno.serve(async(req:Request)=>{
  const path=new URL(req.url).pathname.replace(/^.*\/novapay(?=\/|$)/,"").replace(/\/$/,"")||"/";
  const requestOrigin=req.headers.get("origin");
  const isBuyerPath=/^\/invoice\/[0-9a-f-]+(?:\/(check|simulate))?$/i.test(path);
  const allow=!!requestOrigin&&((origin&&requestOrigin===origin)||(requestOrigin===buyerOrigin&&isBuyerPath));
  const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin",...(allow?{"Access-Control-Allow-Origin":requestOrigin!,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type"}:{})};
  const res=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers});
  try{
    if(req.method==="OPTIONS")return new Response(null,{status:allow?204:403,headers});
    if(req.headers.get("origin")&&!allow)return res(403,{error:"Origin not allowed"});
    if(!validConfig()||!admin||!auth)return res(503,{error:"Backend not configured"});
    if((path==="/"||path==="/health")&&req.method==="GET"){
      const {error}=await admin.from("novapay_invoices").select("id",{count:"exact",head:true}).limit(1);
      return res(error?503:200,{service:"NovaPay",mode,database:error?"unavailable":"ready",realPayments:mode==="live"});
    }
    if(path==="/admin/wallet"){
      const merchant=await owner(req);if(!merchant)return res(401,{error:"Merchant sign-in required"});
      if(req.method==="GET"){
        const {data,error}=await admin.from("novapay_merchants").select("wallet_address").eq("user_id",merchant).single();
        if(error)throw Error("Database unavailable");return res(200,{wallet_address:data.wallet_address});
      }
      if(req.method==="POST"){
        const raw=await req.text();if(raw.length>1024)return res(413,{error:"Request too large"});let input;try{input=JSON.parse(raw)}catch{return res(400,{error:"Invalid JSON"})}
        const wallet=typeof input.wallet_address==="string"?input.wallet_address.trim():null;
        if(!address(wallet))return res(400,{error:"Enter a valid public Solana address"});
        const {data,error}=await admin.from("novapay_merchants").update({wallet_address:wallet}).eq("user_id",merchant).select("wallet_address").single();
        if(error)throw Error("Could not save wallet");return res(200,{wallet_address:data.wallet_address});
      }
    }
    if(path==="/admin/invoices"){
      const merchant=await owner(req);if(!merchant)return res(401,{error:"Merchant sign-in required"});
      if(req.method==="GET"){const {data,error}=await admin.from("novapay_invoices").select("*").eq("owner_id",merchant).eq("mode",mode).order("created_at",{ascending:false}).limit(100);if(error)throw Error("Database unavailable");return res(200,{invoices:(data as Row[]).map(x=>safe(x,true))});}
      if(req.method==="POST"){
        const raw=await req.text();if(raw.length>4096)return res(413,{error:"Request too large"});let input;try{input=JSON.parse(raw);}catch{return res(400,{error:"Invalid JSON"});}
        const title=typeof input?.title==="string"?input.title.trim():"",client=typeof input?.client==="string"?input.client.trim():"",amount=cents(input?.amount),due=input?.due||null;
        if(!title||title.length>90||client.length>80||amount===null||(due!==null&&(typeof due!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(due))))return res(400,{error:"Invalid invoice fields"});
        const {data:profile,error:profileError}=await admin.from("novapay_merchants").select("wallet_address").eq("user_id",merchant).single();
        if(profileError)throw Error("Database unavailable");
        if(!address(profile.wallet_address))return res(400,{error:"Save your receiving Solana address in Settings first"});
        // Only the authenticated merchant's Saved address is used; existing invoices keep their original recipient.
        const recipient=asset?profile.wallet_address:null;
        const {data,error}=await admin.from("novapay_invoices").insert({owner_id:merchant,title,client,amount_cents:amount,due,mode,recipient,mint:asset?.mint||null,reference:ref()}).select().single();
        if(error)throw Error("Could not create invoice");return res(201,{invoice:safe(data as Row,true)});
      }
    }
    const match=path.match(/^\/invoice\/([0-9a-f-]+)(?:\/(check|simulate))?$/i);
    if(match&&uuid.test(match[1])){
      const i=await get(match[1]);if(!i)return res(404,{error:"Invoice not found"});
      if(!match[2]&&req.method==="GET")return res(200,{invoice:safe(i)});
      if(match[2]==="simulate"&&req.method==="POST"&&mode==="demo"){return res(200,{invoice:safe(i.status==="paid"?i:(await settle(i,"demo-"+i.id))!)});}
      if(match[2]==="check"&&req.method==="POST"){
        if(i.status==="paid"||mode==="demo")return res(200,{invoice:safe(i)});
        const now=new Date().toISOString(),cutoff=new Date(Date.now()-15000).toISOString();
        const {data:claim,error}=await admin.from("novapay_invoices").update({last_checked_at:now}).eq("id",i.id).eq("status","pending").or("last_checked_at.is.null,last_checked_at.lt."+cutoff).select("id").maybeSingle();
        if(error)throw Error("Database unavailable");if(!claim)return res(429,{error:"Wait before checking again"});
        if(!asset)throw Error("Network unavailable");
        const genesis=await rpc("getGenesisHash");if(typeof genesis!=="string"||!genesis.startsWith(asset.genesis)||mode==="live"&&genesis!==asset.genesis)throw Error("RPC network mismatch");
        const list=await rpc("getSignaturesForAddress",[i.reference,{commitment:"finalized",limit:20}]);
        for(const candidate of list||[]){if(candidate.err!==null||candidate.confirmationStatus!=="finalized"||typeof candidate.signature!=="string")continue;const tx=await rpc("getTransaction",[candidate.signature,{encoding:"jsonParsed",commitment:"finalized",maxSupportedTransactionVersion:0}]);if(verifies(tx,i,candidate.signature)){const final=await settle(i,candidate.signature);if(final?.status==="paid")return res(200,{invoice:safe(final)});}}
        return res(200,{invoice:safe((await get(i.id))!)});
      }
    }
    return res(404,{error:"Route not found"});
  }catch{return res(503,{error:"Request failed safely; no unverified payment was recorded"});}
});

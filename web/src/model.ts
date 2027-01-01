export type Chain = 'Solana' | 'Base' | 'Ethereum';
export type Mode = 'demo' | 'devnet' | 'live';
export type Invoice = {id:string;title:string;client?:string;amount:number;chain:Chain;due:string;created:string;status:'pending'|'paid';method?:string;paidAt?:string;cloud?:boolean;mode?:Mode;network?:string;recipient?:string;signature?:string;payment_url?:string;label?:string};
export type CloudInvoice = {id:string;title:string;client?:string;amount_cents:number;due?:string;created_at:string;status:'pending'|'paid';paid_at?:string;mode:Mode;network:string;recipient?:string;signature?:string;payment_url?:string;label?:string};
export type Health = {mode:Mode;database:string;realPayments:boolean};
export const key='novapay.sandbox.v1';
export const initial:Invoice[]=[
{id:'NP-1043',title:'Website development',client:'Studio North',amount:15000,chain:'Solana',due:'2027-01-09',created:'2027-01-01',status:'pending'},
{id:'NP-1042',title:'Brand identity package',client:'Oak & Co.',amount:48000,chain:'Solana',due:'2026-12-29',created:'2026-12-24',status:'paid',method:'Crypto',paidAt:'2026-12-28T14:28:00Z'},
{id:'NP-1041',title:'API integration',client:'Apex Labs',amount:75000,chain:'Base',due:'2026-12-31',created:'2026-12-22',status:'pending'},
{id:'NP-1040',title:'Mobile app prototype',client:'Cedar Digital',amount:120000,chain:'Solana',created:'2026-12-20',due:'2026-12-26',status:'paid',method:'Card',paidAt:'2026-12-26T12:10:00Z'},
{id:'NP-1039',title:'Landing page redesign',client:'Sable Agency',amount:32000,chain:'Ethereum',created:'2026-12-18',due:'2026-12-22',status:'paid',method:'Crypto',paidAt:'2026-12-22T11:35:00Z'}];
export const money=(n:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
export const isoDate=(d:Date)=>d.toISOString().slice(0,10);
export const day=(s:string)=>s?new Date(s+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'Not specified';
export const chains:Chain[]=['Solana','Base','Ethereum'];
export function readLocal():Invoice[]{try{const records=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(records))return records;}catch{}return structuredClone(initial)}
export function encodeInvoice(r:Invoice){return encodeURIComponent(JSON.stringify({id:r.id,title:r.title,amount:r.amount,chain:r.chain,due:r.due,created:r.created}))}
export function decodeInvoice(hash:string,records:Invoice[]):Invoice|null{try{const v=JSON.parse(decodeURIComponent(hash.slice(5)));if(typeof v.id!=='string'||!/^NP-[A-Za-z0-9-]{1,50}$/.test(v.id)||typeof v.title!=='string'||!v.title.trim()||v.title.length>90||!Number.isSafeInteger(v.amount)||v.amount<1||v.amount>10000000||!chains.includes(v.chain))return null;return records.find(r=>r.id===v.id)||{id:v.id,title:v.title,amount:v.amount,chain:v.chain,due:/^\d{4}-\d{2}-\d{2}$/.test(v.due||'')?v.due:'',created:'',status:'pending'}}catch{return null}}
export const buyerBase='https://novabyteondot.github.io/NovaPay/';
export function invoiceLink(r:Invoice){return buyerBase+(r.cloud?'#invoice='+r.id:'#pay='+encodeInvoice(r))}
export function validWallet(s:string){const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';if(s.length<32||s.length>44)return false;let n=0n;for(const c of s){const i=alphabet.indexOf(c);if(i<0)return false;n=n*58n+BigInt(i)}let bytes=0;const nonzero=n!==0n;while(n){n>>=8n;bytes++}for(const c of s){if(c!=='1')break;bytes++}return nonzero&&bytes===32}
export function cloudRow(i:CloudInvoice):Invoice{return {id:i.id,title:i.title,client:i.client||'',amount:i.amount_cents,chain:'Solana',due:i.due||'',created:isoDate(new Date(i.created_at)),status:i.status,paidAt:i.paid_at,method:i.mode==='demo'?'Backend simulation':'USDC',cloud:true,mode:i.mode,network:i.network,recipient:i.recipient,signature:i.signature,payment_url:i.payment_url,label:i.label}}

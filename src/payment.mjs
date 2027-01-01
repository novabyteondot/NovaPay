import { randomBytes } from 'node:crypto';

const ALPHABET='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export const ASSETS=Object.freeze({
  devnet:{network:'devnet',mint:'4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',endpoint:'https://api.devnet.solana.com',genesisPrefix:'EtWTRABZaYq6iMfeYKouRu166VU2xqa1'},
  live:{network:'mainnet-beta',mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',endpoint:'https://api.mainnet-beta.solana.com',genesis:'5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'}
});
export function base58(bytes){
  let number=0n; for(const b of bytes)number=(number<<8n)+BigInt(b);
  let str=''; while(number){str=ALPHABET[Number(number%58n)]+str;number/=58n;}
  for(const b of bytes){if(b!==0)break;str='1'+str;}return str;
}
export function isAddress(value){
  if(typeof value!=='string'||value.length<32||value.length>44)return false;
  let n=0n; for(const ch of value){const i=ALPHABET.indexOf(ch);if(i<0)return false;n=n*58n+BigInt(i);}
  let bytes=0; const nonzero=n!==0n;while(n){bytes++;n>>=8n;}for(const ch of value){if(ch!=='1')break;bytes++;}return nonzero&&bytes===32;
}
export function reference(){return base58(randomBytes(32));}
export function amountCents(value){
  if(typeof value!=='string'||!/^\d{1,6}(\.\d{1,2})?$/.test(value))throw Error('Enter a valid amount with at most two decimal places.');
  const [whole,decimal='']=value.split('.');const cents=Number(whole)*100+Number(decimal.padEnd(2,'0'));
  if(cents<1||cents>10000000)throw Error('Amount must be between 0.01 and 100,000 USDC.');return cents;
}
export function amountText(cents){return (cents/100).toFixed(2);}
export function paymentURL(invoice,label){
  if(!isAddress(invoice.recipient)||!isAddress(invoice.reference)||!isAddress(invoice.mint)||!Number.isSafeInteger(invoice.amount_cents)||invoice.amount_cents<1)throw Error('Invalid payment configuration');
  return 'solana:'+invoice.recipient+'?'+new URLSearchParams({amount:amountText(invoice.amount_cents),'spl-token':invoice.mint,reference:invoice.reference,label,message:'Invoice '+invoice.id});
}
function totalOwned(balances,owner,mint){
  if(!Array.isArray(balances))return null;
  let sum=0n;for(const b of balances){if(b.owner===owner&&b.mint===mint){
    if(b.uiTokenAmount?.decimals!==6||!/^[0-9]+$/.test(b.uiTokenAmount?.amount??''))return null;
    sum+=BigInt(b.uiTokenAmount.amount);
  }}return sum;
}
// Verify finalized RPC data independently of the browser. This verifier never signs or sends a transaction.
export function verifyTransaction(tx,invoice,signature){
  if(!tx||!tx.meta||tx.meta.err!==null||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<Math.floor(invoice.created_at/1000))return false;
  if(tx.transaction?.signatures?.[0]!==signature)return false;
  const keys=tx.transaction?.message?.accountKeys;
  if(!Array.isArray(keys)||!keys.some(k=>k.pubkey===invoice.reference&&k.signer===false&&k.writable===false))return false;
  const before=totalOwned(tx.meta.preTokenBalances,invoice.recipient,invoice.mint);
  const after=totalOwned(tx.meta.postTokenBalances,invoice.recipient,invoice.mint);
  if(before===null||after===null||after-before!==BigInt(invoice.amount_cents)*10000n)return false;
  // Demand an explicit SPL transfer to an account belonging to the expected merchant and mint.
  const recipients=new Set(tx.meta.postTokenBalances.filter(b=>b.owner===invoice.recipient&&b.mint===invoice.mint).map(b=>keys[b.accountIndex]?.pubkey).filter(Boolean));
  const instructions=tx.transaction.message.instructions??[];
  const expected=BigInt(invoice.amount_cents)*10000n;
  return instructions.some(ix=>{
    if(ix.programId!=='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'||!['transfer','transferChecked'].includes(ix.parsed?.type))return false;
    const info=ix.parsed?.info;
    if(!recipients.has(info?.destination)|| (info.mint&&info.mint!==invoice.mint))return false;
    const amount=info.tokenAmount?.amount??info.amount;
    return typeof amount==='string'&&/^\d+$/.test(amount)&&BigInt(amount)===expected;
  });
}
export async function rpcCall(endpoint,method,params=[]){
  const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('RPC unavailable');
  const data=await r.json();if(data.error||!('result'in data))throw Error('RPC unavailable');return data.result;
}
export async function findConfirmedPayment(invoice,rpc,seen){
  const candidates=await rpc('getSignaturesForAddress',[invoice.reference,{commitment:'finalized',limit:20}]);
  for(const c of candidates??[]){
    if(c.err!==null||typeof c.signature!=='string'||c.confirmationStatus!=='finalized'||seen(c.signature))continue;
    const tx=await rpc('getTransaction',[c.signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:0}]);
    if(verifyTransaction(tx,invoice,c.signature))return c.signature;
  }
  return null;
}

import { ASSETS,isAddress } from './payment.mjs';
export function config(env=process.env){
  const mode=env.PAYMENTS_MODE||'demo';if(!['demo','devnet','live'].includes(mode))throw Error('PAYMENTS_MODE must be demo, devnet, or live.');
  const port=Number(env.PORT||3000),host=env.HOST||'127.0.0.1';
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid PORT.');
  const adminSecret=env.ADMIN_PASSWORD||'';
  const publicOrigin=env.PUBLIC_ORIGIN||('http://localhost:'+port);
  let address;try{address=new URL(publicOrigin);}catch{throw Error('Invalid PUBLIC_ORIGIN.')}
  if(address.origin!==publicOrigin||!['https:','http:'].includes(address.protocol))throw Error('PUBLIC_ORIGIN must be an origin without paths.');
  const network=ASSETS[mode];
  if(mode!=='demo'){
    if(adminSecret.length<24)throw Error('Set a strong, unique ADMIN_PASSWORD (24+ characters).');
    if(!isAddress(env.SOLANA_RECIPIENT))throw Error('Set SOLANA_RECIPIENT to your own public Solana wallet address.');
    if(env.SOLANA_NETWORK&&env.SOLANA_NETWORK!==network.network)throw Error('SOLANA_NETWORK conflicts with PAYMENTS_MODE.');
  }
  if(mode==='live'){
    if(env.ALLOW_MAINNET_PAYMENTS!=='true')throw Error('Mainnet is disabled until explicitly enabled after review.');
    if(address.protocol!=='https:')throw Error('Live checkout requires an HTTPS PUBLIC_ORIGIN.');
  }
  if(mode==='demo'&&!adminSecret&&!['127.0.0.1','localhost','::1'].includes(host))throw Error('Set ADMIN_PASSWORD before exposing the demo beyond localhost.');
  const rpcUrl=env.SOLANA_RPC_URL||network?.endpoint;
  if(network&&new URL(rpcUrl).protocol!=='https:')throw Error('SOLANA_RPC_URL must use HTTPS.');
  return {mode,host,port,publicOrigin,secureCookie:address.protocol==='https:',adminSecret,recipient:env.SOLANA_RECIPIENT||null,network:network?.network||'simulation',mint:network?.mint||null,rpcUrl,dbPath:env.DATABASE_PATH||'./data/novapay-'+mode+'.sqlite',label:(env.MERCHANT_NAME||'NovaByte Studio').slice(0,80)};
}

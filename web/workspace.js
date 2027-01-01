'use strict';
// This is the frontend's public, RLS-limited key, never a service-role credential.
const NP_URL='https://wasddiaiasnofqnnvvyx.supabase.co';
const NP_KEY='sb_publishable_xUtkRQQhuiowbnGq-dxgKQ_88LyDt4W';
const NP_API=NP_URL+'/functions/v1/novapay';
let cloudSession=null,serverHealth=null,cloudBusy=false,localRecords=records;
const localDash=renderDash,localCheckout=renderCheckout,localContent=checkoutContent,localLink=linkFor,localOpen=openInvoice,localRoute=route,localPay=markPaid,localReceipt=downloadReceipt;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function requestCloud(path,options={}){
 const response=await fetch(NP_API+path,{...options,headers:{apikey:NP_KEY,...(cloudSession?{Authorization:'Bearer '+cloudSession}:{}),...(options.body?{'Content-Type':'application/json'}:{}),...(options.headers||{})}});
 const json=await response.json();
 if(!response.ok)throw new Error(json.error||'Backend request failed');
 return json;
}
function cloudRow(i){return {id:i.id,title:i.title,client:i.client||'',amount:i.amount_cents,chain:'Solana',due:i.due||'',created:new Date(i.created_at).toISOString().slice(0,10),status:i.status,paidAt:i.paid_at,method:i.mode==='demo'?'Backend simulation':'USDC',cloud:true,mode:i.mode,network:i.network,recipient:i.recipient,signature:i.signature,payment_url:i.payment_url,label:i.label}}
async function syncCloud(){const r=await requestCloud('/admin/invoices');records=r.invoices.map(cloudRow)}
renderDash=function(){
 localDash();
 const bar=$('.topright');
 if(bar){const b=document.createElement('button');b.type='button';b.className='btn secondary tiny workspace-connect';b.dataset.action=cloudSession?'disconnectworkspace':'connectworkspace';b.textContent=cloudSession?'Disconnect workspace':'Connect workspace';bar.insertBefore(b,bar.firstChild);}
 const badge=$('.topright .demo-tag');if(badge&&cloudSession)badge.textContent=serverHealth?.mode==='live'?'Mainnet':serverHealth?.mode==='devnet'?'Devnet':'Connected demo';
 if(cloudSession){
   const workspace=$('.workspace span');if(workspace)workspace.textContent='Connected workspace';
   const side=$('.sidefoot');if(side)side.innerHTML='<strong>Supabase connected</strong>Invoices are saved on the server. '+(serverHealth?.realPayments?'Live USDC payments.':'Test workspace. No real funds.');
   const banner=$('.banner p');if(banner)banner.textContent='Create payment links and verify settlement using the connected workspace.';
   const preview=$('[data-action="sample"]');if(preview){preview.textContent='New invoice';preview.dataset.action='new';}
   const foot=$('.footnote');if(foot)foot.textContent='NovaPay by NovaByte Studio · Connected workspace · Payment status is server-controlled.';
   const reset=$('[data-action="reset"]');if(reset){reset.disabled=true;reset.textContent='Local reset unavailable for backend data';}
   if(page==='settings'){const box=$('.settings-card');if(box)box.innerHTML='<h2>Workspace & settlement</h2><p>Connected to your private merchant account.</p><div class="info-note">Payment status is verified by the backend. Current mode: '+esc(serverHealth?.mode||'unknown')+'. Card processing is not enabled.</div><hr><h2>Network</h2><p>Solana USDC. The receiving address is configured server-side. Direct wallet onboarding is not yet available.</p><button class="btn secondary" data-action="disconnectworkspace">Disconnect workspace</button>'}
 }
};
linkFor=function(r){return r.cloud?location.origin+location.pathname+'#invoice='+r.id:localLink(r)};
openInvoice=function(r){if(!r.cloud)return localOpen(r);method='crypto';payStep='choose';location.hash='invoice='+r.id;route()};
route=async function(){
 const id=location.hash.startsWith('#invoice=')?location.hash.slice(9):null;
 if(id&&uuidPattern.test(id)){
  try{const j=await requestCloud('/invoice/'+id);renderCheckout(cloudRow(j.invoice))}catch(e){$('#app').innerHTML='<div class="checkout-bg"><section class="checkout-box" style="max-width:540px;margin:40px auto"><h2>Invoice unavailable</h2><p>'+esc(e.message)+'</p><button class="btn secondary" data-action="back">Dashboard</button></section></div>';}return;
 }
 return localRoute();
};
checkoutContent=function(r){
 if(!r.cloud)return localContent(r);
 if(r.mode==='demo'){
  if(r.status==='paid')return '<div class="receipt-icon">✓</div><div class="eyebrow">BACKEND DEMO RECEIPT</div><h2>Payment completed</h2><p>Demo payment saved to the Supabase database. No funds moved.</p><div class="receipt-meta"><div><span>Invoice</span><strong>'+esc(r.id.slice(0,8))+'</strong></div><div><span>Amount</span><strong>'+money(r.amount)+'</strong></div><div><span>Method</span><strong>Server simulation</strong></div></div><button class="btn primary wide" data-action="receipt">Download demo receipt</button><button class="btn secondary wide" data-action="back">Dashboard</button>';
  return '<div class="eyebrow">CHECKOUT · CONNECTED DEMO</div><h2>Test your payment link</h2><p>Simulate a USDC payment and see the result saved on the backend.</p><div class="info-note">No actual wallet or money transfer. Card processing is not integrated.</div><div class="breakdown"><span>Invoice amount</span><strong>'+money(r.amount)+'</strong></div><button class="btn primary wide" data-action="cloudsimulate">Simulate payment</button>';
 }
 if(r.status==='paid')return '<div class="receipt-icon">✓</div><div class="eyebrow">VERIFIED RECEIPT</div><h2>Payment confirmed</h2><p>The backend verified the finalized USDC transaction.</p><div class="receipt-meta"><div><span>Amount</span><strong>'+money(r.amount)+' USDC</strong></div><div><span>Network</span><strong>'+esc(r.network)+'</strong></div></div>'+(r.signature?'<a class="btn secondary wide" href="https://explorer.solana.com/tx/'+esc(r.signature)+(r.mode==='devnet'?'?cluster=devnet':'')+'" target="_blank" rel="noreferrer">View transaction</a>':'')+'<button class="btn primary wide" data-action="receipt">Download receipt</button>';
 return '<div class="eyebrow">SOLANA PAY</div><h2>Pay with USDC</h2><p>Open a Solana Pay-compatible wallet and confirm the exact amount and recipient.</p><div class="info-note">Network: '+esc(r.network)+(r.mode==='devnet'?' · Test tokens only.':' · Real USDC. Review the transfer before approving.')+'</div><div class="receipt-meta"><div style="display:block"><span>Receiving wallet</span><strong class="break" style="display:block;margin-top:7px">'+esc(r.recipient)+'</strong></div><div><span>Amount</span><strong>'+money(r.amount)+' USDC</strong></div></div><a class="btn primary wide" href="'+esc(r.payment_url)+'">Open wallet to pay</a><button class="btn secondary wide" data-action="copyrequest">Copy payment request</button><button class="btn secondary wide" data-action="cloudcheck">Check payment status</button><p style="margin-top:12px">No card payment option is connected.</p>';
};
renderCheckout=function(r){localCheckout(r);if(r.cloud){
 const eyebrow=$('.invoice-summary .eyebrow');if(eyebrow)eyebrow.textContent='INVOICE '+r.id.slice(0,8).toUpperCase();
 const requested=$('.invoice-summary p');if(requested)requested.textContent='Requested by '+r.label;
 const bottom=$('.summary-bottom');if(bottom)bottom.textContent=r.mode==='demo'?'Server-backed simulation. No real money is transferred.':(r.mode==='devnet'?'Devnet only. Use test USDC.':'Non-custodial USDC payment. Confirm destination and amount in your wallet.');
 const footer=$('.checkout-footer');if(footer)footer.textContent='NovaPay · '+(r.mode==='demo'?'Connected demo':r.mode==='devnet'?'Devnet checkout':'Mainnet checkout');
}};
downloadReceipt=function(r){if(!r.cloud)return localReceipt(r);const body=['NOVAPAY RECEIPT',r.mode==='demo'?'DEMO — NO REAL PAYMENT':'Finalized USDC payment','Invoice: '+r.id,'Description: '+r.title,'Amount: '+money(r.amount),'Network: '+r.network,'Paid: '+r.paidAt,'Transaction: '+(r.signature||'Simulation')].join('\n');const url=URL.createObjectURL(new Blob([body],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='NovaPay-'+r.id.slice(0,8)+'-receipt.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
document.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-action]');if(!btn)return;const a=btn.dataset.action;
 if(!['connectworkspace','disconnectworkspace','cloudsimulate','cloudcheck','copyrequest'].includes(a)&&!(cloudSession&&a==='new'))return;
 e.stopImmediatePropagation();e.preventDefault();
 if(a==='connectworkspace'){$('#workspaceForm').reset();$('#workspaceLogin').showModal();return}
 if(a==='disconnectworkspace'){cloudSession=null;records=localRecords;page='overview';renderDash();notify('Disconnected. Local demo restored.');return}
 if(a==='new'){$('#invoiceForm').reset();const chain=$('#invoiceForm [name="chain"]');chain.value='Solana';chain.disabled=true;$('#invoiceForm .info-note').textContent='Your invoice is stored in Supabase. Settlement network is Solana.';$('#newInvoice').showModal();return}
 if(a==='copyrequest'){try{await navigator.clipboard.writeText(activePay.payment_url);notify('Solana Pay request copied.')}catch{prompt('Copy payment request',activePay.payment_url)}return}
 if(!activePay?.cloud||cloudBusy)return;cloudBusy=true;btn.disabled=true;
 try{const j=await requestCloud('/invoice/'+activePay.id+'/'+(a==='cloudsimulate'?'simulate':'check'),{method:'POST'});const r=cloudRow(j.invoice);if(cloudSession)await syncCloud();renderCheckout(r);notify(r.status==='paid'?'Payment status saved.':'No finalized matching payment yet.')}catch(err){notify(err.message)}finally{cloudBusy=false;btn.disabled=false}
},true);
$('#newInvoice').addEventListener('close',()=>{$('#invoiceForm [name="chain"]').disabled=false;$('#invoiceForm .info-note').textContent='Sandbox only. No real wallet address or card details are collected. The demo uses fictional settlement information.'});
$('#closeWorkspace').onclick=$('#cancelWorkspace').onclick=()=>$('#workspaceLogin').close();
$('#workspaceForm').addEventListener('submit',async e=>{
 e.preventDefault();if(cloudBusy)return;cloudBusy=true;const btn=e.target.querySelector('[type=submit]');btn.disabled=true;
 try{const f=new FormData(e.target);const response=await fetch(NP_URL+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:NP_KEY,'Content-Type':'application/json'},body:JSON.stringify({email:f.get('email'),password:f.get('password')})});const session=await response.json();e.target.reset();if(!response.ok||!session.access_token)throw Error('Could not sign in. Use your approved merchant account.');cloudSession=session.access_token;localRecords=records;serverHealth=await requestCloud('/health');await syncCloud();$('#workspaceLogin').close();page='overview';renderDash();notify('Connected to NovaPay backend.')}catch(err){cloudSession=null;records=localRecords;notify(err.message)}finally{cloudBusy=false;btn.disabled=false}
});
document.addEventListener('submit',async e=>{
 if(e.target.id!=='invoiceForm'||!cloudSession)return;e.stopImmediatePropagation();e.preventDefault();if(cloudBusy)return;cloudBusy=true;const button=e.target.querySelector('[type=submit]');button.disabled=true;
 try{const f=new FormData(e.target);await requestCloud('/admin/invoices',{method:'POST',body:JSON.stringify({title:f.get('title'),client:f.get('client'),amount:f.get('amount'),due:f.get('due')||null})});await syncCloud();$('#newInvoice').close();page='invoices';filter='all';search='';renderDash();notify('Invoice saved on Supabase.')}catch(e){notify(e.message)}finally{cloudBusy=false;button.disabled=false}
},true);
requestCloud('/health').then(h=>{serverHealth=h;const b=$('.workspace-connect');if(b)b.title='Supabase backend: '+h.database+' ('+h.mode+')'}).catch(()=>{});
route();

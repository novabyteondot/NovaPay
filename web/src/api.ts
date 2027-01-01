const NP_URL='https://wasddiaiasnofqnnvvyx.supabase.co';
const NP_KEY='sb_publishable_xUtkRQQhuiowbnGq-dxgKQ_88LyDt4W';
const NP_API=NP_URL+'/functions/v1/novapay';
import type { CloudInvoice, Health } from './model';
export async function request<T>(path:string,token?:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(NP_API+path,{...options,headers:{apikey:NP_KEY,...(token?{Authorization:'Bearer '+token}:{}),...(options.body?{'Content-Type':'application/json'}:{})}});
 const json=await response.json();if(!response.ok)throw new Error(json.error||'Backend request failed');return json as T;
}
export async function signIn(email:string,password:string):Promise<string>{
 const response=await fetch(NP_URL+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:NP_KEY,'Content-Type':'application/json'},body:JSON.stringify({email,password})});
 const body=await response.json();if(!response.ok||typeof body.access_token!=='string')throw new Error('Could not sign in. Use your approved merchant account.');return body.access_token;
}
export const getHealth=()=>request<Health>('/health');
export const listInvoices=(token:string)=>request<{invoices:CloudInvoice[]}>('/admin/invoices',token);
export const getInvoice=(id:string)=>request<{invoice:CloudInvoice}>('/invoice/'+id);
export const createInvoice=(token:string,data:object)=>request<{invoice:CloudInvoice}>('/admin/invoices',token,{method:'POST',body:JSON.stringify(data)});
export const checkInvoice=(id:string,action:'simulate'|'check')=>request<{invoice:CloudInvoice}>('/invoice/'+id+'/'+action,undefined,{method:'POST'});

export const loadWallet=(token:string)=>request<{wallet_address:string|null}>('/admin/wallet',token);
export const saveWallet=(token:string,wallet_address:string)=>request<{wallet_address:string}>('/admin/wallet',token,{method:'POST',body:JSON.stringify({wallet_address})});

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { reference,amountCents } from './payment.mjs';
export function openStore(path){
  if(path!==':memory:')mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, client TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 1 AND 10000000),
    mode TEXT NOT NULL, network TEXT NOT NULL, recipient TEXT, mint TEXT, reference TEXT UNIQUE NOT NULL,
    created_at INTEGER NOT NULL, due TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid')),
    signature TEXT UNIQUE, paid_at INTEGER
  );`);
  return {
    close:()=>db.close(),
    create(input,cfg){
      const title=typeof input.title==='string'?input.title.trim():'';
      const client=typeof input.client==='string'?input.client.trim():'';
      if(!title||title.length>90||client.length>80)throw Error('Use a description of 1–90 characters and a client name up to 80 characters.');
      const due=input.due||'';if(typeof due!=='string'||(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due)))throw Error('Invalid due date.');
      const invoice={id:randomBytes(16).toString('hex'),title,client,amount_cents:amountCents(input.amount),mode:cfg.mode,network:cfg.network,recipient:cfg.recipient,mint:cfg.mint,reference:reference(),created_at:Date.now(),due,status:'pending'};
      db.prepare('INSERT INTO invoices (id,title,client,amount_cents,mode,network,recipient,mint,reference,created_at,due,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(...Object.values(invoice));return invoice;
    },
    get:(id,mode)=>db.prepare('SELECT * FROM invoices WHERE id=? AND mode=?').get(id,mode),
    all:mode=>db.prepare('SELECT * FROM invoices WHERE mode=? ORDER BY created_at DESC').all(mode),
    seen:sig=>Boolean(db.prepare('SELECT id FROM invoices WHERE signature=?').get(sig)),
    settle(id,mode,signature){
      // Unique signature and conditional update prevent duplicate settlement.
      try{return Number(db.prepare("UPDATE invoices SET status='paid',signature=?,paid_at=? WHERE id=? AND mode=? AND status='pending'").run(signature,Date.now(),id,mode).changes)===1;}catch(err){if(String(err.code).startsWith('ERR_SQLITE')&&String(err.message).includes('UNIQUE'))return false;throw err;}
    }
  }
}

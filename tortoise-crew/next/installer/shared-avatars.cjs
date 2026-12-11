'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const DEFAULTS = Object.freeze({ MICHAEL:10,JAYKE:0,BERNARD:3,AUGUST:4 });
const valid = index => Number.isInteger(index) && index >= 0 && index < 16;
function createAvatarStore(file) {
  function read() {
    let stored;
    try { stored=JSON.parse(fs.readFileSync(file,'utf8')); }
    catch(error) { if(error.code!=='ENOENT') throw error; stored={}; }
    return Object.fromEntries(Object.keys(DEFAULTS).map(account=>
      [account,valid(stored[account])?stored[account]:DEFAULTS[account]]));
  }
  function set(account,index) {
    if (!Object.hasOwn(DEFAULTS,account)||!valid(index)) throw Error('INVALID_AVATAR');
    const values=read(); values[account]=index;
    const temp=file+'.'+crypto.randomUUID()+'.tmp';
    try {fs.writeFileSync(temp,JSON.stringify(values),{flag:'wx',mode:0o600});fs.renameSync(temp,file);}
    finally {try{fs.unlinkSync(temp);}catch{}}
    return values;
  }
  return {read,set};
}
module.exports={createAvatarStore};

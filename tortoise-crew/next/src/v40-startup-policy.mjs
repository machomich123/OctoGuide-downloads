// Pure scheduling policy: no account credentials, tokens, or server operations.
export function shouldPrepare({force=false,pending=false,running=false,shuttingDown=false,status={}}={}) {
  if(pending||running||shuttingDown)return false;
  // A fresh verified session must not be torn down by a repeated manifest/UI refresh.
  return force || (!status.verified && status.status!=='verifying');
}
export function singleFlight(work) {
  let pending;
  return (...args)=>{
    if(pending)return pending;
    pending=Promise.resolve().then(()=>work(...args)).finally(()=>{pending=undefined;});
    return pending;
  };
}

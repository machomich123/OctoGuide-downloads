// Local addon scan and existing real SRP authentication have no data dependency.
// Preserve both checks, all failure semantics and ownership of the session key.
export async function prepareInParallel(authenticate, fingerprint, disposed=()=>false) {
  const [a,f]=await Promise.allSettled([Promise.resolve().then(authenticate),Promise.resolve().then(fingerprint)]);
  if(a.status==='rejected')throw a.reason;
  if(f.status==='rejected'||disposed()){
    a.value.key.fill(0);
    throw f.status==='rejected'?f.reason:new Error('Prepared login cancelled.');
  }
  return {auth:a.value,fingerprint:f.value};
}

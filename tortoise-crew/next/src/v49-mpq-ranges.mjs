// Read-only MPQ format 1 and 2 index hints (StormLib TMPQHeader layout).
// Unknown layouts and inconsistent ranges fail closed; never modify the file.
export function mpqRanges(header,size){
  if(header.length<32||header.readUInt32LE(0)!==0x1a51504d||!Number.isSafeInteger(size))return [];
  const version=header.readUInt16LE(12),minimum=version===0?32:version===1?44:0;
  if(!minimum||header.length<minimum||header.readUInt32LE(4)!==minimum)return [];
  const high=version===1?header.readBigUInt64LE(32):0n;
  const hash=BigInt(header.readUInt32LE(16))+(version===1?BigInt(header.readUInt16LE(40))<<32n:0n);
  const block=BigInt(header.readUInt32LE(20))+(version===1?BigInt(header.readUInt16LE(42))<<32n:0n);
  const blocks=header.readUInt32LE(28);
  const ranges=[[hash,header.readUInt32LE(24)*16],[block,blocks*16]];
  if(high!==0n)ranges.push([high,blocks*2]);
  if(ranges.some(([o,n])=>n<=0||n>4*1024*1024||o<BigInt(minimum)||o+BigInt(n)>BigInt(size)))return [];
  const ordered=ranges.map(([offset,length])=>({offset:Number(offset),length})).sort((a,b)=>a.offset-b.offset);
  if(ordered.some((r,i)=>i&&r.offset<ordered[i-1].offset+ordered[i-1].length))return [];
  return ordered;
}

// These identifiers deduplicate records; they never confer permissions.
export function stableMarketId(seed:string):string {
  let hash=0x6c62272e07bb014262b821756295c58dn;
  for(const c of seed)hash=((hash^BigInt(c.codePointAt(0)!))*0x1000000000000000000013bn)&((1n<<128n)-1n);
  const h=hash.toString(16).padStart(32,'0');
  return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20)}`;
}
export function canonicalMarketJson(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(canonicalMarketJson).join(',')+']';
  if(value!==null&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+canonicalMarketJson(v)).join(',')+'}';
  return JSON.stringify(value);
}

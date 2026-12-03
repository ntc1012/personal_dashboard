export function brokerLink(template:string|undefined,symbol:string):string|null {
  if(!template||!/^[A-Z0-9]{2,12}$/.test(symbol))return null;
  if(/[{}]/.test(template.replaceAll('{symbol}','')))return null;
  try{const url=new URL(template.replaceAll('{symbol}',encodeURIComponent(symbol)));return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}

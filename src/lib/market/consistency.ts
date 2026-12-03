export async function readConsistentPrivate<T>(readRevision:()=>Promise<number>,readRecords:()=>Promise<T>,attempts=3):Promise<{revision:number;records:T}> {
  for(let attempt=0;attempt<attempts;attempt++) {
    const revision=await readRevision(),records=await readRecords();
    if(revision===await readRevision())return {revision,records};
  }
  throw new Error('Dữ liệu đang đổi ở phiên khác. Tải lại snapshot rồi thử lại.');
}

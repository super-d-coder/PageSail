import assert from 'node:assert/strict';
import test from 'node:test';
import { readShareFile, sharedExtension } from './shareFile';

test('分享文件从分块恢复二进制，拒收空文件及不支持的类型', async () => {
  const chunks = ['AAE=', '/w=='];
  const file = await readShareFile('application/pdf', async () => chunks.length
    ? {chunk:chunks.shift(),done:false} : {done:true});
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())],[0,1,255]);
  assert.ok(file.name.endsWith('.pdf'));
  assert.equal(sharedExtension('constructor'),'');
  await assert.rejects(readShareFile('image/jpeg',async()=>({done:true})),/empty/);
  await assert.rejects(readShareFile('video/mp4',async()=>({done:true})),/unsupported/);
});

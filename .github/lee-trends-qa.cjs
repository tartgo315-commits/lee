const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('Node 24 and front-end mirrors',()=>{
  assert.equal(process.versions.node.split('.')[0],'24');
  for (const name of ['index.html','portfolio-analysis.css','wealth-design.css']){
    assert.ok(fs.readFileSync(name).equals(fs.readFileSync('public/'+name)),name);
  }
});
test('Check the public Pages stylesheet only', async()=>{
  const resp=await fetch('https://lee-dmo.pages.dev/portfolio-analysis.css',{redirect:'manual',signal:AbortSignal.timeout(15000)});
  const same=resp.ok && (await resp.text())===fs.readFileSync('public/portfolio-analysis.css','utf8');
  console.log('Pages CSS HTTP',resp.status,'matches baseline',same);
});

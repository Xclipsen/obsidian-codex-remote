import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { runInNewContext } from 'node:vm';

// Exercise the shipped CommonJS artifact, including its native HTTP transport.
// Obsidian supplies require('obsidian'); the mobile WebView cannot resolve
// bare package specifiers through the browser's dynamic import loader.
await promisify(execFile)(process.execPath,['scripts/build.mjs'],{cwd:new URL('../',import.meta.url)});
const bundle=await readFile(new URL('../dist/main.js',import.meta.url),'utf8');

function loadPlugin(requestUrl,token='synthetic-test-connection-key'){
  class Stub { constructor(app){this.app=app;} }
  const obsidian={Plugin:Stub,ItemView:Stub,PluginSettingTab:Stub,Modal:Stub,FuzzySuggestModal:Stub,requestUrl};
  const module={exports:{}};
  runInNewContext(bundle,{module,exports:module.exports,URL,require:name=>{
    assert.equal(name,'obsidian');return obsidian;
  }},{filename:'main.js'});
  const plugin=new module.exports.default({secretStorage:{getSecret:()=>token}});
  plugin.settings={serverUrl:'https://bridge.example.test/',secretId:'test-key'};
  plugin.configure();assert.ok(plugin.client);
  return plugin;
}

test('built plugin connects through the host Obsidian API without a browser module loader',async()=>{
  const calls=[];
  const info={auth:{type:'chatgpt'},models:[]};
  const plugin=loadPlugin(async request=>{calls.push(request);return{status:200,json:info};});
  assert.equal(await plugin.client.info(),info);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://bridge.example.test/v1/info');
  assert.equal(calls[0].method,'GET');
  assert.equal(calls[0].headers.Authorization,'Bearer synthetic-test-connection-key');
  assert.equal(calls[0].throw,false);
});

test('built plugin handles empty polling responses and surfaces authentication errors',async()=>{
  const responses=[
    {status:204,get json(){throw new SyntaxError('Empty response');}},
    {status:401,json:{error:'Invalid connection key'}}
  ];
  const plugin=loadPlugin(async()=>responses.shift());
  assert.equal(await plugin.client.get('test-session',7),null);
  await assert.rejects(plugin.client.info(),{name:'ApiError',status:401,message:'Invalid connection key'});
});

test('built plugin refuses requests without a device connection key',async()=>{
  let called=false;
  const plugin=loadPlugin(async()=>{called=true;},null);
  await assert.rejects(plugin.client.info(),/Verbindungsschlüssel fehlt/);
  assert.equal(called,false);
});

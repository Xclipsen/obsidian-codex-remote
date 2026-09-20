import test from 'node:test';
import assert from 'node:assert/strict';
import {usageSnapshot} from '../server/usage.mjs';

test('usage prefers metered buckets and exposes only quota fields',()=>{
  const window={usedPercent:28,windowDurationMins:10080,resetsAt:1800000000,extra:'private'};
  const snapshot=usageSnapshot({accountId:'private',rateLimits:{limitId:'legacy',primary:window},rateLimitsByLimitId:{codex:{limitId:'codex',planType:'private',credits:{balance:'private'},primary:window,secondary:null},other:{limitName:'Separates Modell',secondary:{usedPercent:7,windowDurationMins:300,resetsAt:null}}}},123);
  assert.deepEqual(snapshot,{checkedAt:123,limits:[
    {id:'codex',name:'Codex',windows:[{usedPercent:28,windowDurationMins:10080,resetsAt:1800000000}]},
    {id:'other',name:'Separates Modell',windows:[{usedPercent:7,windowDurationMins:300,resetsAt:null}]}
  ]});
});

test('legacy usage works and missing windows are never fabricated as zero usage',()=>{
  assert.deepEqual(usageSnapshot({},123),{checkedAt:123,limits:[]});
  assert.deepEqual(usageSnapshot({rateLimits:{primary:{usedPercent:NaN},secondary:null}},123).limits,[]);
  const legacy=usageSnapshot({rateLimits:{primary:{usedPercent:0},secondary:{usedPercent:103,windowDurationMins:300}}},123);
  assert.deepEqual(legacy.limits[0].windows,[{usedPercent:0,windowDurationMins:null,resetsAt:null},{usedPercent:103,windowDurationMins:300,resetsAt:null}]);
});

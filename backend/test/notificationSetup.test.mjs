import test from 'node:test';
import assert from 'node:assert/strict';
import {applicationServerKey,browserSubscription,notificationFailure,notificationRegistration,subscriptionKeyMatches} from '../../frontend/src/services/notificationSetup.mjs';

const publicKey=Buffer.alloc(65,4).toString('base64url');
test('push setup validates the public key and preserves an existing subscription when its key changed',async()=>{
  const key=applicationServerKey(publicKey);assert.equal(key.length,65);
  assert.throws(()=>applicationServerKey('not-a-public-key'),/PUSH_CONFIGURATION/);
  assert.throws(()=>applicationServerKey(Buffer.alloc(65,1).toString('base64url')),/PUSH_CONFIGURATION/);
  const existing={options:{applicationServerKey:Uint8Array.from(key,x=>x+1).buffer}};
  assert.equal(subscriptionKeyMatches(existing,key),false);
  await assert.rejects(browserSubscription({pushManager:{getSubscription:async()=>existing,subscribe:()=>assert.fail('Must not replace an existing device without explicit reset')}},key),/PUSH_KEY_CHANGED/);
});

test('registration waits for an activated worker and times out safely when installation is unavailable',async()=>{
  const worker=new EventTarget();worker.state='activating';const registration={active:worker};let settled=false;
  const ready=notificationRegistration({getRegistration:async()=>registration},{timeoutMs:1000}).then(value=>{settled=true;return value;});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);
  worker.state='activated';worker.dispatchEvent(new Event('statechange'));assert.equal(await ready,registration);
  let resolveReady;const delayed=new Promise(resolve=>{resolveReady=resolve;});
  await assert.rejects(notificationRegistration({getRegistration:async()=>null,ready:delayed},{timeoutMs:5}),/PUSH_WORKER_UNAVAILABLE/);
  resolveReady({active:{state:'activated'}});
});

test('browser push retries a transient registration error once, without another permission prompt',async()=>{
  let calls=0,retries=0;const waits=[],subscription={};
  const registration={pushManager:{getSubscription:async()=>null,subscribe:async options=>{assert.equal(options.userVisibleOnly,true);calls++;if(calls===1)throw new DOMException('Registration failed - push service error','AbortError');return subscription;}}};
  assert.deepEqual(await browserSubscription(registration,applicationServerKey(publicKey),{onRetry:()=>retries++,delay:async ms=>waits.push(ms)}),{subscription,created:true});
  assert.equal(calls,2);assert.equal(retries,1);assert.deepEqual(waits,[800]);
  calls=0;registration.pushManager.subscribe=async()=>{calls++;throw new DOMException('Blocked','NotAllowedError');};
  await assert.rejects(browserSubscription(registration,applicationServerKey(publicKey)),/Blocked/);assert.equal(calls,1);
});

test('push failures distinguish browser service, permissions, worker setup and server ownership',()=>{
  assert.equal(notificationFailure(new DOMException('Registration failed - push service error','AbortError')).code,'service');
  assert.equal(notificationFailure(new DOMException('Permission denied','NotAllowedError')).code,'permission');
  assert.equal(notificationFailure({code:'PUSH_WORKER_UNAVAILABLE'}).code,'worker');
  assert.equal(notificationFailure({code:'ERR_BAD_REQUEST',response:{data:{code:'PUSH_ALREADY_REGISTERED'}}},'server').code,'reset');
  assert.equal(notificationFailure({response:{data:{code:'PUSH_MATCH_FINISHED'}}},'server').code,'match');
  assert.equal(notificationFailure(new Error('internal endpoint should not be shown'),'server').description.includes('internal endpoint'),false);
});

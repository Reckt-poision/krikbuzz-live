import test from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {generateVAPIDKeys,generateRequestDetails} from 'web-push';
import {validateSubscription,endpointHash} from '../src/domain/pushSubscription.mjs';
test('browser push validation rejects private endpoints, credentials and malformed keys; established library encrypts valid subscriptions',()=>{
    const point=createECDH('prime256v1');point.generateKeys();
    const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{p256dh:point.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
    assert.deepEqual(validateSubscription({...subscription,expirationTime:null}),subscription);
    for(const endpoint of ['http://fcm.googleapis.com/a','https://localhost/a','https://127.0.0.1/a','https://fcm.googleapis.com.evil.test/a','https://user:secret@fcm.googleapis.com/a','https://fcm.googleapis.com:8443/a','https://fcm.googleapis.com/a#x','https://example.test/a'])assert.equal(validateSubscription({...subscription,endpoint}),null);
    assert.equal(validateSubscription({...subscription,keys:{...subscription.keys,auth:'bad'}}),null);
    assert.equal(validateSubscription({...subscription,admin:true}),null);
    assert.equal(endpointHash(subscription.endpoint),endpointHash(subscription.endpoint));
    const keys=generateVAPIDKeys();
    const request=generateRequestDetails(subscription,JSON.stringify({eventId:'wicket-8-1'}),{vapidDetails:{...keys,subject:'https://example.test/contact'},TTL:300});
    assert.equal(request.headers['Content-Encoding'],'aes128gcm');
    assert.ok(request.headers.Authorization.startsWith('vapid '));
    assert.ok(Buffer.isBuffer(request.body));assert.ok(request.body.length>20);
});

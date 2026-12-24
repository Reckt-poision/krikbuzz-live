import test from 'node:test';
import assert from 'node:assert/strict';
import {databaseOptions} from '../src/config/databaseOptions.mjs';
import pg from 'pg';

test('explicit native database settings take precedence over an unrelated cloud connection',()=>{
    const options=databaseOptions({DB_HOST:'127.0.0.1',DB_NAME:'local_fixture',DB_USER:'fixture',DB_PASSWORD:'unit-local-only',DATABASE_URL_UNPOOLED:'invalid-cloud-value'});
    assert.equal(options.host,'127.0.0.1');assert.equal(options.database,'local_fixture');assert.equal(options.connectionString,undefined);assert.equal(options.ssl,undefined);
    assert.deepEqual(databaseOptions({DB_HOST:'example.invalid',DB_SSL:'true'}).ssl,{rejectUnauthorized:true});
});

test('Neon direct URL preserves driver options, requires verified TLS and rejects pooled or malformed credentials safely',()=>{
    const options=databaseOptions({DATABASE_URL_UNPOOLED:'postgresql://fixture:unit-private-only@ep-demo.example.invalid/neondb?sslmode=require&channel_binding=require'});
    const url=new URL(options.connectionString);assert.equal(url.searchParams.get('sslmode'),'verify-full');assert.equal(url.searchParams.get('channel_binding'),'require');assert.deepEqual(options.ssl,{rejectUnauthorized:true});
    const client=new pg.Client(options);assert.ok(client.connectionParameters.ssl);assert.notEqual(client.connectionParameters.ssl.rejectUnauthorized,false);assert.equal(client.enableChannelBinding,true);
    for(const value of ['not-a-url','postgresql://fixture:unit-private-only@ep-demo-pooler.example.invalid/neondb','https://fixture:unit-private-only@example.invalid/db']){
        assert.throws(()=>databaseOptions({DATABASE_URL_UNPOOLED:value}),error=>error.message==='Invalid direct PostgreSQL configuration'&&error.input===undefined);
    }
    assert.throws(()=>databaseOptions({DATABASE_URL:'postgresql://fixture:unit-private-only@ep-demo-pooler.example.invalid/neondb'}),/Direct PostgreSQL connection required/);
});

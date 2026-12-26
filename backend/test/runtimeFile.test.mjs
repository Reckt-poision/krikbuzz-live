import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,statSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
import {parse} from 'dotenv';
import {materializePrivateConfig} from '../src/config/runtimeFile.mjs';

test('runtime credential file preserves only allowed values and keeps invalid payloads private',()=>{
    const directory=mkdtempSync(join(tmpdir(),'krikbuzz-runtime-')),path=join(directory,'.env');
    const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64');
    const values={LLM_API_KEY:'unit-only-private-value',LLM_MODEL:'unit-model',LLM_INTERACTIVE_MODEL:'unit-interactive-model',REDIS_TEST_URL:'rediss://user:unit-value@example.invalid:6379'};
    try{
        assert.equal(materializePrivateConfig(encode(values),path),4);assert.deepEqual(parse(readFileSync(path)),values);
        if(process.platform!=='win32')assert.equal(statSync(path).mode&0o777,0o600);
        for(const payload of ['invalid',encode(null),encode([]),encode({JWT_SECRET:'unit-only-private-value'}),encode({LLM_API_KEY:'first\nOTHER=value'}),encode({LLM_MODEL:10})]){
            assert.throws(()=>materializePrivateConfig(payload,path),error=>error.message==='Invalid private runtime configuration');
            assert.deepEqual(parse(readFileSync(path)),values,'Invalid input must not overwrite the existing file');
        }
    }finally{
        const resolved=realpathSync(directory);
        assert.equal(dirname(resolved),realpathSync(tmpdir()));assert.ok(basename(resolved).startsWith('krikbuzz-runtime-'));
        rmSync(resolved,{recursive:true,force:true});
    }
});

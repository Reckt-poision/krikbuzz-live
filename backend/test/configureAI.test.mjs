import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,realpathSync,rmSync} from 'node:fs';
import {resolve,join,dirname,basename} from 'node:path';
import {fileURLToPath} from 'node:url';

test('masked AI setup preserves unrelated configuration and refuses tracked credential files',{skip:process.platform!=='win32'},()=>{
    const results=resolve(fileURLToPath(new URL('../load-results/',import.meta.url)));mkdirSync(results,{recursive:true});
    const fixture=mkdtempSync(join(results,'configure-ai-test-'));
    try{
        mkdirSync(join(fixture,'backend','scripts'),{recursive:true});
        writeFileSync(join(fixture,'backend','scripts','configure-ai.ps1'),readFileSync(new URL('../scripts/configure-ai.ps1',import.meta.url)));
        writeFileSync(join(fixture,'.gitignore'),'backend/.env\n');
        const privateFile=join(fixture,'backend','.env');
        writeFileSync(privateFile,'# Preserve operator settings\nDB_HOST=fixture-only\nJWT_SECRET=fixture-only-existing-value\nLLM_API_KEY=fixture-old\nLLM_MODEL=fixture-model\n');
        writeFileSync(join(fixture,'run-test.ps1'),`function Read-Host {param($Prompt,[switch]$AsSecureString) if($AsSecureString){ConvertTo-SecureString 'test-only-unshared-1234567' -AsPlainText -Force}else{'ROTATED'}}\n& (Join-Path $PSScriptRoot 'backend/scripts/configure-ai.ps1')\n`);
        const options={cwd:fixture,windowsHide:true,encoding:'utf8'};
        execFileSync('git',['init','--quiet'],options);
        const output=execFileSync('powershell',['-NoProfile','-File',join(fixture,'run-test.ps1')],options);
        assert.equal(output.includes('test-only-unshared-1234567'),false);
        const saved=readFileSync(privateFile,'utf8');
        for(const required of ['# Preserve operator settings','DB_HOST=fixture-only','JWT_SECRET=fixture-only-existing-value','LLM_MODEL=fixture-model','AI_KEY_ROTATION_CONFIRMED=true'])assert.equal(saved.includes(required),true);
        assert.equal(saved.includes('LLM_API_KEY="test-only-unshared-1234567"'),true);
        assert.equal(saved.includes('fixture-old'),false);
        assert.equal((saved.match(/^LLM_API_KEY=/gm)||[]).length,1);
        execFileSync('git',['add','--force','backend/.env'],options);
        assert.throws(()=>execFileSync('powershell',['-NoProfile','-File',join(fixture,'run-test.ps1')],{...options,stdio:'pipe'}));
        assert.equal(readFileSync(privateFile,'utf8'),saved);
    }finally{
        const target=realpathSync(fixture);
        assert.equal(dirname(target),realpathSync(results));assert.ok(basename(target).startsWith('configure-ai-test-'));
        rmSync(target,{recursive:true,force:true});
    }
});

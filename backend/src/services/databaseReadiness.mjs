const unavailableDetail='Live match data is temporarily unavailable. Saved scorecards remain readable; please try again shortly.';

// Startup and probes are asynchronous: a database outage must not prevent the
// public shell or the exact liveness endpoint from being served.
export function createDatabaseReadiness({enabled=false,initialize,probe,now=Date.now,retryMs=60000,quotaRetryMs=300000,probeMs=60000,onFailure=()=>{}}={}){
    if(enabled&&(typeof initialize!=='function'||typeof probe!=='function'))throw new TypeError('Database readiness callbacks required');
    for(const value of [retryMs,quotaRetryMs,probeMs])if(!Number.isInteger(value)||value<1)throw new TypeError('Invalid database readiness interval');
    let status=enabled?'initializing':'ready',initialized=false,pending=null,nextCheckAt=0,reason=null,closed=false;
    function fail(error){
        if(!enabled||closed)return;
        const code=error?.code==='53000'?'DATABASE_QUOTA_EXCEEDED':'DATABASE_UNAVAILABLE';
        if(status!=='unavailable'){
            status='unavailable';reason=code;initialized=false;
            nextCheckAt=now()+(code==='DATABASE_QUOTA_EXCEEDED'?quotaRetryMs:retryMs);
            try{onFailure(code);}catch{/* Optional diagnostics must not affect liveness. */}
        }
    }
    function check(){
        if(!enabled||closed||pending||now()<nextCheckAt)return pending||Promise.resolve();
        const run=initialized?probe:initialize;
        pending=Promise.resolve().then(run).then(()=>{
            if(!closed){status='ready';initialized=true;reason=null;nextCheckAt=now()+probeMs;}
        }).catch(error=>{if(!closed){
            // A failed retry gets its own bounded backoff window.
            status='initializing';fail(error);
        }}).finally(()=>{pending=null;});
        return pending;
    }
    const available=()=>status==='ready';
    const snapshot=()=>({status,code:reason,retrySeconds:available()?0:Math.max(1,Math.ceil((nextCheckAt-now())/1000))});
    function respond(res){const state=snapshot();return res.status(503).set('Cache-Control','no-store').set('Retry-After',String(state.retrySeconds)).json({detail:unavailableDetail,code:'DATABASE_UNAVAILABLE'});}
    function middleware(req,res,next){void check();if(available())return next();return respond(res);}
    function readiness(req,res){void check();if(available())return res.set('Cache-Control','no-store').json({status:'ready'});return respond(res);}
    return {check,available,snapshot,middleware,readiness,fail,close(){closed=true;}};
}

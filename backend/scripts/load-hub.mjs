import pool from '../src/config/db.mjs';
import {createHttpApp,installErrorHandlers} from '../src/http.mjs';
import {createDemoRouter} from '../src/routes/matchStateRoutes.mjs';
import {createRealtimeHub} from '../src/services/realtime.mjs';
import {createRedisBus} from '../src/services/redisBus.mjs';
import {createAuth} from '../src/auth/auth.mjs';
import {createTokenService} from '../src/auth/security.mjs';
import {createPredictionRouter} from '../src/routes/predictionRoutes.mjs';
import {createChatRouter} from '../src/routes/chatRoutes.mjs';
import {runCommentaryJob} from '../src/services/commentary.mjs';
import {fakeCommentary} from '../test/fixtures/commentary.mjs';
if(!/^load_test_[a-f0-9]{24}$/.test(process.env.LOAD_SCHEMA||''))throw new Error('Isolated load schema required');
if((await pool.query('SELECT current_schema() AS name')).rows[0].name!==process.env.LOAD_SCHEMA)throw new Error('Isolated schema connection required');
const bus=createRedisBus({prefix:process.env.LOAD_REDIS_PREFIX});let notifications=0;
const monitored={subscribe(id,notify){bus.subscribe(id,(...args)=>{notifications++;notify(...args);});}};
const app=createHttpApp();
const auth=createAuth({db:pool,tokens:createTokenService({secret:process.env.LOAD_AUTH_SECRET})});
app.use('/api/matches',createPredictionRouter(pool,auth));
// Fake external AI boundary: this proves shared storage, throttling and
// transport, never real Gemini moderation/commentary acceptance.
app.use('/api/matches',createChatRouter(pool,auth,{limiter:bus.takeChatSlot,moderator:{async moderate(){return {allowed:true};}}}));
app.use('/api/matches',createDemoRouter(pool));
const server=app.listen(0,'127.0.0.1');
const hub=createRealtimeHub({server,db:pool,bus:monitored});
app.get('/api/realtime',(req,res)=>res.json({...hub.metrics(),notifications,redisReady:bus.ready(),pid:process.pid}));installErrorHandlers(app);
server.once('listening',()=>process.send?.({port:server.address().port,pid:process.pid}));
process.on('message',message=>{
    if(message.command==='fake-ai-job')void runCommentaryJob(pool,{async json(_instruction,data){return fakeCommentary(data.kind);}})
        .then(processed=>process.send?.({requestId:message.requestId,processed}))
        .catch(()=>process.send?.({requestId:message.requestId,failed:true}));
});
let stopping=false;
async function stop(){if(stopping)return;stopping=true;await hub.close();await bus.close();await new Promise(resolve=>server.close(resolve));await pool.end();process.disconnect?.();}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());process.on('disconnect',()=>void stop());

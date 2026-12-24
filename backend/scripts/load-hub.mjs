import pool from '../src/config/db.mjs';
import {createHttpApp,installErrorHandlers} from '../src/http.mjs';
import {createDemoRouter} from '../src/routes/matchStateRoutes.mjs';
import {createRealtimeHub} from '../src/services/realtime.mjs';
import {createRedisBus} from '../src/services/redisBus.mjs';
if(!/^load_test_[a-f0-9]{24}$/.test(process.env.LOAD_SCHEMA||''))throw new Error('Isolated load schema required');
const bus=createRedisBus({prefix:process.env.LOAD_REDIS_PREFIX});let notifications=0;
const monitored={subscribe(id,notify){bus.subscribe(id,(...args)=>{notifications++;notify(...args);});}};
const app=createHttpApp();app.use('/api/matches',createDemoRouter(pool));
const server=app.listen(0,'127.0.0.1');
const hub=createRealtimeHub({server,db:pool,bus:monitored});
app.get('/api/realtime',(req,res)=>res.json({...hub.metrics(),notifications,redisReady:bus.ready(),pid:process.pid}));installErrorHandlers(app);
server.once('listening',()=>process.send?.({port:server.address().port,pid:process.pid}));
let stopping=false;
async function stop(){if(stopping)return;stopping=true;await hub.close();await bus.close();await new Promise(resolve=>server.close(resolve));await pool.end();process.disconnect?.();}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());process.on('disconnect',()=>void stop());

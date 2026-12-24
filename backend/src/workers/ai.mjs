import pool from '../config/db.mjs';
import {createGemini} from '../services/gemini.mjs';
import {runCommentaryJob} from '../services/commentary.mjs';
import {setTimeout as delay} from 'node:timers/promises';

const provider=createGemini();let stopping=false;
process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
async function work(){while(!stopping){try{if(!await runCommentaryJob(pool,provider))await delay(250);}catch{console.error(JSON.stringify({event:'commentary_retry'}));await delay(1000);}}}
try{await Promise.all([work(),work()]);}finally{await pool.end();}

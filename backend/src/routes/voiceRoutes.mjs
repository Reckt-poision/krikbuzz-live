import {Router} from 'express';
export function createVoiceRouter({provider,limiter}){
    const router=Router();let active=0;
    router.post('/transcribe',async(req,res)=>{
        res.set('Cache-Control','no-store');
        const bytes=req.body;
        // Accept only our bounded mono 16kHz / 16-bit PCM recording format.
        if(!req.is('audio/wav')||!Buffer.isBuffer(bytes)||bytes.length<46||bytes.length>960044||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE'||bytes.toString('ascii',12,16)!=='fmt '||bytes.readUInt32LE(16)!==16||bytes.readUInt16LE(20)!==1||bytes.readUInt16LE(22)!==1||bytes.readUInt32LE(24)!==16000||bytes.readUInt32LE(28)!==32000||bytes.readUInt16LE(32)!==2||bytes.readUInt16LE(34)!==16||bytes.toString('ascii',36,40)!=='data'||bytes.readUInt32LE(40)!==bytes.length-44||bytes.readUInt32LE(4)!==bytes.length-8||bytes.length%2)
            return res.status(422).json({detail:'Record a question up to 30 seconds, then try again.',code:'INVALID_AUDIO'});
        try{
            const slot=await limiter(`voice:${req.ip}`);
            if(!slot.allowed)return res.status(429).set('Retry-After',String(Math.ceil(slot.retryMs/1000))).json({detail:'Please wait before transcribing again.',code:'VOICE_RATE_LIMITED'});
            if(active>=2)return res.status(503).json({detail:'Transcription is busy. Please retry shortly.',code:'VOICE_BUSY'});
            active++;
            try{
                const transcript=await provider.transcribe(bytes);
                if(!transcript)return res.status(422).json({detail:'No clear speech was detected. Record again or type your question.',code:'NO_SPEECH'});
                return res.json({transcript});
            }finally{active--;}
        }catch(error){
            const quota=error.message==='AI_HTTP_429';
            return res.status(503).json({detail:quota?'AI transcription quota is temporarily exhausted. Try browser speech or type your question.':'Transcription is temporarily unavailable. Try again or type your question.',code:quota?'VOICE_QUOTA':'VOICE_UNAVAILABLE'});
        }
    });return router;
}

// Normalize browser-specific recordings to a bounded, portable PCM WAV.
export async function voiceWav(blob){
    const Audio=window.AudioContext||window.webkitAudioContext;
    const context=new Audio();let decoded;
    try{decoded=await context.decodeAudioData(await blob.arrayBuffer());}finally{await context.close();}
    if(decoded.duration<=0||decoded.duration>30.1)throw new Error('Keep your recording under 30 seconds.');
    const frames=Math.min(480000,Math.ceil(decoded.duration*16000));
    const offline=new OfflineAudioContext(1,frames,16000),source=offline.createBufferSource();
    source.buffer=decoded;source.connect(offline.destination);source.start();
    const samples=(await offline.startRendering()).getChannelData(0),buffer=new ArrayBuffer(44+samples.length*2),view=new DataView(buffer);
    const text=(at,value)=>{for(let i=0;i<value.length;i++)view.setUint8(at+i,value.charCodeAt(i));};
    text(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,samples.length*2,true);
    for(let i=0;i<samples.length;i++){const value=Math.max(-1,Math.min(1,samples[i]));view.setInt16(44+i*2,value<0?value*32768:value*32767,true);}
    return new Blob([buffer],{type:'audio/wav'});
}

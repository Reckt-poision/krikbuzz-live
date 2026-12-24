export function databaseOptions(env){
    const legacy={host:env.DB_HOST,port:Number(env.DB_PORT)||5432,database:env.DB_NAME,user:env.DB_USER,password:env.DB_PASSWORD,
        ssl:env.DB_SSL==='true'?{rejectUnauthorized:true}:undefined};
    // An explicit native/operator connection keeps precedence. Cloud-only Neon
    // integration settings must never redirect an existing local installation.
    if(env.DB_HOST)return legacy;
    const direct=env.DATABASE_URL_UNPOOLED||env.POSTGRES_URL_NON_POOLING;
    if(!direct){
        if(env.DATABASE_URL||env.POSTGRES_URL)throw new Error('Direct PostgreSQL connection required for producer ownership');
        return legacy;
    }
    try{
        const url=new URL(direct);
        if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||url.hostname.includes('-pooler.')||!url.username||!url.password||url.pathname.length<2)throw new Error();
        // Keep the URL's other driver options (including channel binding), while
        // requiring both certificate and hostname verification for hosted TLS.
        url.searchParams.set('sslmode','verify-full');
        return {connectionString:url.toString(),ssl:{rejectUnauthorized:true},enableChannelBinding:true};
    }catch{throw new Error('Invalid direct PostgreSQL configuration');}
}

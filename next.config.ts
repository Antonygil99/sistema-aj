import type { NextConfig } from 'next';
const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: { '/*': ['./prisma/supabase-root.crt'] },
  async headers(){return ['/completar','/conexiones/:path*','/mcp/:path*'].map(source=>({source,headers:[{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex, nofollow'},{key:'Content-Security-Policy',value:"frame-ancestors 'none'"},{key:'X-Frame-Options',value:'DENY'}]}));},
};
export default config;

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ['sharp', '@resvg/resvg-js', '@sparticuz/chromium', 'puppeteer-core'],
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/api/valuation/report',
          destination: '/api/valuation/report-enhanced',
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;


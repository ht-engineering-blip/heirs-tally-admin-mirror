/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  images: {
    domains: ['localhost'],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  env: {
    // Exposes the same backend host the /api/v1/* proxy routes already use
    // (API_BASE_URL, server-only) to the browser bundle, so the realtime
    // WebSocket — which the browser must open directly against the backend,
    // since that proxy is a plain HTTP forwarder and can't handle a WS
    // upgrade — can reuse it without a second env var to configure.
    API_BASE_URL: process.env.API_BASE_URL || 'https://e-invoicing-middleware.vercel.app',
  },
}

module.exports = nextConfig

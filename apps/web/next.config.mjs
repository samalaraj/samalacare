/** @type {import('next').NextConfig} */
const nextConfig = {
  // A static site: Caddy serves the files. No Node server is needed in production.
  output: 'export',
  images: { unoptimized: true },
  transpilePackages: ['@samalacare/core', 'react-native-web'],
  webpack: (config) => {
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      'react-native$': 'react-native-web',
    };
    config.resolve.extensions = ['.web.tsx', '.web.ts', '.web.js', ...config.resolve.extensions];
    config.experiments = { ...config.experiments, asyncWebAssembly: true, topLevelAwait: true };
    return config;
  },
};
export default nextConfig;

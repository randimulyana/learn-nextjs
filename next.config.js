/** @type{import('next').NextConfig} */
module.exports = {
  // output: "export",
  images: {
    remotePatterns: [
      {
        protocol: "http",
        hostname: "localhost",
        port: "1337",
        pathname: "/uploads/**",
      },
      {
        protocol: "https",
        hostname: "strapi-cms-production-d0eb18a5.up.railway.app",
        pathname: "/uploads/**",
      },
    ],
  },
};

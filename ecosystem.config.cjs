module.exports = {
  apps: [{
    name: 'shopify.fulfillment.software',
    script: './node_modules/@react-router/serve/dist/cli.js',
    args: './build/server/index.js',
    node_args: '--env-file=.env',
    env: {
      PORT: 3001,
      SHOPIFY_APP_URL: 'https://shopify.fulfillment.software',
      NODE_ENV: 'production'
    }
  }]
};

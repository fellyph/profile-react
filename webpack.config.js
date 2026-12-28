'use strict'

const path = require('path')
const HTMLPlugin = require('html-webpack-plugin')
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const CopyPlugin = require('copy-webpack-plugin')
const { GenerateSW } = require('workbox-webpack-plugin')

const socialPreview = 'social-preview.jpg'

module.exports = (_env, { mode }) => {
  const production = mode === 'production'
  return {
    mode,
    devtool: production ? false : 'source-map',
    entry: './app/assets/js/main.ts',
    output: {
      path: path.resolve(__dirname, 'build'),
      publicPath: '',
      filename: '[name]-[contenthash].js',
      assetModuleFilename: '[name]-[contenthash][ext]',
      clean: true
    },
    resolve: { extensions: ['.ts', '.tsx', '.js', '.jsx'] },
    // tests/build.test.cjs limits the compressed size instead.
    performance: { hints: false },
    module: {
      rules: [
        { test: /\.(woff2|webp|mp4|webm)$/, type: 'asset/resource' },
        { test: /\.css$/, use: [MiniCssExtractPlugin.loader, 'css-loader'] },
        { test: /\.[jt]sx?$/, exclude: /node_modules/, use: 'babel-loader' }
      ]
    },
    plugins: [
      new MiniCssExtractPlugin({ filename: 'style-[contenthash].css' }),
      new CopyPlugin({
        patterns: [
          'manifest.json',
          'icon-*.png',
          { from: `app/assets/images/${socialPreview}`, to: socialPreview },
          { from: 'node_modules/@fontsource-variable/space-grotesk/LICENSE', to: 'space-grotesk-license.txt' }
        ]
      }),
      new HTMLPlugin({
        title: 'Fellyph Cintra | Developer Relations Advocate',
        socialPreview,
        template: path.join(__dirname, 'app', 'html', 'template.html')
      }),
      ...(production ? [new GenerateSW({
        // Keep the precached HTML separate from requests that negotiate Markdown.
        modifyURLPrefix: { 'index.html': 'index.html?offline' },
        navigateFallback: 'index.html?offline',
        navigateFallbackAllowlist: [/^\/(?:index\.html)?(?:\?|$)/],
        clientsClaim: true,
        skipWaiting: true,
        exclude: [/\.(?:mp4|webm|map|txt)$/, socialPreview]
      })] : [])
    ],
    devServer: {
      static: false,
      client: { overlay: { errors: true, warnings: false } },
      hot: true,
      port: 3000
    }
  }
}

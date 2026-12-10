// Lets Jest read the ES module syntax (import/export) used in this project.
module.exports = {
  presets: [['@babel/preset-env', { targets: { node: 'current' } }]],
};

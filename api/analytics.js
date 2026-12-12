const analytics = require('../lib/analytics-api.js');
module.exports = (req, res) => analytics.handle(req, res);

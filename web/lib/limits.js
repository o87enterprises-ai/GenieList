/* Asks the database before something is produced. It holds the plan limits (db/migrations/0006_limits.sql). */
window.GLUse = function (feature, item, say, then) {
  GL.rpc('use_feature', { p_feature: feature, p_item: String(item) }).then(function (r) {
    if (r && r.allowed === false) {
      return say('That is all your ' + r.plan + ' plan includes for now. It opens again ' +
        new Date(r.next_at).toLocaleDateString() + ', or choose a bigger plan in Settings.', true);
    }
    then();
  }).catch(function (e) { say(e.message, true); });
};

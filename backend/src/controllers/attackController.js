/**
 * AttackController: Launch 500 concurrent bots stress attack
 */

const stressTestService = require('../services/stressTestService');

exports.launchAttack = async (req, res) => {
  const mode = req.body?.mode === 'NAIVE' ? 'NAIVE' : 'SKIP_LOCKED';
  const botCount = Math.min(1000, Math.max(10, Number(req.body?.botCount) || 500));

  try {
    const report = await stressTestService.runAttack(mode, botCount);
    return res.json({
      success: true,
      data: report,
      message: `Completed ${botCount} bots simulation in ${mode} mode.`
    });
  } catch (err) {
    return res.status(409).json({
      success: false,
      error: { code: "ATTACK_IN_PROGRESS", message: err.message }
    });
  }
};

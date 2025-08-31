const fs = require('fs-extra');
const path = require('path');

class ConfigManager {
  constructor(configPath = './config/ads-config.json') {
    this.configPath = path.resolve(configPath);
    this.config = null;
  }

  async load() {
    try {
      if (!await fs.pathExists(this.configPath)) {
        throw new Error(`Configuration file not found: ${this.configPath}`);
      }

      const configContent = await fs.readFile(this.configPath, 'utf8');
      this.config = JSON.parse(configContent);
      
      // Validate and normalize paths
      this.normalizePaths();
      this.validateConfig();
      
      console.log('Configuration loaded successfully');
      return this.config;
    } catch (error) {
      console.error('Error loading configuration:', error.message);
      throw error;
    }
  }

  normalizePaths() {
    if (this.config.task_folders) {
      Object.keys(this.config.task_folders).forEach(key => {
        this.config.task_folders[key] = path.resolve(this.config.task_folders[key]);
      });
    }
  }

  validateConfig() {
    const required = ['task_folders', 'complexity_weights', 'approval_thresholds'];
    
    for (const field of required) {
      if (!this.config[field]) {
        throw new Error(`Missing required configuration field: ${field}`);
      }
    }

    // Validate complexity weights sum to 1.0
    const weights = this.config.complexity_weights;
    const totalWeight = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
    if (Math.abs(totalWeight - 1.0) > 0.001) {
      console.warn(`Complexity weights sum to ${totalWeight}, should sum to 1.0`);
    }

    // Validate approval thresholds are in ascending order
    const thresholds = this.config.approval_thresholds;
    if (thresholds.auto_implement >= thresholds.email_approval ||
        thresholds.email_approval >= thresholds.manual_only) {
      throw new Error('Approval thresholds must be in ascending order');
    }
  }

  get(key) {
    if (!this.config) {
      throw new Error('Configuration not loaded. Call load() first.');
    }
    return key ? this.config[key] : this.config;
  }

  async update(updates) {
    if (!this.config) {
      throw new Error('Configuration not loaded. Call load() first.');
    }

    // Merge updates with existing config
    this.config = { ...this.config, ...updates };
    
    // Save updated configuration
    await this.save();
  }

  async save() {
    try {
      await fs.writeFile(this.configPath, JSON.stringify(this.config, null, 2));
      console.log('Configuration saved successfully');
    } catch (error) {
      console.error('Error saving configuration:', error.message);
      throw error;
    }
  }

  getTaskFolders() {
    return this.get('task_folders');
  }

  getComplexityWeights() {
    return this.get('complexity_weights');
  }

  getApprovalThresholds() {
    return this.get('approval_thresholds');
  }

  getClaudeCodeSettings() {
    return this.get('claude_code_settings');
  }

  getCronSchedule() {
    return this.get('cron_schedule');
  }

  isAutoImplementationEnabled() {
    return this.get('approval_thresholds').auto_implement > 0;
  }

  requiresEmailApproval(complexityScore) {
    const thresholds = this.getApprovalThresholds();
    return complexityScore >= thresholds.email_approval && complexityScore < thresholds.manual_only;
  }

  requiresManualApproval(complexityScore) {
    const thresholds = this.getApprovalThresholds();
    return complexityScore >= thresholds.manual_only;
  }

  canAutoImplement(complexityScore) {
    const thresholds = this.getApprovalThresholds();
    return complexityScore < thresholds.auto_implement;
  }
}

module.exports = ConfigManager;
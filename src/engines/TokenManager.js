const fs = require('fs-extra');
const path = require('path');

class TokenManager {
  constructor(config) {
    this.config = config;
    this.tokenFilePath = path.join(process.cwd(), 'logs', 'token-usage.json');
    this.sessionData = {
      tokensUsed: 0,
      requestCount: 0,
      sessionStart: new Date().toISOString(),
      lastActivity: new Date().toISOString(),
      rateLimitHits: 0,
      errors: []
    };
    
    // Token limits (conservative estimates)
    this.limits = {
      dailyTokens: config.token_limits?.daily || 150000,  // Conservative daily limit
      hourlyTokens: config.token_limits?.hourly || 10000, // Conservative hourly limit
      requestsPerMinute: config.token_limits?.rpm || 20,  // Conservative RPM
      maxTokensPerRequest: config.token_limits?.per_request || 4000,
      
      // Recovery timing
      cooldownPeriod: config.token_limits?.cooldown_minutes || 60, // Minutes to wait after limit
      checkInterval: config.token_limits?.check_interval || 30000, // Check every 30s
    };
    
    this.isLimited = false;
    this.limitEndTime = null;
    this.recentRequests = [];
    
    this.loadSessionData();
  }

  async loadSessionData() {
    try {
      await fs.ensureDir(path.dirname(this.tokenFilePath));
      
      if (await fs.pathExists(this.tokenFilePath)) {
        const data = await fs.readJson(this.tokenFilePath);
        
        // Check if this is a new day
        const today = new Date().toDateString();
        const sessionDate = new Date(data.sessionStart).toDateString();
        
        if (today === sessionDate) {
          this.sessionData = { ...this.sessionData, ...data };
        } else {
          // New day, reset daily counters
          console.log('New day detected, resetting daily token counters');
          await this.resetDailyCounters();
        }
      }
    } catch (error) {
      console.error('Error loading token session data:', error.message);
    }
  }

  async saveSessionData() {
    try {
      await fs.writeJson(this.tokenFilePath, this.sessionData, { spaces: 2 });
    } catch (error) {
      console.error('Error saving token session data:', error.message);
    }
  }

  async resetDailyCounters() {
    this.sessionData = {
      tokensUsed: 0,
      requestCount: 0,
      sessionStart: new Date().toISOString(),
      lastActivity: new Date().toISOString(),
      rateLimitHits: 0,
      errors: []
    };
    await this.saveSessionData();
  }

  estimateTokens(text) {
    // Rough estimation: ~4 characters per token for English text
    // This is conservative - actual usage may be less
    return Math.ceil(text.length / 4);
  }

  estimateRequestTokens(task, complexityAnalysis) {
    // Estimate tokens for a Claude Code request
    let totalTokens = 0;
    
    // Task description and prompt
    const promptText = `${task.title} ${task.description} ${task.acceptanceCriteria?.join(' ') || ''}`;
    totalTokens += this.estimateTokens(promptText);
    
    // System prompts and formatting
    totalTokens += 1000; // Base system prompt overhead
    
    // Expected response (based on complexity)
    const responseMultiplier = {
      1: 500,   // Simple tasks
      2: 1500,  // Medium tasks  
      3: 3000,  // Complex tasks
      4: 4000   // Very complex tasks
    };
    totalTokens += responseMultiplier[complexityAnalysis.level] || 1500;
    
    return Math.min(totalTokens, this.limits.maxTokensPerRequest);
  }

  canMakeRequest(estimatedTokens) {
    const now = new Date();
    
    // Check if we're in cooldown period
    if (this.isLimited && this.limitEndTime && now < this.limitEndTime) {
      const remainingMinutes = Math.ceil((this.limitEndTime - now) / 60000);
      return {
        allowed: false,
        reason: 'rate_limit_cooldown',
        waitMinutes: remainingMinutes,
        message: `Rate limit cooldown active. Resume in ${remainingMinutes} minutes.`
      };
    }

    // Clear old rate limit if expired
    if (this.isLimited && this.limitEndTime && now >= this.limitEndTime) {
      this.clearRateLimit();
    }

    // Check daily token limit
    if (this.sessionData.tokensUsed + estimatedTokens > this.limits.dailyTokens) {
      return {
        allowed: false,
        reason: 'daily_limit',
        waitMinutes: this.getMinutesUntilMidnight(),
        message: `Daily token limit would be exceeded. Estimated: ${estimatedTokens}, Used: ${this.sessionData.tokensUsed}, Limit: ${this.limits.dailyTokens}`
      };
    }

    // Check hourly token limit
    const hourlyUsage = this.getHourlyTokenUsage();
    if (hourlyUsage + estimatedTokens > this.limits.hourlyTokens) {
      return {
        allowed: false,
        reason: 'hourly_limit',
        waitMinutes: 60,
        message: `Hourly token limit would be exceeded. Estimated: ${estimatedTokens}, Hourly used: ${hourlyUsage}, Limit: ${this.limits.hourlyTokens}`
      };
    }

    // Check requests per minute
    const recentRequests = this.getRecentRequests(60000); // Last minute
    if (recentRequests >= this.limits.requestsPerMinute) {
      return {
        allowed: false,
        reason: 'rpm_limit',
        waitMinutes: 1,
        message: `Requests per minute limit reached: ${recentRequests}/${this.limits.requestsPerMinute}`
      };
    }

    return {
      allowed: true,
      message: `Request approved. Estimated tokens: ${estimatedTokens}`
    };
  }

  recordRequest(estimatedTokens, actualTokens = null) {
    const now = new Date();
    
    // Use actual tokens if provided, otherwise use estimate
    const tokensToRecord = actualTokens || estimatedTokens;
    
    // Update session data
    this.sessionData.tokensUsed += tokensToRecord;
    this.sessionData.requestCount++;
    this.sessionData.lastActivity = now.toISOString();
    
    // Record request timing
    this.recentRequests.push({
      timestamp: now.getTime(),
      tokens: tokensToRecord,
      estimated: estimatedTokens
    });
    
    // Clean old requests (keep only last hour)
    const oneHourAgo = now.getTime() - (60 * 60 * 1000);
    this.recentRequests = this.recentRequests.filter(req => req.timestamp > oneHourAgo);
    
    // Save session data
    this.saveSessionData();
    
    console.log(`Token usage: ${tokensToRecord} tokens (${this.sessionData.tokensUsed}/${this.limits.dailyTokens} daily)`);
  }

  recordRateLimitHit(error) {
    this.sessionData.rateLimitHits++;
    this.sessionData.errors.push({
      timestamp: new Date().toISOString(),
      type: 'rate_limit',
      message: error.message || 'Rate limit exceeded'
    });
    
    // Enter cooldown period
    this.enterRateLimit();
    this.saveSessionData();
  }

  recordError(error, context = {}) {
    this.sessionData.errors.push({
      timestamp: new Date().toISOString(),
      type: 'execution_error',
      message: error.message,
      context
    });
    
    // Check if it's a token-related error
    const tokenErrors = [
      'rate limit exceeded',
      'quota exceeded', 
      'too many requests',
      'token limit',
      'usage limit'
    ];
    
    const isTokenError = tokenErrors.some(phrase => 
      error.message.toLowerCase().includes(phrase)
    );
    
    if (isTokenError) {
      this.recordRateLimitHit(error);
    }
    
    this.saveSessionData();
  }

  enterRateLimit() {
    this.isLimited = true;
    this.limitEndTime = new Date(Date.now() + (this.limits.cooldownPeriod * 60000));
    
    console.log(`Rate limit activated. Resume at: ${this.limitEndTime.toLocaleString()}`);
  }

  clearRateLimit() {
    this.isLimited = false;
    this.limitEndTime = null;
    console.log('Rate limit cooldown cleared. Ready to resume operations.');
  }

  getHourlyTokenUsage() {
    const oneHourAgo = Date.now() - (60 * 60 * 1000);
    return this.recentRequests
      .filter(req => req.timestamp > oneHourAgo)
      .reduce((sum, req) => sum + req.tokens, 0);
  }

  getRecentRequests(timeWindowMs) {
    const cutoff = Date.now() - timeWindowMs;
    return this.recentRequests.filter(req => req.timestamp > cutoff).length;
  }

  getMinutesUntilMidnight() {
    const now = new Date();
    const midnight = new Date();
    midnight.setDate(now.getDate() + 1);
    midnight.setHours(0, 0, 0, 0);
    
    return Math.ceil((midnight - now) / 60000);
  }

  getStatus() {
    const now = new Date();
    const hourlyUsage = this.getHourlyTokenUsage();
    const recentRequests = this.getRecentRequests(60000);
    
    return {
      dailyTokensUsed: this.sessionData.tokensUsed,
      dailyTokenLimit: this.limits.dailyTokens,
      dailyTokensRemaining: this.limits.dailyTokens - this.sessionData.tokensUsed,
      hourlyTokensUsed: hourlyUsage,
      hourlyTokenLimit: this.limits.hourlyTokens,
      requestsThisMinute: recentRequests,
      requestsPerMinuteLimit: this.limits.requestsPerMinute,
      totalRequests: this.sessionData.requestCount,
      rateLimitHits: this.sessionData.rateLimitHits,
      isLimited: this.isLimited,
      limitEndTime: this.limitEndTime,
      sessionStart: this.sessionData.sessionStart,
      lastActivity: this.sessionData.lastActivity,
      canMakeRequest: !this.isLimited || (this.limitEndTime && now >= this.limitEndTime)
    };
  }

  async waitForAvailability() {
    if (!this.isLimited) {
      return true;
    }
    
    const now = new Date();
    if (this.limitEndTime && now >= this.limitEndTime) {
      this.clearRateLimit();
      return true;
    }
    
    if (this.limitEndTime) {
      const waitMs = this.limitEndTime - now;
      console.log(`Waiting ${Math.ceil(waitMs / 60000)} minutes for rate limit to clear...`);
      
      return new Promise((resolve) => {
        setTimeout(() => {
          this.clearRateLimit();
          resolve(true);
        }, waitMs);
      });
    }
    
    return false;
  }

  optimizeTaskSchedule(tasks) {
    // Sort tasks to maximize token efficiency
    return tasks.sort((a, b) => {
      const aTokens = this.estimateTokens(a.description || '');
      const bTokens = this.estimateTokens(b.description || '');
      
      // Prioritize smaller tasks when approaching limits
      const remainingTokens = this.limits.dailyTokens - this.sessionData.tokensUsed;
      
      if (remainingTokens < this.limits.dailyTokens * 0.2) {
        // Less than 20% remaining, prioritize small tasks
        return aTokens - bTokens;
      }
      
      // Otherwise, prioritize by original criteria (priority, complexity)
      const priorityOrder = { 'critical': 4, 'high': 3, 'medium': 2, 'low': 1 };
      const priorityA = priorityOrder[a.priority] || 2;
      const priorityB = priorityOrder[b.priority] || 2;
      
      return priorityB - priorityA;
    });
  }

  getRecommendedAction() {
    const status = this.getStatus();
    const remainingDaily = status.dailyTokensRemaining;
    const remainingHourly = this.limits.hourlyTokens - status.hourlyTokensUsed;
    
    if (status.isLimited) {
      return {
        action: 'wait',
        reason: 'Rate limit active',
        waitTime: this.limitEndTime ? Math.ceil((this.limitEndTime - new Date()) / 60000) : 60
      };
    }
    
    if (remainingDaily < 1000) {
      return {
        action: 'pause_until_tomorrow',
        reason: 'Daily token limit nearly exhausted',
        waitTime: this.getMinutesUntilMidnight()
      };
    }
    
    if (remainingHourly < 500) {
      return {
        action: 'slow_down',
        reason: 'Hourly token limit nearly exhausted',
        suggestion: 'Process only simple tasks for the next hour'
      };
    }
    
    if (status.requestsThisMinute >= this.limits.requestsPerMinute * 0.8) {
      return {
        action: 'rate_limit',
        reason: 'Approaching requests per minute limit',
        waitTime: 1
      };
    }
    
    return {
      action: 'continue',
      reason: 'Token usage within limits',
      remainingDaily,
      remainingHourly
    };
  }
}

module.exports = TokenManager;
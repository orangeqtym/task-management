class ComplexityScoring {
  constructor(config) {
    this.weights = config.complexity_weights;
  }

  calculateComplexity(task) {
    const scores = {
      implementation_effort: this.scoreImplementationEffort(task),
      risk_level: this.scoreRiskLevel(task),
      testing_requirements: this.scoreTestingRequirements(task),
      user_impact: this.scoreUserImpact(task)
    };

    const weightedScore = Object.entries(scores).reduce((total, [factor, score]) => {
      return total + (score * this.weights[factor]);
    }, 0);

    return {
      totalScore: Math.round(weightedScore),
      breakdown: scores,
      level: this.getComplexityLevel(weightedScore),
      factors: this.getComplexityFactors(task)
    };
  }

  scoreImplementationEffort(task) {
    let score = 10; // Base score

    // Analyze description for complexity indicators
    const description = (task.description || '').toLowerCase();
    const title = (task.title || '').toLowerCase();
    const combined = description + ' ' + title;

    // File modification indicators
    const fileKeywords = ['file', 'component', 'class', 'function', 'method'];
    const fileMatches = fileKeywords.filter(keyword => combined.includes(keyword)).length;
    score += fileMatches * 5;

    // Database-related keywords
    if (combined.match(/database|schema|migration|model|table/)) {
      score += 15;
    }

    // API-related keywords
    if (combined.match(/api|endpoint|route|service|integration/)) {
      score += 10;
    }

    // UI/Frontend keywords
    if (combined.match(/ui|interface|component|page|form|button/)) {
      score += 8;
    }

    // Architecture keywords
    if (combined.match(/architecture|refactor|redesign|restructure/)) {
      score += 20;
    }

    // Multiple system keywords
    if (combined.match(/multiple|several|various|many/)) {
      score += 10;
    }

    // Estimated lines of code based on acceptance criteria
    const criteriaCount = task.acceptanceCriteria?.length || 0;
    score += criteriaCount * 3;

    return Math.min(score, 50); // Cap at 50
  }

  scoreRiskLevel(task) {
    let score = 5; // Base score

    const description = (task.description || '').toLowerCase();
    const title = (task.title || '').toLowerCase();
    const combined = description + ' ' + title;

    // Breaking change indicators
    if (combined.match(/breaking|remove|delete|deprecated|replace/)) {
      score += 20;
    }

    // Security-related changes
    if (combined.match(/security|authentication|authorization|permission|token/)) {
      score += 15;
    }

    // External dependency indicators
    if (combined.match(/external|third-party|api|service|library|package/)) {
      score += 12;
    }

    // Data migration indicators
    if (combined.match(/migration|upgrade|version|update/)) {
      score += 10;
    }

    // Production impact keywords
    if (combined.match(/production|live|deploy|release/)) {
      score += 8;
    }

    // Task type risk assessment
    if (task.taskType === 'bug' && combined.match(/critical|urgent|hotfix/)) {
      score += 15;
    }

    return Math.min(score, 40); // Cap at 40
  }

  scoreTestingRequirements(task) {
    let score = 5; // Base score

    const description = (task.description || '').toLowerCase();
    const combined = description + ' ' + (task.title || '').toLowerCase();

    // Test complexity indicators
    if (combined.match(/test|testing|spec|unit|integration/)) {
      score += 8;
    }

    // Multiple test types needed
    if (combined.match(/unit.*integration|e2e|end-to-end/)) {
      score += 12;
    }

    // UI testing requirements
    if (combined.match(/ui|interface|frontend|user|interaction/)) {
      score += 6;
    }

    // API testing requirements
    if (combined.match(/api|endpoint|service|backend/)) {
      score += 8;
    }

    // Database testing requirements
    if (combined.match(/database|data|model|migration/)) {
      score += 10;
    }

    // Security testing requirements
    if (combined.match(/security|auth|permission|validation/)) {
      score += 10;
    }

    // Performance testing indicators
    if (combined.match(/performance|speed|optimization|load/)) {
      score += 12;
    }

    // Number of acceptance criteria affects testing
    const criteriaCount = task.acceptanceCriteria?.length || 0;
    score += criteriaCount * 2;

    return Math.min(score, 35); // Cap at 35
  }

  scoreUserImpact(task) {
    let score = 5; // Base score

    // Priority mapping
    const priorityMap = {
      'low': 2,
      'medium': 5,
      'high': 8,
      'critical': 12,
      'urgent': 10
    };
    score += priorityMap[task.priority] || 5;

    const description = (task.description || '').toLowerCase();
    const combined = description + ' ' + (task.title || '').toLowerCase();

    // User-facing features
    if (combined.match(/user|customer|client|interface|ui|ux/)) {
      score += 8;
    }

    // Core functionality impact
    if (combined.match(/core|main|primary|essential|critical/)) {
      score += 10;
    }

    // Bug impact assessment
    if (task.taskType === 'bug') {
      if (combined.match(/crash|error|fail|broken/)) {
        score += 12;
      }
      if (combined.match(/data loss|corruption|security/)) {
        score += 15;
      }
    }

    // Feature impact
    if (task.taskType === 'feature') {
      if (combined.match(/new|add|create|implement/)) {
        score += 6;
      }
    }

    return Math.min(score, 25); // Cap at 25
  }

  getComplexityLevel(score) {
    if (score <= 10) return 1;
    if (score <= 25) return 2;
    if (score <= 50) return 3;
    return 4;
  }

  getComplexityFactors(task) {
    const factors = [];
    const description = (task.description || '').toLowerCase();
    const combined = description + ' ' + (task.title || '').toLowerCase();

    if (combined.match(/database|schema|migration/)) {
      factors.push('Database changes required');
    }
    if (combined.match(/api|service|integration/)) {
      factors.push('API modifications needed');
    }
    if (combined.match(/ui|interface|frontend/)) {
      factors.push('UI changes required');
    }
    if (combined.match(/test|testing/)) {
      factors.push('Extensive testing needed');
    }
    if (combined.match(/external|third-party/)) {
      factors.push('External dependencies');
    }
    if (combined.match(/breaking|remove|replace/)) {
      factors.push('Potential breaking changes');
    }
    if (task.dependencies && task.dependencies.length > 0) {
      factors.push(`${task.dependencies.length} dependencies`);
    }
    if (task.acceptanceCriteria && task.acceptanceCriteria.length > 5) {
      factors.push('Many acceptance criteria');
    }

    return factors;
  }

  getRecommendedApproach(complexity) {
    const { level, totalScore } = complexity;
    
    const approaches = {
      1: {
        strategy: 'Direct Implementation',
        description: 'Simple change, can be implemented directly',
        recommendations: ['Single commit', 'Basic testing', 'Quick review']
      },
      2: {
        strategy: 'Standard Development',
        description: 'Moderate complexity, follow standard practices',
        recommendations: ['Feature branch', 'Unit tests', 'Code review', 'Integration testing']
      },
      3: {
        strategy: 'Careful Planning',
        description: 'Complex change requiring planning and breakdown',
        recommendations: ['Break into subtasks', 'Design review', 'Comprehensive testing', 'Staged rollout']
      },
      4: {
        strategy: 'Architecture Review Required',
        description: 'High complexity requiring architectural consideration',
        recommendations: ['Architecture review', 'Detailed planning', 'Risk assessment', 'Phased implementation', 'Manual approval required']
      }
    };

    return approaches[level];
  }
}

module.exports = ComplexityScoring;
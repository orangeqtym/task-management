const express = require('express');
const ConfigManager = require('./config/ConfigManager');
const TaskDiscovery = require('./engines/TaskDiscovery');
const ComplexityScoring = require('./engines/ComplexityScoring');
const ClaudeCodeIntegration = require('./engines/ClaudeCodeIntegration');
const DirectImplementationEngine = require('./engines/DirectImplementationEngine');
const EmailManager = require('./engines/EmailManager');
const GitIntegration = require('./engines/GitIntegration');
const TaskSlicer = require('./engines/TaskSlicer');
const TaskCreator = require('./engines/TaskCreator');
const TokenManager = require('./engines/TokenManager');
const ProjectManager = require('./engines/ProjectManager');
const MultiProjectTaskQueue = require('./engines/MultiProjectTaskQueue');
const GitHubIntegration = require('./engines/GitHubIntegration');

class AutomatedDevelopmentSystem {
  constructor() {
    this.configManager = new ConfigManager();
    this.taskDiscovery = null;
    this.complexityScoring = null;
    this.claudeCode = null;
    this.emailManager = null;
    this.gitIntegration = null;
    this.taskSlicer = null;
    this.taskCreator = null;
    this.tokenManager = null;
    this.projectManager = null;
    this.multiProjectQueue = null;
    this.githubIntegration = null;
    this.currentProject = null;
    this.isRunning = false;
  }

  async initialize() {
    try {
      console.log('Initializing Automated Development System...');
      console.log('ADS will now run from home directory and manage all projects');
      
      // Move to home directory for multi-project management
      const os = require('os');
      const homeDir = os.homedir();
      console.log(`Switching to home directory: ${homeDir}`);
      process.chdir(homeDir);
      
      // Load configuration
      const config = await this.configManager.load();
      
      // Initialize engines
      this.tokenManager = new TokenManager(config);
      this.multiProjectQueue = new MultiProjectTaskQueue(config);
      this.emailManager = new EmailManager(config);
      this.gitIntegration = new GitIntegration(config);
      this.githubIntegration = new GitHubIntegration(config);
      
      // Initialize email manager first (to process stored emails)
      await this.emailManager.initialize();
      
      // Initialize GitHub integration
      await this.githubIntegration.initialize();
      
      // Inject GitHub integration into multi-project queue
      this.multiProjectQueue.setGitHubIntegration(this.githubIntegration);
      
      // Initialize multi-project queue
      await this.multiProjectQueue.initialize();
      
      // Get the first project to work on
      this.currentProject = await this.multiProjectQueue.getNextProject();
      
      if (this.currentProject) {
        console.log(`Starting with project: ${this.currentProject.name} (${this.currentProject.taskCount} tasks)`);
        
        // Switch to project directory
        process.chdir(this.currentProject.path);
        
        // Initialize project-specific engines
        await this.initializeProjectEngines(config);
      } else {
        console.log('No projects with tasks found - running task generation');
        await this.multiProjectQueue.generateNewTasks();
        this.currentProject = await this.multiProjectQueue.getNextProject();
        
        if (this.currentProject) {
          process.chdir(this.currentProject.path);
          await this.initializeProjectEngines(config);
        } else {
          throw new Error('No projects available for processing');
        }
      }
      
      console.log('ADS initialized successfully for multi-project management');
      this.isRunning = true;
      
      return this;
    } catch (error) {
      console.error('Failed to initialize ADS:', error.message);
      throw error;
    }
  }

  async initializeProjectEngines(config) {
    // Update task folders for current project
    config.task_folders = this.currentProject.taskFolders;
    
    this.taskDiscovery = new TaskDiscovery(config);
    this.complexityScoring = new ComplexityScoring(config);
    this.claudeCode = new ClaudeCodeIntegration(config);
    this.directImplementation = new DirectImplementationEngine(config);
    this.taskSlicer = new TaskSlicer(config);
    this.taskCreator = new TaskCreator(config);
    
    // Inject dependencies
    this.directImplementation.setEmailManager(this.emailManager);
    
    // Start task discovery for current project
    await this.taskDiscovery.initialize();
    
    console.log(`Engines initialized for project: ${this.currentProject.name}`);
  }

  async processNextTask() {
    if (!this.isRunning) {
      console.log('ADS is not running');
      return null;
    }

    // Check token limits before processing
    const tokenStatus = this.tokenManager.getStatus();
    const recommendation = this.tokenManager.getRecommendedAction();
    
    if (recommendation.action === 'wait') {
      console.log(`Token limit reached: ${recommendation.reason}. Waiting ${recommendation.waitTime} minutes.`);
      await this.tokenManager.waitForAvailability();
      return null;
    }
    
    if (recommendation.action === 'pause_until_tomorrow') {
      console.log(`Daily token limit nearly exhausted. Pausing until tomorrow.`);
      return { status: 'paused_daily_limit', waitTime: recommendation.waitTime };
    }

    const taskQueue = this.taskDiscovery.getTaskQueue();
    if (taskQueue.length === 0) {
      console.log('No tasks in current project queue - switching to next project');
      return await this.switchToNextProjectWithTasks();
    }

    // Optimize task order for token efficiency
    let sortedTasks = taskQueue.filter(task => task.status === 'discovered');
    
    if (recommendation.action === 'slow_down') {
      // Filter to only simple tasks when approaching limits
      console.log('Approaching hourly token limit, prioritizing simple tasks');
      sortedTasks = sortedTasks.filter(task => {
        const estimatedTokens = this.tokenManager.estimateTokens(task.description || '');
        return estimatedTokens < 1000; // Only simple tasks
      });
    }
    
    // Apply token-aware sorting
    sortedTasks = this.tokenManager.optimizeTaskSchedule(sortedTasks);

    if (sortedTasks.length === 0) {
      console.log('No suitable tasks found for current token limits');
      return null;
    }

    const task = sortedTasks[0];
    console.log(`Processing task: ${task.title}`);

    try {
      // Calculate complexity
      const complexityAnalysis = this.complexityScoring.calculateComplexity(task);
      console.log(`Complexity: Level ${complexityAnalysis.level} (Score: ${complexityAnalysis.totalScore})`);

      task.status = 'analyzing';
      task.complexityAnalysis = complexityAnalysis;

      // Check if task should be sliced (broken down)
      const taskSlices = await this.taskSlicer.analyzeAndSlice(task, complexityAnalysis);
      
      if (taskSlices.length > 1) {
        console.log(`Task sliced into ${taskSlices.length} sub-tasks`);
        
        // Write slice files
        const writtenSlices = await this.taskSlicer.writeSlicesToFiles(taskSlices, task);
        
        // Mark original task as sliced
        task.status = 'sliced';
        task.slices = writtenSlices.map(slice => ({
          id: slice.id,
          title: slice.title,
          filePath: slice.filePath,
          order: slice.sliceInfo.order
        }));
        
        await this.taskDiscovery.moveTaskToCompleted(task);
        
        // Process the first slice instead
        console.log('Processing first slice...');
        const firstSlice = writtenSlices[0];
        if (firstSlice) {
          // Recursively process the first slice
          return await this.processTaskSlice(firstSlice);
        }
      }

      // Determine approval requirements
      if (this.configManager.requiresManualApproval(complexityAnalysis.totalScore)) {
        console.log('Task requires manual approval');
        await this.requestManualApproval(task, complexityAnalysis);
        return { task, status: 'awaiting_manual_approval' };
      }

      if (this.configManager.requiresEmailApproval(complexityAnalysis.totalScore)) {
        console.log('Task requires email approval');
        const approvalId = await this.emailManager.requestApproval(task, complexityAnalysis);
        task.status = 'awaiting_email_approval';
        task.approvalId = approvalId;
        return { task, status: 'awaiting_email_approval', approvalId };
      }

      if (this.configManager.canAutoImplement(complexityAnalysis.totalScore)) {
        console.log('Task can be auto-implemented');
        return await this.implementTask(task, complexityAnalysis);
      }

      console.log('Task complexity exceeds auto-implementation threshold');
      return { task, status: 'requires_approval' };

    } catch (error) {
      console.error(`Error processing task ${task.title}:`, error.message);
      task.status = 'error';
      task.error = error.message;
      
      await this.emailManager.sendNotification('error', `Task processing failed: ${task.title}`, {
        error: error.message,
        task_id: task.id
      });
      
      return { task, status: 'error', error: error.message };
    }
  }

  async processTaskSlice(slice) {
    console.log(`Processing task slice: ${slice.title}`);
    
    // Calculate complexity for the slice
    const sliceComplexity = this.complexityScoring.calculateComplexity(slice);
    console.log(`Slice complexity: Level ${sliceComplexity.level} (Score: ${sliceComplexity.totalScore})`);
    
    slice.complexityAnalysis = sliceComplexity;
    
    // Determine approval requirements for slice
    if (this.configManager.requiresManualApproval(sliceComplexity.totalScore)) {
      console.log('Slice requires manual approval');
      await this.requestManualApproval(slice, sliceComplexity);
      return { task: slice, status: 'awaiting_manual_approval' };
    }

    if (this.configManager.requiresEmailApproval(sliceComplexity.totalScore)) {
      console.log('Slice requires email approval');
      const approvalId = await this.emailManager.requestApproval(slice, sliceComplexity);
      slice.status = 'awaiting_email_approval';
      slice.approvalId = approvalId;
      return { task: slice, status: 'awaiting_email_approval', approvalId };
    }

    if (this.configManager.canAutoImplement(sliceComplexity.totalScore)) {
      console.log('Slice can be auto-implemented');
      return await this.implementTask(slice, sliceComplexity);
    }

    console.log('Slice complexity exceeds auto-implementation threshold');
    return { task: slice, status: 'requires_approval' };
  }

  async implementTask(task, complexityAnalysis) {
    console.log(`Implementing task: ${task.title}`);
    
    task.status = 'implementing';
    task.implementationStarted = new Date().toISOString();

    let branchName = null;

    try {
      // Check token limits before implementation
      const estimatedTokens = this.tokenManager.estimateRequestTokens(task, complexityAnalysis);
      const canProceed = this.tokenManager.canMakeRequest(estimatedTokens);
      
      if (!canProceed.allowed) {
        console.log(`Cannot implement task: ${canProceed.message}`);
        task.status = 'token_limited';
        task.tokenLimitReason = canProceed.reason;
        task.estimatedWaitMinutes = canProceed.waitMinutes;
        
        await this.emailManager.sendNotification('token_limit', `Task implementation delayed due to token limits: ${task.title}`, {
          reason: canProceed.reason,
          wait_minutes: canProceed.waitMinutes,
          estimated_tokens: estimatedTokens
        });
        
        return { task, status: 'token_limited', reason: canProceed.reason, waitMinutes: canProceed.waitMinutes };
      }

      console.log(`Token check passed: ${canProceed.message}`);

      // Create feature branch if using Git
      const isGitRepo = await this.gitIntegration.isGitRepository();
      if (isGitRepo) {
        // Check if we need to initialize GitHub repo
        await this.ensureGitHubRepository();
        
        branchName = await this.gitIntegration.createFeatureBranch(task);
        console.log(`Created feature branch: ${branchName}`);
      }

      // Try Direct Implementation Engine first (preferred method)
      console.log('Attempting direct implementation...');
      
      let result;
      try {
        // Record the token usage estimate
        this.tokenManager.recordRequest(estimatedTokens);

        // Execute task with Direct Implementation Engine
        result = await this.directImplementation.executeTask(task, complexityAnalysis);
        console.log('Direct implementation successful!');
        
      } catch (directError) {
        console.log('Direct implementation failed, trying Claude Code CLI fallback...');
        
        // Fallback to Claude Code CLI if available
        const claudeAvailable = await this.claudeCode.checkClaudeCodeAvailability();
        if (!claudeAvailable) {
          throw new Error(`Both implementation methods failed. Direct: ${directError.message}, CLI: Claude Code is not available`);
        }

        // Execute task with Claude Code CLI
        result = await this.claudeCode.executeTask(task, complexityAnalysis);
      }
      
      if (result.success) {
        // Run tests if configured
        let testResults = { success: true };
        if (isGitRepo) {
          testResults = await this.gitIntegration.runTests();
          if (!testResults.success) {
            throw new Error(`Tests failed: ${testResults.error}`);
          }
        }

        // Commit changes if in Git repository
        if (isGitRepo && branchName) {
          await this.gitIntegration.commitChanges(task);
          
          // Create pull request
          const prResult = await this.gitIntegration.createPullRequest(task, branchName);
          if (prResult) {
            task.pullRequest = prResult;
            console.log(`Pull request created: ${prResult.url}`);
            
            // Request reviews if configured
            const reviewers = this.configManager.get('reviewers');
            if (reviewers && reviewers.length > 0) {
              await this.gitIntegration.requestReview(prResult.url, reviewers);
            }
          }
        }

        task.status = isGitRepo ? 'pr_created' : 'completed';
        task.implementationCompleted = new Date().toISOString();
        task.executionResult = result;
        task.testResults = testResults;
        
        // Move task to completed folder only if not using PR workflow
        if (!isGitRepo) {
          await this.taskDiscovery.moveTaskToCompleted(task);
        }
        
        // Send success notification
        await this.emailManager.sendNotification('success', `Task completed: ${task.title}`, {
          execution_time: result.executionTime,
          attempts: result.attempt,
          pull_request: task.pullRequest?.url || null,
          tests_passed: testResults.success
        });
        
        console.log(`Task completed successfully: ${task.title}`);
        return { task, status: task.status, result, pullRequest: task.pullRequest };
      } else {
        task.status = 'failed';
        task.implementationFailed = new Date().toISOString();
        task.executionError = result;
        
        // Send failure notification
        await this.emailManager.sendNotification('failure', `Task failed: ${task.title}`, {
          error: result.error,
          attempts: result.attempts
        });
        
        console.log(`Task failed: ${task.title} - ${result.error}`);
        return { task, status: 'failed', error: result.error };
      }
      
    } catch (error) {
      // Handle token/rate limit errors specially
      if (error.isTokenError) {
        console.error(`Token/Rate limit error for ${task.title}:`, error.message);
        this.tokenManager.recordRateLimitHit(error);
        
        task.status = 'token_error';
        task.tokenError = error.message;
        
        await this.emailManager.sendNotification('token_error', `Token limit hit during implementation: ${task.title}`, {
          error: error.message,
          cooldown_minutes: this.tokenManager.limits.cooldownPeriod
        });
        
        return { task, status: 'token_error', error: error.message };
      }
      
      task.status = 'error';
      task.implementationError = error.message;
      
      console.error(`Implementation error for ${task.title}:`, error.message);
      
      this.tokenManager.recordError(error, { taskId: task.id, taskTitle: task.title });
      
      await this.emailManager.sendNotification('error', `Implementation error: ${task.title}`, {
        error: error.message
      });
      
      return { task, status: 'error', error: error.message };
    }
  }

  async requestManualApproval(task, complexityAnalysis) {
    console.log(`Requesting manual approval for: ${task.title}`);
    task.status = 'manual_approval_required';
    
    await this.emailManager.sendNotification('manual_approval', `Manual approval required: ${task.title}`, {
      complexity_level: complexityAnalysis.level,
      complexity_score: complexityAnalysis.totalScore,
      factors: complexityAnalysis.factors.join(', ')
    });
  }

  async handleApprovalResponse(approvalId, response) {
    try {
      const approval = await this.emailManager.processEmailReply(approvalId, response);
      const task = approval.task;
      
      switch (approval.status) {
        case 'approved':
          console.log(`Task approved: ${task.title}`);
          return await this.implementTask(task, approval.complexityAnalysis);
          
        case 'rejected':
          console.log(`Task rejected: ${task.title}`);
          task.status = 'rejected';
          await this.taskDiscovery.moveTaskToCompleted(task);
          return { task, status: 'rejected' };
          
        case 'deferred':
          console.log(`Task deferred: ${task.title}`);
          task.status = 'deferred';
          return { task, status: 'deferred' };
          
        case 'modify':
          console.log(`Task modification requested: ${task.title}`);
          task.status = 'modification_requested';
          task.modificationRequest = approval.response;
          return { task, status: 'modification_requested' };
          
        default:
          console.log(`Unknown approval response: ${approval.status}`);
          return { task, status: 'unknown_response' };
      }
    } catch (error) {
      console.error('Error handling approval response:', error.message);
      throw error;
    }
  }

  getStatus() {
    const taskQueue = this.taskDiscovery ? this.taskDiscovery.getTaskQueue() : [];
    const pendingApprovals = this.emailManager ? this.emailManager.getAllPendingApprovals() : [];
    const tokenStatus = this.tokenManager ? this.tokenManager.getStatus() : null;
    const currentProject = this.projectManager ? this.projectManager.getCurrentProject() : null;
    
    return {
      isRunning: this.isRunning,
      tasksInQueue: taskQueue.length,
      tasksByStatus: this.getTasksByStatus(taskQueue),
      pendingApprovals: pendingApprovals.length,
      lastProcessed: this.lastProcessed || null,
      tokenStatus: tokenStatus ? {
        dailyUsed: tokenStatus.dailyTokensUsed,
        dailyLimit: tokenStatus.dailyTokenLimit,
        dailyRemaining: tokenStatus.dailyTokensRemaining,
        hourlyUsed: tokenStatus.hourlyTokensUsed,
        isLimited: tokenStatus.isLimited,
        limitEndTime: tokenStatus.limitEndTime,
        canMakeRequest: tokenStatus.canMakeRequest,
        totalRequests: tokenStatus.totalRequests,
        rateLimitHits: tokenStatus.rateLimitHits
      } : null,
      currentProject: currentProject ? {
        name: currentProject.name,
        type: currentProject.type,
        path: currentProject.path,
        status: currentProject.status
      } : null
    };
  }

  getTasksByStatus(tasks) {
    const statusCount = {};
    tasks.forEach(task => {
      statusCount[task.status] = (statusCount[task.status] || 0) + 1;
    });
    return statusCount;
  }

  async switchToNextProjectWithTasks() {
    console.log('Switching to next project with available tasks...');
    
    try {
      // Refresh task counts for all projects
      await this.multiProjectQueue.refreshProjectTaskCounts();
      
      // Get next project
      const nextProject = await this.multiProjectQueue.getNextProject();
      
      if (!nextProject) {
        console.log('No projects with tasks available - generating new tasks');
        await this.multiProjectQueue.generateNewTasks();
        
        // Try again after generating tasks
        const projectAfterGeneration = await this.multiProjectQueue.getNextProject();
        if (!projectAfterGeneration) {
          return { status: 'no_projects_available', message: 'No projects available for processing' };
        }
        
        return await this.switchToProject(projectAfterGeneration);
      }
      
      return await this.switchToProject(nextProject);
      
    } catch (error) {
      console.error('Error switching projects:', error.message);
      return { status: 'error', error: error.message };
    }
  }

  async switchToProject(project) {
    console.log(`Switching to project: ${project.name} at ${project.path}`);
    
    try {
      // Update current project
      this.currentProject = project;
      
      // Change working directory
      process.chdir(project.path);
      console.log(`Working directory changed to: ${process.cwd()}`);
      
      // Re-initialize engines for new project
      const config = await this.configManager.load();
      await this.initializeProjectEngines(config);
      
      console.log(`Successfully switched to ${project.name} (${project.taskCount} tasks)`);
      
      // Send notification about project switch
      await this.emailManager.sendNotification('project_switch', `Switched to project: ${project.name}`, {
        project_name: project.name,
        project_type: project.type,
        task_count: project.taskCount,
        project_path: project.path
      });
      
      return { 
        status: 'project_switched', 
        project: project.name, 
        taskCount: project.taskCount,
        path: project.path
      };
      
    } catch (error) {
      console.error(`Error switching to project ${project.name}:`, error.message);
      throw error;
    }
  }

  async generateDailyTasks() {
    console.log('Generating daily task suggestions...');
    
    try {
      const createdTasks = await this.taskCreator.generateDailyTaskSuggestions();
      
      await this.emailManager.sendNotification('task_generation', `Generated ${createdTasks.length} new task suggestions`, {
        task_count: createdTasks.length,
        task_titles: createdTasks.map(t => t.title).join(', ')
      });
      
      console.log(`Daily task generation completed: ${createdTasks.length} tasks created`);
      return createdTasks;
    } catch (error) {
      console.error('Error generating daily tasks:', error.message);
      
      await this.emailManager.sendNotification('error', 'Failed to generate daily tasks', {
        error: error.message
      });
      
      throw error;
    }
  }

  async generateThematicTasks(theme, count = 3) {
    console.log(`Generating themed tasks: ${theme}`);
    
    try {
      const createdTasks = await this.taskCreator.generateThematicTasks(theme, count);
      
      await this.emailManager.sendNotification('task_generation', `Generated ${createdTasks.length} ${theme} tasks`, {
        theme,
        task_count: createdTasks.length,
        task_titles: createdTasks.map(t => t.title).join(', ')
      });
      
      return createdTasks;
    } catch (error) {
      console.error(`Error generating themed tasks for ${theme}:`, error.message);
      throw error;
    }
  }

  async ensureGitHubRepository() {
    try {
      // Check if we have a remote origin
      await this.gitIntegration.executeGitCommand('remote', ['get-url', 'origin']);
      // Remote exists, we're good
      return true;
    } catch (error) {
      // No remote origin, check if we should create a GitHub repo
      console.log('No remote origin found - checking if GitHub repo should be created');
      
      if (!this.currentProject) {
        return false;
      }

      const repoName = this.currentProject.name;
      const hasChanges = await this.hasUncommittedChanges();
      
      if (hasChanges) {
        console.log(`Creating GitHub repository for ${repoName}`);
        
        try {
          const repoResult = await this.githubIntegration.createRepository(repoName, {
            description: `Automated Development System project: ${repoName}`,
            private: false,
            initWithReadme: false
          });
          
          if (repoResult.success) {
            // Initialize local repository and connect to GitHub
            await this.githubIntegration.connectExistingRepository(this.currentProject, repoResult);
            
            await this.emailManager.sendNotification('repo_created', `GitHub repository created: ${repoName}`, {
              repository_url: repoResult.url,
              project_name: repoName
            });
            
            console.log(`GitHub repository created and connected: ${repoResult.url}`);
            return true;
          }
        } catch (createError) {
          console.warn('Could not create GitHub repository:', createError.message);
          return false;
        }
      }
      
      return false;
    }
  }

  async hasUncommittedChanges() {
    try {
      const status = await this.gitIntegration.executeGitCommand('status', ['--porcelain']);
      return status.stdout.trim().length > 0;
    } catch (error) {
      return false;
    }
  }

  async runTaskCreationCycle() {
    // Run task creation if no pending tasks or periodically
    const taskQueue = this.taskDiscovery.getTaskQueue();
    const pendingTasks = taskQueue.filter(task => 
      ['discovered', 'analyzing', 'implementing'].includes(task.status)
    );

    if (pendingTasks.length < 3) {
      console.log('Low pending task count, generating new tasks...');
      await this.generateDailyTasks();
    }
  }

  async stop() {
    console.log('Stopping Automated Development System...');
    
    if (this.taskDiscovery) {
      this.taskDiscovery.stop();
    }
    
    this.isRunning = false;
    console.log('ADS stopped');
  }
}

// If run directly, start the system
if (require.main === module) {
  const ads = new AutomatedDevelopmentSystem();
  
  ads.initialize().then(() => {
    console.log('ADS is running. Press Ctrl+C to stop.');
    
    // Process tasks every 30 seconds
    const processInterval = setInterval(async () => {
      try {
        const result = await ads.processNextTask();
        if (result) {
          console.log(`Task processed: ${result.status}`);
        }
      } catch (error) {
        console.error('Error in processing loop:', error.message);
      }
    }, 30000);

    // Run task creation cycle every 10 minutes
    const creationInterval = setInterval(async () => {
      try {
        await ads.runTaskCreationCycle();
      } catch (error) {
        console.error('Error in task creation cycle:', error.message);
      }
    }, 600000); // 10 minutes
    
    // Handle shutdown
    process.on('SIGINT', async () => {
      console.log('\nShutting down...');
      clearInterval(processInterval);
      clearInterval(creationInterval);
      await ads.stop();
      process.exit(0);
    });
  }).catch(error => {
    console.error('Failed to start ADS:', error.message);
    process.exit(1);
  });
}

module.exports = AutomatedDevelopmentSystem;
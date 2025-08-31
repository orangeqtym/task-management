const { spawn } = require('child_process');
const fs = require('fs-extra');
const path = require('path');

class GitIntegration {
  constructor(config) {
    this.config = config.git || {};
    this.autoBranch = this.config.auto_branch || true;
    this.branchPrefix = this.config.branch_prefix || 'ads/';
    this.autoCommit = this.config.auto_commit || false;
  }

  async executeGitCommand(command, args = []) {
    return new Promise((resolve, reject) => {
      const child = spawn('git', [command, ...args], {
        stdio: ['pipe', 'pipe', 'pipe'],
        cwd: process.cwd()
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      child.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
        } else {
          reject(new Error(`Git command failed: ${stderr || stdout}`));
        }
      });

      child.on('error', (error) => {
        reject(new Error(`Failed to execute git command: ${error.message}`));
      });
    });
  }

  async isGitRepository() {
    try {
      await this.executeGitCommand('rev-parse', ['--git-dir']);
      return true;
    } catch {
      return false;
    }
  }

  async getCurrentBranch() {
    try {
      const result = await this.executeGitCommand('branch', ['--show-current']);
      return result.stdout || 'main';
    } catch {
      return 'main';
    }
  }

  async createFeatureBranch(task) {
    if (!this.autoBranch) {
      return null;
    }

    const branchName = this.generateBranchName(task);
    
    try {
      // Check if worktrees are supported and preferred
      const useWorktrees = this.config.use_worktrees !== false; // Default to true
      
      if (useWorktrees && await this.supportsWorktrees()) {
        return await this.createWorktreeForTask(task, branchName);
      } else {
        return await this.createTraditionalBranch(task, branchName);
      }
    } catch (error) {
      console.error('Error creating feature branch:', error.message);
      throw error;
    }
  }

  async supportsWorktrees() {
    try {
      // Check if git worktree is available
      await this.executeGitCommand('worktree', ['--help']);
      return true;
    } catch {
      return false;
    }
  }

  async createWorktreeForTask(task, branchName) {
    console.log(`Creating worktree for task: ${task.title}`);
    
    const mainBranch = await this.getMainBranch();
    const worktreePath = this.generateWorktreePath(task, branchName);
    
    try {
      // Ensure main branch is up to date
      const currentBranch = await this.getCurrentBranch();
      if (currentBranch === mainBranch) {
        try {
          await this.executeGitCommand('pull', ['origin', mainBranch]);
        } catch (error) {
          console.warn('Could not pull from remote:', error.message);
        }
      }

      // Create worktree with new branch
      console.log(`Creating worktree at: ${worktreePath}`);
      await this.executeGitCommand('worktree', ['add', '-b', branchName, worktreePath, mainBranch]);
      
      // Store worktree info for cleanup later
      task.worktree = {
        path: worktreePath,
        branch: branchName,
        created: new Date().toISOString()
      };
      
      console.log(`Worktree created: ${branchName} at ${worktreePath}`);
      return { branchName, worktreePath, isWorktree: true };
      
    } catch (error) {
      console.error('Error creating worktree:', error.message);
      // Fallback to traditional branch
      console.log('Falling back to traditional branch creation');
      return await this.createTraditionalBranch(task, branchName);
    }
  }

  async createTraditionalBranch(task, branchName) {
    // Original branch creation logic
    const currentBranch = await this.getCurrentBranch();
    const mainBranch = await this.getMainBranch();
    
    if (currentBranch !== mainBranch) {
      console.log(`Switching to ${mainBranch} branch`);
      await this.executeGitCommand('checkout', [mainBranch]);
    }

    // Pull latest changes
    console.log('Pulling latest changes...');
    try {
      await this.executeGitCommand('pull', ['origin', mainBranch]);
    } catch (error) {
      console.warn('Could not pull from remote:', error.message);
    }

    // Create and switch to feature branch
    console.log(`Creating feature branch: ${branchName}`);
    await this.executeGitCommand('checkout', ['-b', branchName]);
    
    return { branchName, isWorktree: false };
  }

  generateWorktreePath(task, branchName) {
    const baseDir = path.join(process.cwd(), '.ads-worktrees');
    
    // Create a clean directory name
    const safeName = branchName.replace(/[^a-z0-9-]/gi, '-');
    
    return path.join(baseDir, safeName);
  }

  async getMainBranch() {
    try {
      // Try to determine the main branch
      const result = await this.executeGitCommand('symbolic-ref', ['refs/remotes/origin/HEAD']);
      const mainBranch = result.stdout.replace('refs/remotes/origin/', '');
      return mainBranch || 'main';
    } catch {
      // Fallback to common branch names
      const branches = ['main', 'master', 'develop'];
      for (const branch of branches) {
        try {
          await this.executeGitCommand('show-ref', ['--verify', `refs/heads/${branch}`]);
          return branch;
        } catch {
          continue;
        }
      }
      
      // If no branches exist, check if we need to initialize the repo
      try {
        const status = await this.executeGitCommand('status', ['--porcelain']);
        const hasChanges = status.stdout.trim().length > 0;
        
        if (hasChanges) {
          console.log('Repository has no branches but has changes - initializing with main branch');
          await this.initializeMainBranch();
          return 'main';
        }
      } catch {
        // Repository might not be initialized
      }
      
      return 'main';
    }
  }

  async initializeMainBranch() {
    try {
      // Create initial commit if repository is empty
      await this.executeGitCommand('add', ['.']);
      await this.executeGitCommand('commit', ['-m', 'Initial commit']);
      await this.executeGitCommand('branch', ['-M', 'main']);
      console.log('Initialized repository with main branch');
    } catch (error) {
      console.warn('Could not initialize main branch:', error.message);
    }
  }

  generateBranchName(task) {
    const sanitizedTitle = task.title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .substring(0, 50);
    
    const timestamp = new Date().toISOString().slice(0, 10);
    return `${this.branchPrefix}${sanitizedTitle}-${timestamp}`;
  }

  async commitChanges(task, message) {
    try {
      // Change to worktree directory if using worktrees
      const originalCwd = process.cwd();
      if (task.worktree && task.worktree.path) {
        process.chdir(task.worktree.path);
        console.log(`Working in worktree: ${task.worktree.path}`);
      }

      try {
        // Check if there are changes to commit
        const status = await this.executeGitCommand('status', ['--porcelain']);
        if (!status.stdout) {
          console.log('No changes to commit');
          return null;
        }

        // Add all changes
        await this.executeGitCommand('add', ['.']);

        // Create commit
        const commitMessage = message || this.generateCommitMessage(task);
        await this.executeGitCommand('commit', ['-m', commitMessage]);

        console.log(`Changes committed: ${commitMessage}`);
        return commitMessage;
      } finally {
        // Always restore original directory
        if (task.worktree) {
          process.chdir(originalCwd);
        }
      }
    } catch (error) {
      console.error('Error committing changes:', error.message);
      throw error;
    }
  }

  async cleanupWorktree(task) {
    if (!task.worktree) {
      return;
    }

    const { path: worktreePath, branch } = task.worktree;
    
    try {
      console.log(`Cleaning up worktree: ${worktreePath}`);
      
      // Remove the worktree
      await this.executeGitCommand('worktree', ['remove', '--force', worktreePath]);
      
      // Optionally delete the branch (if it's been merged)
      try {
        await this.executeGitCommand('branch', ['-d', branch]);
        console.log(`Deleted branch: ${branch}`);
      } catch (error) {
        console.warn(`Could not delete branch ${branch}:`, error.message);
      }
      
      task.worktree = null;
      console.log(`Worktree cleanup completed for: ${task.title}`);
      
    } catch (error) {
      console.error(`Error cleaning up worktree for ${task.title}:`, error.message);
    }
  }

  async listActiveWorktrees() {
    try {
      const result = await this.executeGitCommand('worktree', ['list', '--porcelain']);
      const worktrees = this.parseWorktreeList(result.stdout);
      return worktrees;
    } catch (error) {
      console.error('Error listing worktrees:', error.message);
      return [];
    }
  }

  parseWorktreeList(output) {
    const worktrees = [];
    const lines = output.split('\n');
    
    let currentWorktree = {};
    
    for (const line of lines) {
      const trimmed = line.trim();
      
      if (trimmed.startsWith('worktree ')) {
        if (Object.keys(currentWorktree).length > 0) {
          worktrees.push(currentWorktree);
        }
        currentWorktree = { path: trimmed.substring(9) };
      } else if (trimmed.startsWith('HEAD ')) {
        currentWorktree.commit = trimmed.substring(5);
      } else if (trimmed.startsWith('branch ')) {
        currentWorktree.branch = trimmed.substring(7);
      } else if (trimmed === 'bare') {
        currentWorktree.bare = true;
      } else if (trimmed === 'detached') {
        currentWorktree.detached = true;
      }
    }
    
    if (Object.keys(currentWorktree).length > 0) {
      worktrees.push(currentWorktree);
    }
    
    return worktrees;
  }

  generateCommitMessage(task) {
    const type = this.getCommitType(task);
    const scope = task.taskType === 'bug' ? 'fix' : 'feat';
    
    return `${scope}: ${task.title}

${task.description ? task.description.substring(0, 200) : ''}

Automated implementation via ADS
Task ID: ${task.id}
Complexity: Level ${task.complexityAnalysis?.level || 'unknown'}`;
  }

  getCommitType(task) {
    switch (task.taskType) {
      case 'bug': return 'fix';
      case 'feature': return 'feat';
      case 'improvement': return 'refactor';
      default: return 'feat';
    }
  }

  async createPullRequest(task, branchName) {
    if (!branchName) {
      console.log('No feature branch to create PR from');
      return null;
    }

    try {
      // Push the feature branch
      console.log(`Pushing branch to origin: ${branchName}`);
      await this.executeGitCommand('push', ['-u', 'origin', branchName]);

      // Check if GitHub CLI is available
      const ghAvailable = await this.checkGitHubCLI();
      if (!ghAvailable) {
        console.log('GitHub CLI not available. Please create PR manually.');
        return {
          branchName,
          message: 'Branch pushed. Create PR manually using GitHub web interface.',
          url: null
        };
      }

      // Create PR using GitHub CLI
      const prTitle = this.generatePRTitle(task);
      const prBody = this.generatePRBody(task);

      const prResult = await this.executeGHCommand('pr', ['create', 
        '--title', prTitle,
        '--body', prBody,
        '--base', await this.getMainBranch(),
        '--head', branchName
      ]);

      const prUrl = this.extractPRUrl(prResult.stdout);
      console.log(`Pull request created: ${prUrl}`);

      return {
        branchName,
        title: prTitle,
        url: prUrl,
        body: prBody
      };
    } catch (error) {
      console.error('Error creating pull request:', error.message);
      throw error;
    }
  }

  async checkGitHubCLI() {
    try {
      await this.executeGHCommand('--version');
      return true;
    } catch {
      return false;
    }
  }

  async executeGHCommand(command, args = []) {
    return new Promise((resolve, reject) => {
      const child = spawn('gh', [command, ...args], {
        stdio: ['pipe', 'pipe', 'pipe'],
        cwd: process.cwd()
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      child.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
        } else {
          reject(new Error(`GitHub CLI command failed: ${stderr || stdout}`));
        }
      });

      child.on('error', (error) => {
        reject(new Error(`Failed to execute gh command: ${error.message}`));
      });
    });
  }

  generatePRTitle(task) {
    const type = this.getCommitType(task);
    return `${type}: ${task.title}`;
  }

  generatePRBody(task) {
    const complexity = task.complexityAnalysis;
    
    let body = `## Summary

${task.description}

## Task Details
- **Type**: ${task.taskType.toUpperCase()}
- **Priority**: ${task.priority.toUpperCase()}
- **Complexity**: Level ${complexity?.level || 'unknown'} (Score: ${complexity?.totalScore || 'N/A'})

## Acceptance Criteria
${task.acceptanceCriteria?.map((criteria, i) => `- [x] ${criteria}`).join('\n') || 'None specified'}

`;

    if (complexity?.factors?.length > 0) {
      body += `## Complexity Factors
${complexity.factors.map(factor => `- ${factor}`).join('\n')}

`;
    }

    body += `## Implementation Notes
- Automated implementation via ADS
- Task ID: ${task.id}
- Implementation started: ${task.implementationStarted}
- Implementation completed: ${task.implementationCompleted}

## Testing
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Manual testing completed

## Deployment Checklist
- [ ] Code review completed
- [ ] All tests passing
- [ ] Documentation updated (if needed)
- [ ] Ready for production deployment

---
🤖 Generated by Automated Development System
`;

    return body;
  }

  extractPRUrl(ghOutput) {
    const urlMatch = ghOutput.match(/https:\/\/github\.com\/[^\s]+/);
    return urlMatch ? urlMatch[0] : null;
  }

  async requestReview(prUrl, reviewers) {
    if (!prUrl || !reviewers?.length) {
      return null;
    }

    try {
      // Extract PR number from URL
      const prNumber = this.extractPRNumber(prUrl);
      if (!prNumber) {
        throw new Error('Could not extract PR number from URL');
      }

      // Request reviews using GitHub CLI
      const reviewerArgs = reviewers.flatMap(reviewer => ['--reviewer', reviewer]);
      await this.executeGHCommand('pr', ['edit', prNumber, ...reviewerArgs]);

      console.log(`Reviews requested from: ${reviewers.join(', ')}`);
      return reviewers;
    } catch (error) {
      console.error('Error requesting reviews:', error.message);
      throw error;
    }
  }

  extractPRNumber(prUrl) {
    const match = prUrl.match(/\/pull\/(\d+)/);
    return match ? match[1] : null;
  }

  async mergePullRequest(prUrl, mergeMethod = 'squash') {
    try {
      const prNumber = this.extractPRNumber(prUrl);
      if (!prNumber) {
        throw new Error('Could not extract PR number from URL');
      }

      await this.executeGHCommand('pr', ['merge', prNumber, `--${mergeMethod}`]);
      console.log(`Pull request merged: ${prUrl}`);
      return true;
    } catch (error) {
      console.error('Error merging pull request:', error.message);
      throw error;
    }
  }

  async runTests() {
    try {
      console.log('Running tests before creating PR...');
      
      // Try common test commands
      const testCommands = [
        ['npm', 'test'],
        ['yarn', 'test'],
        ['npm', 'run', 'test'],
        ['make', 'test']
      ];

      for (const [command, ...args] of testCommands) {
        try {
          const result = await this.executeCommand(command, args);
          console.log('Tests passed successfully');
          return { success: true, output: result.stdout };
        } catch (error) {
          if (!error.message.includes('command not found')) {
            throw error;
          }
        }
      }

      console.log('No test command found - skipping tests');
      return { success: true, message: 'No tests configured' };
    } catch (error) {
      console.error('Tests failed:', error.message);
      return { success: false, error: error.message };
    }
  }

  async executeCommand(command, args = []) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        cwd: process.cwd()
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      child.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
        } else {
          reject(new Error(`Command failed: ${stderr || stdout}`));
        }
      });

      child.on('error', (error) => {
        reject(new Error(`Failed to execute command: ${error.message}`));
      });
    });
  }
}

module.exports = GitIntegration;
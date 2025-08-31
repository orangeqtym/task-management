const { spawn } = require('child_process');
const fs = require('fs-extra');
const path = require('path');

class ClaudeCodeIntegration {
  constructor(config) {
    this.config = config.claude_code_settings;
    this.maxExecutionTime = this.config.max_execution_time * 1000; // Convert to milliseconds
    this.retryAttempts = this.config.retry_attempts;
    this.testBeforeDeploy = this.config.test_before_deploy;
  }

  async executeTask(task, complexityAnalysis) {
    console.log(`Starting Claude Code execution for task: ${task.title}`);
    
    const prompt = this.buildPrompt(task, complexityAnalysis);
    const executionPlan = this.createExecutionPlan(task, complexityAnalysis);
    
    let attempt = 1;
    let lastError = null;

    while (attempt <= this.retryAttempts) {
      try {
        console.log(`Attempt ${attempt}/${this.retryAttempts}`);
        
        const result = await this.runClaudeCode(prompt, executionPlan);
        
        if (this.testBeforeDeploy) {
          const testResults = await this.runTests();
          if (!testResults.success) {
            throw new Error(`Tests failed: ${testResults.error}`);
          }
        }
        
        return {
          success: true,
          result,
          attempt,
          executionTime: result.executionTime
        };
        
      } catch (error) {
        lastError = error;
        console.error(`Attempt ${attempt} failed:`, error.message);
        
        if (attempt < this.retryAttempts) {
          console.log('Retrying...');
          await this.delay(2000 * attempt); // Exponential backoff
        }
        
        attempt++;
      }
    }
    
    return {
      success: false,
      error: lastError.message,
      attempts: this.retryAttempts
    };
  }

  buildPrompt(task, complexityAnalysis) {
    const { level, factors, totalScore } = complexityAnalysis;
    
    let prompt = `# Task Implementation Request

## Task Details
- **Title**: ${task.title}
- **Type**: ${task.taskType}
- **Priority**: ${task.priority}
- **Complexity Level**: ${level} (Score: ${totalScore})

## Description
${task.description}

## Acceptance Criteria
${task.acceptanceCriteria.map((criteria, i) => `${i + 1}. ${criteria}`).join('\n')}

## Complexity Factors
${factors.map(factor => `- ${factor}`).join('\n')}

## Implementation Guidelines
${this.getImplementationGuidelines(level)}

## Dependencies
${task.dependencies.length > 0 ? task.dependencies.map(dep => `- ${dep}`).join('\n') : 'None'}

## Instructions
Please implement this task following best practices. Ensure all acceptance criteria are met and include appropriate tests.
`;

    if (level >= 3) {
      prompt += `\n## Special Considerations
This is a complex task (Level ${level}). Please:
- Break down the implementation into smaller steps
- Create a detailed plan before starting
- Consider potential risks and edge cases
- Implement comprehensive testing
`;
    }

    return prompt;
  }

  createExecutionPlan(task, complexityAnalysis) {
    const { level } = complexityAnalysis;
    
    const basePlan = {
      createBranch: level >= 2,
      runTests: this.testBeforeDeploy,
      createCommit: level >= 2,
      requiresReview: level >= 3
    };

    return basePlan;
  }

  getImplementationGuidelines(level) {
    const guidelines = {
      1: '- Keep changes minimal and focused\n- Use existing patterns where possible\n- Single commit is acceptable',
      2: '- Create a feature branch\n- Follow existing code conventions\n- Add unit tests\n- Create descriptive commits',
      3: '- Plan the implementation carefully\n- Break into logical commits\n- Add comprehensive tests\n- Update documentation if needed\n- Consider backward compatibility',
      4: '- Requires architectural review\n- Create detailed implementation plan\n- Extensive testing required\n- Consider impact on existing systems\n- Document all changes thoroughly'
    };
    
    return guidelines[level] || guidelines[2];
  }

  async runClaudeCode(prompt, executionPlan) {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      
      // Create temporary prompt file
      const tempDir = path.join(process.cwd(), 'temp');
      fs.ensureDirSync(tempDir);
      const promptFile = path.join(tempDir, `prompt-${Date.now()}.md`);
      
      fs.writeFileSync(promptFile, prompt);
      
      const child = spawn('claude-code', [promptFile], {
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: this.maxExecutionTime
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
        const executionTime = Date.now() - startTime;
        
        // Clean up temp file
        fs.removeSync(promptFile);
        
        if (code === 0) {
          resolve({
            stdout,
            stderr,
            executionTime,
            exitCode: code
          });
        } else {
          // Check if it's a token/rate limit error
        const errorText = stderr.toLowerCase();
        if (errorText.includes('rate limit') || errorText.includes('quota') || errorText.includes('token')) {
          const tokenError = new Error(`Token/Rate limit error: ${stderr}`);
          tokenError.isTokenError = true;
          reject(tokenError);
        } else {
          reject(new Error(`Claude Code exited with code ${code}: ${stderr}`));
        }
        }
      });

      child.on('error', (error) => {
        fs.removeSync(promptFile);
        reject(new Error(`Failed to start Claude Code: ${error.message}`));
      });

      // Handle timeout
      setTimeout(() => {
        child.kill('SIGKILL');
        fs.removeSync(promptFile);
        reject(new Error('Claude Code execution timed out'));
      }, this.maxExecutionTime);
    });
  }

  async runTests() {
    return new Promise((resolve) => {
      // Try common test commands
      const testCommands = ['npm test', 'yarn test', 'npm run test', 'make test'];
      
      const runTest = async (command) => {
        try {
          const child = spawn('sh', ['-c', command], {
            stdio: ['pipe', 'pipe', 'pipe'],
            timeout: 60000 // 1 minute timeout for tests
          });

          let stdout = '';
          let stderr = '';

          child.stdout.on('data', (data) => {
            stdout += data.toString();
          });

          child.stderr.on('data', (data) => {
            stderr += data.toString();
          });

          return new Promise((resolveTest) => {
            child.on('close', (code) => {
              resolveTest({
                success: code === 0,
                stdout,
                stderr,
                command,
                exitCode: code
              });
            });

            child.on('error', (error) => {
              resolveTest({
                success: false,
                error: error.message,
                command
              });
            });
          });
        } catch (error) {
          return {
            success: false,
            error: error.message,
            command
          };
        }
      };

      // Try test commands sequentially
      (async () => {
        for (const command of testCommands) {
          const result = await runTest(command);
          if (result.success || result.exitCode !== 127) { // Not "command not found"
            resolve(result);
            return;
          }
        }
        
        // No test command found or all failed
        resolve({
          success: true, // Don't fail if no tests are configured
          message: 'No test command found - skipping tests'
        });
      })();
    });
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async checkClaudeCodeAvailability() {
    return new Promise((resolve) => {
      const child = spawn('claude-code', ['--version'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      child.on('close', (code) => {
        resolve(code === 0);
      });

      child.on('error', () => {
        resolve(false);
      });
    });
  }
}

module.exports = ClaudeCodeIntegration;
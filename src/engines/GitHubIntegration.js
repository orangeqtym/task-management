const { spawn } = require('child_process');
const fs = require('fs-extra');
const path = require('path');

class GitHubIntegration {
  constructor(config) {
    this.config = config.github || {};
    this.username = this.config.username || null;
    this.token = this.config.token || process.env.GITHUB_TOKEN;
    this.defaultBranch = this.config.default_branch || 'main';
    this.autoCreateRepos = this.config.auto_create_repos !== false;
  }

  async initialize() {
    console.log('Initializing GitHub Integration...');
    
    // Check if gh CLI is available
    const hasGhCli = await this.checkGitHubCliAvailability();
    
    if (!hasGhCli) {
      console.warn('GitHub CLI (gh) not available - some features will be limited');
      return false;
    }

    // Check authentication
    const isAuthenticated = await this.checkAuthentication();
    
    if (!isAuthenticated) {
      console.warn('GitHub CLI not authenticated - repository creation will be limited');
      return false;
    }

    console.log('GitHub Integration initialized successfully');
    return true;
  }

  async checkGitHubCliAvailability() {
    try {
      await this.executeCommand('gh --version');
      return true;
    } catch (error) {
      return false;
    }
  }

  async checkAuthentication() {
    try {
      const result = await this.executeCommand('gh auth status');
      return result.stdout.includes('Logged in') || result.stderr.includes('Logged in');
    } catch (error) {
      return false;
    }
  }

  async createRepository(name, options = {}) {
    const {
      description = `Auto-created repository by ADS`,
      private: isPrivate = false,
      initWithReadme = true,
      license = null,
      gitignoreTemplate = null
    } = options;

    console.log(`Creating GitHub repository: ${name}`);

    try {
      // Build gh command
      let command = `gh repo create ${name}`;
      
      if (description) {
        command += ` --description "${description}"`;
      }
      
      if (isPrivate) {
        command += ' --private';
      } else {
        command += ' --public';
      }

      if (initWithReadme) {
        command += ' --add-readme';
      }

      if (license) {
        command += ` --license ${license}`;
      }

      if (gitignoreTemplate) {
        command += ` --gitignore ${gitignoreTemplate}`;
      }

      // Create the repository
      const result = await this.executeCommand(command);
      
      console.log(`Repository ${name} created successfully`);
      
      return {
        success: true,
        name,
        url: `https://github.com/${await this.getUsername()}/${name}`,
        cloneUrl: `https://github.com/${await this.getUsername()}/${name}.git`,
        sshUrl: `git@github.com:${await this.getUsername()}/${name}.git`
      };

    } catch (error) {
      console.error(`Failed to create repository ${name}:`, error.message);
      
      return {
        success: false,
        name,
        error: error.message
      };
    }
  }

  async createRepositoryForProject(project, options = {}) {
    const repoOptions = {
      description: `${project.type} project - ${project.name}`,
      private: options.private || false,
      initWithReadme: true,
      ...this.getTemplateForProjectType(project.type),
      ...options
    };

    // Create remote repository
    const repoResult = await this.createRepository(project.name, repoOptions);
    
    if (!repoResult.success) {
      return repoResult;
    }

    // Initialize local repository if not already a git repo
    try {
      if (!await this.hasGitRepository(project.path)) {
        await this.initializeLocalRepository(project, repoResult);
      } else {
        await this.connectExistingRepository(project, repoResult);
      }

      return {
        ...repoResult,
        localInitialized: true
      };

    } catch (error) {
      console.error(`Failed to initialize local repository for ${project.name}:`, error.message);
      
      return {
        ...repoResult,
        localInitialized: false,
        localError: error.message
      };
    }
  }

  async initializeLocalRepository(project, repoResult) {
    const { path: projectPath } = project;
    
    console.log(`Initializing local git repository in ${projectPath}`);

    // Initialize git
    await this.executeCommand('git init', { cwd: projectPath });
    await this.executeCommand(`git branch -M ${this.defaultBranch}`, { cwd: projectPath });
    
    // Add remote
    await this.executeCommand(`git remote add origin ${repoResult.cloneUrl}`, { cwd: projectPath });
    
    // Create initial commit if there are files
    const hasFiles = await this.hasProjectFiles(projectPath);
    
    if (hasFiles) {
      // Create .gitignore if not present
      await this.ensureGitignore(projectPath, project.type);
      
      // Add and commit files
      await this.executeCommand('git add .', { cwd: projectPath });
      await this.executeCommand('git commit -m "Initial commit from ADS"', { cwd: projectPath });
      
      // Push to remote
      await this.executeCommand(`git push -u origin ${this.defaultBranch}`, { cwd: projectPath });
      
      console.log(`Project ${project.name} pushed to GitHub successfully`);
    } else {
      console.log(`Project ${project.name} is empty - skipping initial commit`);
    }
  }

  async connectExistingRepository(project, repoResult) {
    const { path: projectPath } = project;
    
    console.log(`Connecting existing repository to GitHub: ${project.name}`);

    // Check if remote already exists
    try {
      await this.executeCommand('git remote get-url origin', { cwd: projectPath });
      console.log('Remote origin already exists - updating to new repository');
      await this.executeCommand(`git remote set-url origin ${repoResult.cloneUrl}`, { cwd: projectPath });
    } catch (error) {
      // No remote exists, add it
      await this.executeCommand(`git remote add origin ${repoResult.cloneUrl}`, { cwd: projectPath });
    }

    // Push existing commits
    try {
      await this.executeCommand(`git push -u origin ${this.defaultBranch}`, { cwd: projectPath });
      console.log(`Existing project ${project.name} connected to GitHub successfully`);
    } catch (error) {
      console.warn(`Could not push existing commits: ${error.message}`);
      // This might be due to different histories - let user handle manually
    }
  }

  async hasGitRepository(projectPath) {
    try {
      const gitPath = path.join(projectPath, '.git');
      return await fs.pathExists(gitPath);
    } catch (error) {
      return false;
    }
  }

  async hasProjectFiles(projectPath) {
    try {
      const files = await fs.readdir(projectPath);
      // Filter out hidden files and common temporary files
      const projectFiles = files.filter(file => 
        !file.startsWith('.') && 
        file !== 'node_modules' &&
        file !== '__pycache__' &&
        file !== 'target'
      );
      return projectFiles.length > 0;
    } catch (error) {
      return false;
    }
  }

  async ensureGitignore(projectPath, projectType) {
    const gitignorePath = path.join(projectPath, '.gitignore');
    
    if (await fs.pathExists(gitignorePath)) {
      return; // .gitignore already exists
    }

    const gitignoreContent = this.getGitignoreForProjectType(projectType);
    
    if (gitignoreContent) {
      await fs.writeFile(gitignorePath, gitignoreContent);
      console.log(`Created .gitignore for ${projectType} project`);
    }
  }

  getTemplateForProjectType(projectType) {
    const templates = {
      'nodejs': { gitignoreTemplate: 'Node' },
      'react': { gitignoreTemplate: 'Node' },
      'nextjs': { gitignoreTemplate: 'Node' },
      'vue': { gitignoreTemplate: 'Node' },
      'python': { gitignoreTemplate: 'Python' },
      'rust': { gitignoreTemplate: 'Rust' },
      'go': { gitignoreTemplate: 'Go' },
      'php': { gitignoreTemplate: 'PHP' },
      'ruby': { gitignoreTemplate: 'Ruby' }
    };

    return templates[projectType] || {};
  }

  getGitignoreForProjectType(projectType) {
    const gitignores = {
      'nodejs': `# Dependencies
node_modules/
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# Production build
build/
dist/

# Environment variables
.env
.env.local
.env.development.local
.env.test.local
.env.production.local

# Runtime data
pids
*.pid
*.seed
*.pid.lock

# Coverage directory used by tools like istanbul
coverage/

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db`,

      'python': `# Byte-compiled / optimized / DLL files
__pycache__/
*.py[cod]
*$py.class

# Distribution / packaging
build/
develop-eggs/
dist/
downloads/
eggs/
.eggs/
lib/
lib64/
parts/
sdist/
var/
wheels/

# Virtual environments
venv/
env/
ENV/

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db`,

      'rust': `# Generated by Cargo
target/

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db`,

      'default': `# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# Temporary files
*.tmp
*.temp
*~`
    };

    return gitignores[projectType] || gitignores['default'];
  }

  async getUsername() {
    if (this.username) {
      return this.username;
    }

    try {
      const result = await this.executeCommand('gh api user');
      const user = JSON.parse(result.stdout);
      this.username = user.login;
      return this.username;
    } catch (error) {
      console.warn('Could not get GitHub username:', error.message);
      return 'unknown';
    }
  }

  async executeCommand(command, options = {}) {
    return new Promise((resolve, reject) => {
      const [cmd, ...args] = command.split(' ');
      
      const child = spawn(cmd, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        cwd: options.cwd || process.cwd(),
        env: {
          ...process.env,
          ...(this.token && { GITHUB_TOKEN: this.token })
        }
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
          resolve({ stdout, stderr, code });
        } else {
          reject(new Error(stderr || stdout || `Command failed with code ${code}`));
        }
      });

      child.on('error', (error) => {
        reject(error);
      });
    });
  }

  async createPullRequest(title, body, options = {}) {
    const {
      base = this.defaultBranch,
      head,
      draft = false
    } = options;

    try {
      let command = `gh pr create --title "${title}" --body "${body}"`;
      
      if (base) {
        command += ` --base ${base}`;
      }
      
      if (head) {
        command += ` --head ${head}`;
      }
      
      if (draft) {
        command += ' --draft';
      }

      const result = await this.executeCommand(command);
      
      console.log(`Pull request created: ${title}`);
      return {
        success: true,
        title,
        url: result.stdout.trim()
      };

    } catch (error) {
      console.error(`Failed to create pull request: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async listRepositories(options = {}) {
    const {
      limit = 30,
      type = 'all' // all, owner, member
    } = options;

    try {
      const command = `gh repo list --limit ${limit} --json name,owner,private,url,description`;
      const result = await this.executeCommand(command);
      
      return {
        success: true,
        repositories: JSON.parse(result.stdout)
      };

    } catch (error) {
      console.error(`Failed to list repositories: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = GitHubIntegration;
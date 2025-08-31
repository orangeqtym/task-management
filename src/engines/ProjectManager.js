const fs = require('fs-extra');
const path = require('path');
const { spawn } = require('child_process');

class ProjectManager {
  constructor(config) {
    this.config = config;
    this.projects = new Map();
    this.currentProject = null;
    this.projectConfigPath = path.join(process.cwd(), 'config', 'projects.json');
  }

  async initialize() {
    console.log('Initializing Project Manager...');
    await this.loadProjectConfigurations();
    await this.discoverProjects();
  }

  async loadProjectConfigurations() {
    try {
      if (await fs.pathExists(this.projectConfigPath)) {
        const projectsConfig = await fs.readJson(this.projectConfigPath);
        
        for (const [projectName, config] of Object.entries(projectsConfig.projects || {})) {
          this.projects.set(projectName, {
            ...config,
            name: projectName,
            status: 'configured'
          });
        }
        
        console.log(`Loaded ${this.projects.size} configured projects`);
      } else {
        // Create default project configuration
        await this.createDefaultProjectConfig();
      }
    } catch (error) {
      console.error('Error loading project configurations:', error.message);
    }
  }

  async createDefaultProjectConfig() {
    const defaultConfig = {
      projects: {
        "current": {
          "path": ".",
          "name": "Current Project",
          "type": "auto-detect",
          "taskFolders": {
            "feature_requests": "./server/tasks/feature-requests",
            "bugs": "./server/tasks/bugs", 
            "improvements": "./server/tasks/improvements",
            "completed": "./server/tasks/completed"
          },
          "buildCommands": {
            "install": "npm install",
            "test": "npm test",
            "build": "npm run build",
            "dev": "npm run dev",
            "lint": "npm run lint"
          },
          "compatibility": {
            "requiresSetup": false,
            "hasTests": true,
            "hasLinting": true
          }
        }
      },
      "activeProject": "current"
    };

    await fs.ensureDir(path.dirname(this.projectConfigPath));
    await fs.writeJson(this.projectConfigPath, defaultConfig, { spaces: 2 });
    
    // Load the created config
    await this.loadProjectConfigurations();
  }

  async discoverProjects() {
    console.log('Discovering projects...');
    
    // Check for additional projects in common locations
    const searchPaths = [
      path.resolve('..'), // Parent directory
      path.resolve('../..'), // Grandparent directory
      process.env.PROJECTS_DIR || path.join(require('os').homedir(), 'projects')
    ];

    for (const searchPath of searchPaths) {
      if (await fs.pathExists(searchPath)) {
        await this.scanDirectoryForProjects(searchPath);
      }
    }
    
    // Auto-detect current project type
    const currentProject = this.projects.get('current');
    if (currentProject) {
      currentProject.type = await this.detectProjectTypeFromPath(currentProject.path);
    }
  }

  async scanDirectoryForProjects(directory) {
    try {
      const entries = await fs.readdir(directory, { withFileTypes: true });
      
      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          const projectPath = path.join(directory, entry.name);
          
          // Check if it's a project directory
          const isProject = await this.isProjectDirectory(projectPath);
          if (isProject && !this.projects.has(entry.name)) {
            const projectInfo = await this.analyzeProject(projectPath, entry.name);
            this.projects.set(entry.name, projectInfo);
          }
        }
      }
    } catch (error) {
      // Ignore scan errors (permission issues, etc.)
    }
  }

  async isProjectDirectory(projectPath) {
    // Check for common project indicators
    const indicators = [
      'package.json',  // Node.js
      'pom.xml',       // Java Maven
      'build.gradle',  // Java Gradle
      'requirements.txt', // Python
      'Cargo.toml',    // Rust
      'go.mod',        // Go
      'composer.json', // PHP
      '.git',          // Git repository
      'README.md'      // Documentation
    ];

    for (const indicator of indicators) {
      if (await fs.pathExists(path.join(projectPath, indicator))) {
        return true;
      }
    }
    
    return false;
  }

  async analyzeProject(projectPath, projectName) {
    console.log(`Analyzing project: ${projectName} at ${projectPath}`);
    
    const analysis = {
      name: projectName,
      path: projectPath,
      type: 'unknown',
      status: 'discovered',
      taskFolders: {},
      buildCommands: {},
      compatibility: {
        requiresSetup: false,
        hasTests: false,
        hasLinting: false,
        canAutoRun: true
      },
      metadata: {}
    };

    // Detect project type
    analysis.type = await this.detectProjectTypeFromPath(projectPath);
    
    // Analyze package.json for Node.js projects
    if (await fs.pathExists(path.join(projectPath, 'package.json'))) {
      const packageJson = await fs.readJson(path.join(projectPath, 'package.json'));
      analysis.metadata.packageJson = packageJson;
      
      // Extract scripts
      if (packageJson.scripts) {
        const scripts = packageJson.scripts;
        
        analysis.buildCommands = {
          install: 'npm install',
          test: scripts.test ? 'npm test' : null,
          build: scripts.build ? 'npm run build' : null,
          dev: scripts.dev || scripts.start ? `npm run ${scripts.dev ? 'dev' : 'start'}` : null,
          lint: scripts.lint ? 'npm run lint' : null
        };
        
        analysis.compatibility.hasTests = !!scripts.test;
        analysis.compatibility.hasLinting = !!scripts.lint;
      }
    }

    // Look for existing task folders or create default structure
    analysis.taskFolders = await this.identifyTaskFolders(projectPath);
    
    // Check for special project types (Hubitat, etc.)
    await this.detectSpecialProjectTypes(projectPath, analysis);
    
    return analysis;
  }

  async detectProjectTypeFromPath(projectPath) {
    // Check for specific file patterns to determine project type
    const typeIndicators = {
      'node': ['package.json', 'node_modules'],
      'python': ['requirements.txt', 'setup.py', 'pyproject.toml'],
      'java': ['pom.xml', 'build.gradle'],
      'go': ['go.mod', 'go.sum'],
      'rust': ['Cargo.toml'],
      'php': ['composer.json'],
      'dotnet': ['*.csproj', '*.sln'],
      'hubitat': ['packageManifest.json', 'apps', 'drivers'], // Hubitat specific
      'documentation': ['docs', 'README.md']
    };

    for (const [type, indicators] of Object.entries(typeIndicators)) {
      for (const indicator of indicators) {
        const fullPath = path.join(projectPath, indicator);
        
        if (indicator.includes('*')) {
          // Glob pattern check
          try {
            const dir = await fs.readdir(projectPath);
            const pattern = indicator.replace('*', '');
            if (dir.some(file => file.includes(pattern))) {
              return type;
            }
          } catch (error) {
            continue;
          }
        } else {
          if (await fs.pathExists(fullPath)) {
            return type;
          }
        }
      }
    }

    return 'unknown';
  }

  async detectSpecialProjectTypes(projectPath, analysis) {
    // Hubitat project detection
    if (await fs.pathExists(path.join(projectPath, 'packageManifest.json'))) {
      analysis.type = 'hubitat';
      analysis.metadata.isHubitat = true;
      
      // Hubitat projects typically don't need traditional building
      analysis.compatibility.requiresSetup = false;
      analysis.compatibility.canAutoRun = false; // Can't run Hubitat code locally
      
      // Custom build commands for Hubitat
      analysis.buildCommands = {
        validate: 'groovy -cp . *.groovy', // If Groovy is available
        package: 'zip -r package.zip apps drivers packageManifest.json'
      };
    }

    // Email service detection (look for email-specific patterns)
    const emailIndicators = ['smtp', 'email', 'mail', 'sendgrid', 'mailgun'];
    const projectNameLower = analysis.name.toLowerCase();
    
    if (emailIndicators.some(indicator => projectNameLower.includes(indicator))) {
      analysis.metadata.isEmailService = true;
      analysis.compatibility.requiresSetup = true; // May need SMTP config
    }

    // Meal plan detection
    if (projectNameLower.includes('meal') || projectNameLower.includes('recipe') || 
        projectNameLower.includes('food') || projectNameLower.includes('menu')) {
      analysis.metadata.isMealPlanner = true;
    }
  }

  async identifyTaskFolders(projectPath) {
    const taskFolders = {};
    
    // Look for existing ADS task folders
    const standardFolders = ['feature-requests', 'bugs', 'improvements', 'completed'];
    const possiblePaths = [
      'server/tasks',
      'tasks', 
      'todo',
      'issues',
      '.ads/tasks',
      'docs/tasks'
    ];

    for (const basePath of possiblePaths) {
      const fullBasePath = path.join(projectPath, basePath);
      
      if (await fs.pathExists(fullBasePath)) {
        for (const folder of standardFolders) {
          const folderPath = path.join(fullBasePath, folder);
          if (await fs.pathExists(folderPath)) {
            taskFolders[folder.replace('-', '_')] = path.relative(projectPath, folderPath);
          }
        }
        
        if (Object.keys(taskFolders).length > 0) {
          return taskFolders;
        }
      }
    }

    // If no existing task folders, suggest default locations
    const defaultTaskPath = 'tasks';
    return {
      feature_requests: path.join(defaultTaskPath, 'feature-requests'),
      bugs: path.join(defaultTaskPath, 'bugs'),
      improvements: path.join(defaultTaskPath, 'improvements'),
      completed: path.join(defaultTaskPath, 'completed')
    };
  }

  async switchToProject(projectName) {
    const project = this.projects.get(projectName);
    if (!project) {
      throw new Error(`Project not found: ${projectName}`);
    }

    console.log(`Switching to project: ${projectName} at ${project.path}`);
    
    // Change working directory
    const oldCwd = process.cwd();
    try {
      process.chdir(project.path);
      this.currentProject = project;
      
      // Update project configuration
      await this.updateActiveProject(projectName);
      
      console.log(`Successfully switched to project: ${projectName}`);
      return project;
    } catch (error) {
      // Restore old directory on error
      process.chdir(oldCwd);
      throw new Error(`Failed to switch to project ${projectName}: ${error.message}`);
    }
  }

  async updateActiveProject(projectName) {
    try {
      const config = await fs.readJson(this.projectConfigPath);
      config.activeProject = projectName;
      await fs.writeJson(this.projectConfigPath, config, { spaces: 2 });
    } catch (error) {
      console.error('Error updating active project:', error.message);
    }
  }

  async setupProjectForADS(projectName) {
    const project = this.projects.get(projectName);
    if (!project) {
      throw new Error(`Project not found: ${projectName}`);
    }

    console.log(`Setting up ADS compatibility for project: ${projectName}`);
    
    const projectPath = project.path;
    const setupSteps = [];

    try {
      // Create task folders if they don't exist
      for (const [type, folderPath] of Object.entries(project.taskFolders)) {
        const fullPath = path.join(projectPath, folderPath);
        if (!await fs.pathExists(fullPath)) {
          await fs.ensureDir(fullPath);
          setupSteps.push(`Created task folder: ${folderPath}`);
        }
      }

      // Create .adsignore file if it doesn't exist
      const adsIgnorePath = path.join(projectPath, '.adsignore');
      if (!await fs.pathExists(adsIgnorePath)) {
        const adsIgnoreContent = `# ADS ignore file
# Files and directories to ignore during task processing

node_modules/
.git/
*.log
.env*
dist/
build/
coverage/

# Project-specific ignores
${project.type === 'hubitat' ? 'packageManifest.json\n*.groovy.bak' : ''}
${project.metadata.isEmailService ? '.env.smtp\nmail-config.json' : ''}
`;
        await fs.writeFile(adsIgnorePath, adsIgnoreContent);
        setupSteps.push('Created .adsignore file');
      }

      // Install dependencies if needed
      if (project.compatibility.requiresSetup && project.buildCommands.install) {
        console.log('Installing project dependencies...');
        await this.runCommand(project.buildCommands.install, projectPath);
        setupSteps.push('Installed dependencies');
      }

      // Update project status
      project.status = 'ads-ready';
      project.setupSteps = setupSteps;
      project.lastSetup = new Date().toISOString();

      console.log(`ADS setup completed for ${projectName}. Steps performed:`, setupSteps);
      return setupSteps;
      
    } catch (error) {
      console.error(`Error setting up project ${projectName}:`, error.message);
      project.status = 'setup-error';
      project.setupError = error.message;
      throw error;
    }
  }

  async runCommand(command, cwd = null) {
    return new Promise((resolve, reject) => {
      const [cmd, ...args] = command.split(' ');
      
      const child = spawn(cmd, args, {
        cwd: cwd || process.cwd(),
        stdio: ['pipe', 'pipe', 'pipe']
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
          resolve({ stdout, stderr });
        } else {
          reject(new Error(`Command failed: ${stderr || stdout}`));
        }
      });

      child.on('error', (error) => {
        reject(error);
      });
    });
  }

  getProjectCompatibility(projectName) {
    const project = this.projects.get(projectName);
    if (!project) {
      return null;
    }

    return {
      name: projectName,
      type: project.type,
      canAutoImplement: project.compatibility.canAutoRun,
      hasTests: project.compatibility.hasTests,
      hasLinting: project.compatibility.hasLinting,
      requiresSetup: project.compatibility.requiresSetup,
      status: project.status,
      buildCommands: Object.entries(project.buildCommands)
        .filter(([_, cmd]) => cmd !== null)
        .map(([name, cmd]) => ({ name, command: cmd })),
      specialFeatures: this.getSpecialFeatures(project)
    };
  }

  getSpecialFeatures(project) {
    const features = [];
    
    if (project.metadata.isHubitat) {
      features.push({
        name: 'Hubitat Development',
        description: 'Smart home automation platform code',
        limitations: ['Cannot run locally', 'Requires Hubitat hub for testing']
      });
    }
    
    if (project.metadata.isEmailService) {
      features.push({
        name: 'Email Service',
        description: 'Email sending and processing capabilities',
        requirements: ['SMTP configuration', 'Email provider setup']
      });
    }
    
    if (project.metadata.isMealPlanner) {
      features.push({
        name: 'Meal Planning',
        description: 'Food and recipe management system',
        features: ['Recipe storage', 'Meal scheduling', 'Shopping lists']
      });
    }
    
    return features;
  }

  getAllProjects() {
    return Array.from(this.projects.values()).map(project => ({
      name: project.name,
      path: project.path,
      type: project.type,
      status: project.status,
      compatibility: project.compatibility,
      isActive: this.currentProject?.name === project.name
    }));
  }

  getCurrentProject() {
    return this.currentProject;
  }

  async getProjectTaskFolders(projectName) {
    const project = this.projects.get(projectName);
    if (!project) {
      throw new Error(`Project not found: ${projectName}`);
    }

    // Convert relative paths to absolute paths
    const absoluteTaskFolders = {};
    for (const [type, relativePath] of Object.entries(project.taskFolders)) {
      absoluteTaskFolders[type] = path.resolve(project.path, relativePath);
    }

    return absoluteTaskFolders;
  }

  async addProject(name, projectPath, options = {}) {
    const fullPath = path.resolve(projectPath);
    
    if (!await fs.pathExists(fullPath)) {
      throw new Error(`Project path does not exist: ${fullPath}`);
    }

    if (!await this.isProjectDirectory(fullPath)) {
      throw new Error(`Path is not a valid project directory: ${fullPath}`);
    }

    const projectInfo = await this.analyzeProject(fullPath, name);
    projectInfo.status = 'added-manually';
    
    this.projects.set(name, projectInfo);
    
    // Save to configuration
    await this.saveProjectConfiguration();
    
    console.log(`Added project: ${name} at ${fullPath}`);
    return projectInfo;
  }

  async saveProjectConfiguration() {
    const config = {
      projects: {},
      activeProject: this.currentProject?.name || null
    };

    for (const [name, project] of this.projects) {
      config.projects[name] = {
        path: project.path,
        name: project.name,
        type: project.type,
        taskFolders: project.taskFolders,
        buildCommands: project.buildCommands,
        compatibility: project.compatibility,
        metadata: project.metadata,
        status: project.status
      };
    }

    await fs.writeJson(this.projectConfigPath, config, { spaces: 2 });
  }
}

module.exports = ProjectManager;
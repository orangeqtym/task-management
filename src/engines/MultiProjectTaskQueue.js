const fs = require('fs-extra');
const path = require('path');
const os = require('os');

class MultiProjectTaskQueue {
  constructor(config) {
    this.config = config;
    this.projects = new Map();
    this.currentProjectIndex = 0;
    this.projectList = [];
    this.homeDirectory = os.homedir();
    this.taskQueuePath = path.join(this.homeDirectory, '.ads-task-queue.json');
    this.githubIntegration = null; // Will be injected
  }

  setGitHubIntegration(githubIntegration) {
    this.githubIntegration = githubIntegration;
  }

  async initialize() {
    console.log('Initializing Multi-Project Task Queue...');
    await this.discoverProjects();
    await this.loadTaskQueue();
    await this.createMissingRepositories();
  }

  async discoverProjects() {
    console.log(`Scanning home directory for projects: ${this.homeDirectory}`);
    
    // Common project directories to scan
    const projectDirs = [
      this.homeDirectory,
      path.join(this.homeDirectory, 'projects'),
      path.join(this.homeDirectory, 'code'),
      path.join(this.homeDirectory, 'workspace'),
      path.join(this.homeDirectory, 'dev'),
      path.join(this.homeDirectory, 'Development')
    ];

    for (const dir of projectDirs) {
      if (await fs.pathExists(dir)) {
        await this.scanDirectoryForProjects(dir);
      }
    }

    // Convert to array for rotation
    this.projectList = Array.from(this.projects.values());
    console.log(`Discovered ${this.projectList.length} projects`);
    
    this.projectList.forEach(project => {
      console.log(`  - ${project.name} (${project.type}) at ${project.path}`);
    });
  }

  async scanDirectoryForProjects(scanPath) {
    try {
      const items = await fs.readdir(scanPath);
      
      for (const item of items) {
        const itemPath = path.join(scanPath, item);
        const stat = await fs.stat(itemPath);
        
        if (stat.isDirectory() && !item.startsWith('.') && !item.startsWith('node_modules')) {
          const projectType = await this.detectProjectType(itemPath);
          
          if (projectType !== 'unknown') {
            const project = {
              name: item,
              path: itemPath,
              type: projectType,
              hasGitRepo: await this.hasGitRepository(itemPath),
              taskFolders: await this.createTaskFoldersStructure(itemPath),
              lastProcessed: null,
              taskCount: 0,
              priority: this.calculateProjectPriority(projectType, itemPath)
            };
            
            // Count existing tasks
            project.taskCount = await this.countProjectTasks(project);
            
            this.projects.set(project.name, project);
          }
        }
      }
    } catch (error) {
      console.error(`Error scanning ${scanPath}:`, error.message);
    }
  }

  async detectProjectType(projectPath) {
    try {
      // Check for common project indicators
      const packageJsonPath = path.join(projectPath, 'package.json');
      const cargoTomlPath = path.join(projectPath, 'Cargo.toml');
      const pyprojectTomlPath = path.join(projectPath, 'pyproject.toml');
      const requirementsPath = path.join(projectPath, 'requirements.txt');
      const gemfilePath = path.join(projectPath, 'Gemfile');
      const composerJsonPath = path.join(projectPath, 'composer.json');
      const goModPath = path.join(projectPath, 'go.mod');

      if (await fs.pathExists(packageJsonPath)) {
        const packageJson = await fs.readJson(packageJsonPath);
        if (packageJson.dependencies?.react || packageJson.devDependencies?.react) {
          return 'react';
        } else if (packageJson.dependencies?.next || packageJson.devDependencies?.next) {
          return 'nextjs';
        } else if (packageJson.dependencies?.vue || packageJson.devDependencies?.vue) {
          return 'vue';
        } else if (packageJson.dependencies?.express || packageJson.devDependencies?.express) {
          return 'node-api';
        }
        return 'nodejs';
      }

      if (await fs.pathExists(cargoTomlPath)) return 'rust';
      if (await fs.pathExists(pyprojectTomlPath) || await fs.pathExists(requirementsPath)) return 'python';
      if (await fs.pathExists(gemfilePath)) return 'ruby';
      if (await fs.pathExists(composerJsonPath)) return 'php';
      if (await fs.pathExists(goModPath)) return 'go';

      // Check for specific project structures
      if (await fs.pathExists(path.join(projectPath, 'src')) && 
          await fs.pathExists(path.join(projectPath, 'public'))) {
        return 'web-app';
      }

      return 'unknown';
    } catch (error) {
      return 'unknown';
    }
  }

  async hasGitRepository(projectPath) {
    return await fs.pathExists(path.join(projectPath, '.git'));
  }

  async createTaskFoldersStructure(projectPath) {
    const taskFolders = {
      feature_requests: path.join(projectPath, 'server', 'tasks', 'feature-requests'),
      bugs: path.join(projectPath, 'server', 'tasks', 'bugs'),
      improvements: path.join(projectPath, 'server', 'tasks', 'improvements'),
      completed: path.join(projectPath, 'server', 'tasks', 'completed')
    };

    // Ensure task folders exist
    for (const folderPath of Object.values(taskFolders)) {
      await fs.ensureDir(folderPath);
    }

    return taskFolders;
  }

  calculateProjectPriority(projectType, projectPath) {
    let priority = 50; // Base priority

    // Higher priority for certain project types
    const highPriorityTypes = ['react', 'nextjs', 'vue', 'node-api'];
    if (highPriorityTypes.includes(projectType)) {
      priority += 20;
    }

    // Check for recent activity (git commits)
    // This would require git integration - for now use modification time
    try {
      const stat = fs.statSync(projectPath);
      const daysSinceModified = (Date.now() - stat.mtime) / (1000 * 60 * 60 * 24);
      
      if (daysSinceModified < 7) {
        priority += 30; // Recently active
      } else if (daysSinceModified < 30) {
        priority += 15; // Recently active
      }
    } catch (error) {
      // Ignore stat errors
    }

    return priority;
  }

  async countProjectTasks(project) {
    let taskCount = 0;
    
    try {
      for (const folderPath of Object.values(project.taskFolders)) {
        if (await fs.pathExists(folderPath)) {
          const files = await fs.readdir(folderPath);
          taskCount += files.filter(file => file.endsWith('.md')).length;
        }
      }
    } catch (error) {
      console.error(`Error counting tasks for ${project.name}:`, error.message);
    }
    
    return taskCount;
  }

  async getNextProject() {
    if (this.projectList.length === 0) {
      return null;
    }

    // Sort projects by priority and task count
    const availableProjects = this.projectList
      .filter(project => project.taskCount > 0)
      .sort((a, b) => {
        // First by priority (higher first)
        if (a.priority !== b.priority) {
          return b.priority - a.priority;
        }
        // Then by task count (more tasks first)
        return b.taskCount - a.taskCount;
      });

    if (availableProjects.length === 0) {
      // No projects with tasks - create new tasks
      await this.generateNewTasks();
      return this.getNextProject();
    }

    const nextProject = availableProjects[0];
    nextProject.lastProcessed = Date.now();
    await this.saveTaskQueue();
    
    return nextProject;
  }

  async switchToNextProject() {
    const nextProject = await this.getNextProject();
    
    if (nextProject) {
      console.log(`Switching to project: ${nextProject.name} (${nextProject.taskCount} tasks)`);
      
      // Change working directory to project
      process.chdir(nextProject.path);
      
      return nextProject;
    }
    
    return null;
  }

  async refreshProjectTaskCounts() {
    console.log('Refreshing project task counts...');
    
    for (const project of this.projectList) {
      const oldCount = project.taskCount;
      project.taskCount = await this.countProjectTasks(project);
      
      if (oldCount !== project.taskCount) {
        console.log(`${project.name}: ${oldCount} -> ${project.taskCount} tasks`);
      }
    }
    
    await this.saveTaskQueue();
  }

  async generateNewTasks() {
    console.log('No tasks found in any project - generating new tasks...');
    
    // Find projects with the least tasks or no tasks
    const projectsNeedingTasks = this.projectList
      .filter(project => project.taskCount < 3)
      .sort((a, b) => a.taskCount - b.taskCount)
      .slice(0, 3); // Generate tasks for top 3 projects needing them

    for (const project of projectsNeedingTasks) {
      await this.generateTasksForProject(project);
    }
  }

  async generateTasksForProject(project) {
    console.log(`Generating tasks for ${project.name} (${project.type})`);
    
    const taskIdeas = await this.getTaskIdeasForProjectType(project.type);
    
    // Create 2-3 new task files
    const tasksToCreate = Math.min(3, 5 - project.taskCount);
    
    for (let i = 0; i < tasksToCreate; i++) {
      const taskIdea = taskIdeas[i % taskIdeas.length];
      await this.createTaskFile(project, taskIdea, i);
    }
    
    // Update task count
    project.taskCount = await this.countProjectTasks(project);
  }

  async getTaskIdeasForProjectType(projectType) {
    const taskTemplates = {
      'react': [
        { title: 'Add dark mode toggle', type: 'feature', priority: 'medium' },
        { title: 'Implement responsive navigation', type: 'improvement', priority: 'high' },
        { title: 'Add loading states for async operations', type: 'feature', priority: 'medium' },
        { title: 'Optimize component re-rendering', type: 'improvement', priority: 'medium' },
        { title: 'Add accessibility improvements', type: 'improvement', priority: 'high' }
      ],
      'nodejs': [
        { title: 'Add input validation middleware', type: 'improvement', priority: 'high' },
        { title: 'Implement caching layer', type: 'feature', priority: 'medium' },
        { title: 'Add comprehensive logging', type: 'improvement', priority: 'medium' },
        { title: 'Optimize database queries', type: 'improvement', priority: 'medium' },
        { title: 'Add health check endpoint', type: 'feature', priority: 'low' }
      ],
      'python': [
        { title: 'Add type hints to functions', type: 'improvement', priority: 'medium' },
        { title: 'Implement configuration management', type: 'feature', priority: 'medium' },
        { title: 'Add comprehensive test coverage', type: 'improvement', priority: 'high' },
        { title: 'Optimize performance bottlenecks', type: 'improvement', priority: 'medium' },
        { title: 'Add CLI interface', type: 'feature', priority: 'low' }
      ],
      'default': [
        { title: 'Add comprehensive documentation', type: 'improvement', priority: 'medium' },
        { title: 'Implement error handling', type: 'improvement', priority: 'high' },
        { title: 'Add automated testing', type: 'improvement', priority: 'high' },
        { title: 'Optimize code structure', type: 'improvement', priority: 'medium' },
        { title: 'Add configuration options', type: 'feature', priority: 'low' }
      ]
    };
    
    return taskTemplates[projectType] || taskTemplates['default'];
  }

  async createTaskFile(project, taskIdea, index) {
    const timestamp = Date.now();
    const filename = `auto-generated-${taskIdea.type}-${timestamp}-${index}.md`;
    const folderKey = taskIdea.type === 'bug' ? 'bugs' : 
                     taskIdea.type === 'feature' ? 'feature_requests' : 'improvements';
    
    const filePath = path.join(project.taskFolders[folderKey], filename);
    
    const content = `---
title: ${taskIdea.title}
priority: ${taskIdea.priority}
tags: [auto-generated, ${project.type}]
complexity: medium
dependencies: []
created: ${new Date().toISOString()}
---

# ${taskIdea.title}

Auto-generated task for ${project.name} (${project.type} project).

## Description

This task was automatically generated based on common improvements needed for ${project.type} projects.

## Acceptance Criteria

- [ ] Implement the requested functionality
- [ ] Add appropriate tests
- [ ] Update documentation if needed
- [ ] Ensure backward compatibility

## Implementation Notes

Review the existing codebase to understand current patterns and implement this feature following established conventions.
`;

    await fs.writeFile(filePath, content);
    console.log(`Created task: ${filename} in ${project.name}`);
  }

  async createMissingRepositories() {
    if (!this.githubIntegration) {
      console.log('GitHub integration not available - skipping repository creation');
      return;
    }

    const projectsWithoutRepos = this.projectList.filter(project => !project.hasGitRepo);
    
    if (projectsWithoutRepos.length > 0) {
      console.log(`Found ${projectsWithoutRepos.length} projects without Git repositories`);
      
      for (const project of projectsWithoutRepos) {
        await this.createRepositoryForProject(project);
      }
    }
  }

  async createRepositoryForProject(project) {
    try {
      console.log(`Creating repository for ${project.name}...`);
      
      // Initialize local git repo
      await this.executeCommand('git init', { cwd: project.path });
      
      // Create initial commit
      await this.executeCommand('git add .', { cwd: project.path });
      await this.executeCommand('git commit -m "Initial commit from ADS"', { cwd: project.path });
      
      // Create GitHub repository if integration is available
      if (this.githubIntegration) {
        await this.githubIntegration.createRepository(project.name, {
          description: `Auto-created ${project.type} project`,
          private: false
        });
        
        const remoteUrl = `https://github.com/${this.githubIntegration.username}/${project.name}.git`;
        await this.executeCommand(`git remote add origin ${remoteUrl}`, { cwd: project.path });
        await this.executeCommand('git push -u origin main', { cwd: project.path });
      }
      
      project.hasGitRepo = true;
      console.log(`Repository created for ${project.name}`);
      
    } catch (error) {
      console.error(`Error creating repository for ${project.name}:`, error.message);
    }
  }

  async executeCommand(command, options = {}) {
    return new Promise((resolve, reject) => {
      const { spawn } = require('child_process');
      const [cmd, ...args] = command.split(' ');
      
      const child = spawn(cmd, args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        cwd: options.cwd || process.cwd()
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
          reject(new Error(stderr || stdout));
        }
      });

      child.on('error', (error) => {
        reject(error);
      });
    });
  }

  async combineProjects(projectNames, combinedName) {
    console.log(`Combining projects: ${projectNames.join(', ')} into: ${combinedName}`);
    
    try {
      const projectsToCombine = projectNames
        .map(name => this.projects.get(name))
        .filter(project => project !== undefined);

      if (projectsToCombine.length < 2) {
        throw new Error('Need at least 2 projects to combine');
      }

      // Create combined project directory
      const combinedPath = path.join(this.homeDirectory, combinedName);
      await fs.ensureDir(combinedPath);

      // Create combined project structure
      const combinedProject = {
        name: combinedName,
        path: combinedPath,
        type: 'combined',
        hasGitRepo: false,
        taskFolders: await this.createTaskFoldersStructure(combinedPath),
        lastProcessed: null,
        taskCount: 0,
        priority: Math.max(...projectsToCombine.map(p => p.priority)),
        sourceProjects: projectsToCombine.map(p => ({
          name: p.name,
          path: p.path,
          type: p.type
        }))
      };

      // Move or copy files from source projects
      for (const sourceProject of projectsToCombine) {
        const targetDir = path.join(combinedPath, sourceProject.name);
        await fs.ensureDir(targetDir);
        
        // Copy project files
        await this.copyProjectFiles(sourceProject.path, targetDir);
        
        // Merge tasks
        await this.mergeProjectTasks(sourceProject, combinedProject);
      }

      // Update combined project task count
      combinedProject.taskCount = await this.countProjectTasks(combinedProject);

      // Add combined project to projects map
      this.projects.set(combinedName, combinedProject);
      this.projectList.push(combinedProject);

      // Initialize git repository for combined project
      if (this.githubIntegration) {
        await this.createRepositoryForProject(combinedProject);
      }

      console.log(`Successfully combined ${projectsToCombine.length} projects into: ${combinedName}`);
      
      return {
        success: true,
        combinedProject,
        sourceProjects: projectsToCombine.map(p => p.name),
        taskCount: combinedProject.taskCount
      };

    } catch (error) {
      console.error(`Error combining projects:`, error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async splitProject(projectName, splitCriteria) {
    console.log(`Splitting project: ${projectName} based on: ${splitCriteria}`);
    
    try {
      const sourceProject = this.projects.get(projectName);
      
      if (!sourceProject) {
        throw new Error(`Project ${projectName} not found`);
      }

      const splitProjects = await this.analyzeSplitCriteria(sourceProject, splitCriteria);
      const createdProjects = [];

      for (const splitConfig of splitProjects) {
        const newProjectName = `${projectName}-${splitConfig.suffix}`;
        const newProjectPath = path.join(this.homeDirectory, newProjectName);
        
        await fs.ensureDir(newProjectPath);

        const newProject = {
          name: newProjectName,
          path: newProjectPath,
          type: splitConfig.type || sourceProject.type,
          hasGitRepo: false,
          taskFolders: await this.createTaskFoldersStructure(newProjectPath),
          lastProcessed: null,
          taskCount: 0,
          priority: sourceProject.priority,
          splitFrom: projectName,
          splitCriteria: splitConfig
        };

        // Copy relevant files based on split criteria
        await this.copyFilesBasedOnCriteria(sourceProject.path, newProjectPath, splitConfig);
        
        // Create relevant tasks for the new project
        await this.createTasksForSplitProject(newProject, splitConfig);
        
        // Update task count
        newProject.taskCount = await this.countProjectTasks(newProject);

        // Add to projects
        this.projects.set(newProjectName, newProject);
        this.projectList.push(newProject);
        createdProjects.push(newProject);

        // Initialize git repository
        if (this.githubIntegration) {
          await this.createRepositoryForProject(newProject);
        }
      }

      console.log(`Successfully split ${projectName} into ${createdProjects.length} projects`);
      
      return {
        success: true,
        sourceProject: projectName,
        createdProjects: createdProjects.map(p => ({
          name: p.name,
          type: p.type,
          taskCount: p.taskCount
        })),
        totalNewProjects: createdProjects.length
      };

    } catch (error) {
      console.error(`Error splitting project ${projectName}:`, error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async copyProjectFiles(sourcePath, targetPath) {
    try {
      const items = await fs.readdir(sourcePath);
      
      for (const item of items) {
        const sourceItem = path.join(sourcePath, item);
        const targetItem = path.join(targetPath, item);
        
        // Skip certain directories
        if (item === 'node_modules' || item === '.git' || item === '__pycache__' || item === 'target') {
          continue;
        }
        
        const stat = await fs.stat(sourceItem);
        
        if (stat.isDirectory()) {
          await fs.copy(sourceItem, targetItem);
        } else {
          await fs.copy(sourceItem, targetItem);
        }
      }
      
      console.log(`Copied files from ${sourcePath} to ${targetPath}`);
    } catch (error) {
      console.error(`Error copying files from ${sourcePath}:`, error.message);
    }
  }

  async mergeProjectTasks(sourceProject, combinedProject) {
    try {
      // Copy all task files from source project to combined project
      for (const [folderType, sourceFolderPath] of Object.entries(sourceProject.taskFolders)) {
        const targetFolderPath = combinedProject.taskFolders[folderType];
        
        if (await fs.pathExists(sourceFolderPath)) {
          const taskFiles = await fs.readdir(sourceFolderPath);
          
          for (const taskFile of taskFiles) {
            if (taskFile.endsWith('.md')) {
              const sourceFilePath = path.join(sourceFolderPath, taskFile);
              const targetFileName = `${sourceProject.name}-${taskFile}`;
              const targetFilePath = path.join(targetFolderPath, targetFileName);
              
              // Copy and modify task file to indicate source project
              let taskContent = await fs.readFile(sourceFilePath, 'utf8');
              taskContent += `\n\n## Original Project\nThis task was originally from: ${sourceProject.name} (${sourceProject.type})\n`;
              
              await fs.writeFile(targetFilePath, taskContent);
            }
          }
        }
      }
      
      console.log(`Merged tasks from ${sourceProject.name} to ${combinedProject.name}`);
    } catch (error) {
      console.error(`Error merging tasks from ${sourceProject.name}:`, error.message);
    }
  }

  async analyzeSplitCriteria(sourceProject, splitCriteria) {
    // Analyze how to split the project based on different criteria
    const splitConfigs = [];

    if (splitCriteria === 'by-functionality') {
      // Split by common functionality patterns
      if (sourceProject.type === 'react' || sourceProject.type === 'nextjs') {
        splitConfigs.push(
          { suffix: 'frontend', type: 'react', includes: ['src/components', 'src/pages', 'public'] },
          { suffix: 'backend', type: 'node-api', includes: ['api', 'server', 'backend'] },
          { suffix: 'shared', type: 'nodejs', includes: ['utils', 'types', 'shared'] }
        );
      } else if (sourceProject.type === 'nodejs') {
        splitConfigs.push(
          { suffix: 'core', type: 'nodejs', includes: ['src/core', 'lib', 'core'] },
          { suffix: 'api', type: 'node-api', includes: ['routes', 'api', 'controllers'] },
          { suffix: 'utils', type: 'nodejs', includes: ['utils', 'helpers', 'tools'] }
        );
      }
    } else if (splitCriteria === 'by-feature') {
      // Split by major features (would need more analysis)
      splitConfigs.push(
        { suffix: 'feature1', type: sourceProject.type, includes: ['feature1'] },
        { suffix: 'feature2', type: sourceProject.type, includes: ['feature2'] }
      );
    } else if (splitCriteria === 'by-layer') {
      // Split by architectural layers
      splitConfigs.push(
        { suffix: 'frontend', type: 'web-app', includes: ['frontend', 'client', 'web'] },
        { suffix: 'backend', type: 'node-api', includes: ['backend', 'server', 'api'] },
        { suffix: 'database', type: 'database', includes: ['db', 'database', 'migrations'] }
      );
    }

    // Default split if no specific criteria matched
    if (splitConfigs.length === 0) {
      splitConfigs.push(
        { suffix: 'core', type: sourceProject.type, includes: ['src', 'lib', 'core'] },
        { suffix: 'tools', type: 'nodejs', includes: ['tools', 'scripts', 'utils'] }
      );
    }

    return splitConfigs;
  }

  async copyFilesBasedOnCriteria(sourcePath, targetPath, splitConfig) {
    try {
      const { includes } = splitConfig;
      
      // Copy files that match the split criteria
      for (const includePattern of includes) {
        const sourceDirPath = path.join(sourcePath, includePattern);
        
        if (await fs.pathExists(sourceDirPath)) {
          const targetDirPath = path.join(targetPath, includePattern);
          await fs.copy(sourceDirPath, targetDirPath);
          console.log(`Copied ${includePattern} to ${splitConfig.suffix} project`);
        }
      }
      
      // Always copy common files
      const commonFiles = ['README.md', 'package.json', 'LICENSE', '.gitignore'];
      
      for (const commonFile of commonFiles) {
        const sourceFile = path.join(sourcePath, commonFile);
        const targetFile = path.join(targetPath, commonFile);
        
        if (await fs.pathExists(sourceFile)) {
          await fs.copy(sourceFile, targetFile);
        }
      }
      
    } catch (error) {
      console.error(`Error copying files based on criteria:`, error.message);
    }
  }

  async createTasksForSplitProject(newProject, splitConfig) {
    const tasks = [
      {
        title: `Set up ${splitConfig.suffix} component`,
        type: 'feature',
        priority: 'medium',
        description: `Initialize and configure the ${splitConfig.suffix} component of the split project`
      },
      {
        title: `Add tests for ${splitConfig.suffix} functionality`,
        type: 'improvement',
        priority: 'high',
        description: `Create comprehensive tests for the ${splitConfig.suffix} component`
      },
      {
        title: `Optimize ${splitConfig.suffix} performance`,
        type: 'improvement',
        priority: 'medium',
        description: `Review and optimize performance of the ${splitConfig.suffix} component`
      }
    ];

    for (const [index, taskIdea] of tasks.entries()) {
      await this.createTaskFile(newProject, taskIdea, index);
    }
  }

  async loadTaskQueue() {
    try {
      if (await fs.pathExists(this.taskQueuePath)) {
        const queueData = await fs.readJson(this.taskQueuePath);
        
        // Update projects with saved data
        for (const [name, savedProject] of Object.entries(queueData.projects || {})) {
          const project = this.projects.get(name);
          if (project) {
            project.lastProcessed = savedProject.lastProcessed;
            project.taskCount = savedProject.taskCount;
          }
        }
      }
    } catch (error) {
      console.error('Error loading task queue:', error.message);
    }
  }

  async saveTaskQueue() {
    try {
      const queueData = {
        projects: {},
        lastUpdated: Date.now()
      };

      for (const [name, project] of this.projects.entries()) {
        queueData.projects[name] = {
          name: project.name,
          path: project.path,
          type: project.type,
          taskCount: project.taskCount,
          lastProcessed: project.lastProcessed,
          priority: project.priority
        };
      }

      await fs.writeJson(this.taskQueuePath, queueData, { spaces: 2 });
    } catch (error) {
      console.error('Error saving task queue:', error.message);
    }
  }

  getProjectSummary() {
    return {
      totalProjects: this.projectList.length,
      projectsWithTasks: this.projectList.filter(p => p.taskCount > 0).length,
      totalTasks: this.projectList.reduce((sum, p) => sum + p.taskCount, 0),
      projectTypes: [...new Set(this.projectList.map(p => p.type))],
      projects: this.projectList.map(p => ({
        name: p.name,
        type: p.type,
        taskCount: p.taskCount,
        priority: p.priority,
        hasGitRepo: p.hasGitRepo
      }))
    };
  }
}

module.exports = MultiProjectTaskQueue;